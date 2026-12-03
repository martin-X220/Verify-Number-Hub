import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { COUNTRIES, COUNTRY_CODES } from "@/data/countries";
import { sellPrice, type PricingConfig, type PricingTier } from "@/lib/pricing";

// Our service label -> 5sim product name.
export const PRODUCTS: Record<string, string> = { whatsapp: "WhatsApp", telegram: "Telegram", instagram: "Instagram", tiktok: "TikTok", google: "Gmail" };
const WAIT_MS = 15 * 60 * 1000;

type Stock = { id: string; country_code: string; platform: string; masked_number: string; price: number; count: number };
type Ctx = { supabase: { from: (t: string) => any; rpc: (f: string, a?: any) => any } };

async function pricing() {
  // Internal costs are admin-only; authenticated Store handlers return sale prices only.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [{ data: config }, { data: tiers }] = await Promise.all([
    supabaseAdmin.from("pricing_config").select("exchange_rate, markup_percent, markup_fixed").eq("id", 1).single(),
    supabaseAdmin.from("pricing_tiers").select("min_cost, max_cost, sell_price").limit(1000),
  ]);
  if (!config) throw new Error("Pricing is not configured.");
  const num = (v: unknown) => (v == null ? null : Number(v));
  return {
    config: { exchange_rate: Number(config.exchange_rate), markup_percent: Number(config.markup_percent), markup_fixed: Number(config.markup_fixed) } as PricingConfig,
    tiers: (tiers ?? []).map((t: any) => ({ min_cost: Number(t.min_cost), max_cost: num(t.max_cost), sell_price: num(t.sell_price) })) as PricingTier[],
  };
}

let isoCache: Record<string, string> | null = null;
async function isoMap() {
  if (isoCache) return isoCache;
  const { fivesim } = await import("@/lib/fivesim.server");
  const countries = await fivesim.countries();
  const map: Record<string, string> = {};
  for (const [slug, c] of Object.entries(countries)) { const iso = Object.keys(c.iso ?? {})[0]; if (iso) map[slug] = iso.toUpperCase(); }
  return (isoCache = map);
}

// Cheapest in-stock operator per country for one product, cost in naira.
async function offers(product: string, rate: number) {
  const { fivesim } = await import("@/lib/fivesim.server");
  const [prices, isos] = await Promise.all([fivesim.prices(product), isoMap()]);
  const known = new Set(COUNTRIES.map((c) => COUNTRY_CODES[c.name]));
  const out: { country: string; iso: string; operator: string; costNgn: number; count: number }[] = [];
  for (const [country, ops] of Object.entries(prices[product] ?? {})) {
    const iso = isos[country];
    if (!iso || !known.has(iso)) continue;
    let best: { operator: string; cost: number; count: number } | null = null;
    for (const [operator, o] of Object.entries(ops)) if (o.count > 0 && (!best || o.cost < best.cost)) best = { operator, cost: o.cost, count: o.count };
    if (best) out.push({ country, iso, operator: best.operator, costNgn: Math.round(best.cost * rate * 100) / 100, count: best.count });
  }
  return out;
}

export const listSupplierStock = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { config, tiers } = await pricing();
  const dial = Object.fromEntries(COUNTRIES.map((c) => [COUNTRY_CODES[c.name], c.dial]));
  const result: Stock[] = [];
  const lists = await Promise.allSettled(Object.keys(PRODUCTS).map(async (p) => [p, await offers(p, config.exchange_rate)] as const));
  for (const r of lists) {
    if (r.status !== "fulfilled") continue;
    const [product, items] = r.value;
    for (const o of items) result.push({ id: `5SIM-${product}-${o.country}-${o.operator}`, country_code: o.iso, platform: PRODUCTS[product] ?? product, masked_number: `${dial[o.iso] ?? ""} · Number assigned on purchase`, price: sellPrice(o.costNgn, tiers, config), count: o.count });
  }
  if (!result.length && lists.every((r) => r.status === "rejected")) throw new Error("Could not load live 5sim stock. Try again shortly.");
  return result;
});

export const buySupplierNumber = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: { id: string }) => z.object({ id: z.string().regex(/^5SIM-[a-z]+-[a-z0-9_]+-[a-z0-9_]+$/) }).parse(data))
  .handler(async ({ data, context }) => {
    const [, product = "", country = "", operator = ""] = data.id.split("-");
    if (!PRODUCTS[product]) throw new Error("Unsupported service.");
    const { config } = await pricing();
    const offer = (await offers(product, config.exchange_rate)).find((o) => o.country === country && o.operator === operator);
    if (!offer) throw new Error("No number available right now, try another country.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Price is computed in the database from the live supplier cost, never from the browser.
    const { data: purchaseId, error } = await supabaseAdmin.rpc("reserve_supplier_purchase", { _user: context.userId, _country: offer.iso, _service: PRODUCTS[product]!, _product: product, _cost_ngn: offer.costNgn });
    if (error || !purchaseId) throw new Error(error?.message?.includes("INSUFFICIENT") ? "Insufficient balance, Fund Wallet" : "Could not reserve wallet funds.");
    const { fivesim, FiveSimError } = await import("@/lib/fivesim.server");
    let res: { id?: number; phone?: string };
    try { res = await fivesim.buy(country, operator, product); }
    catch (e) {
      if (e instanceof FiveSimError) { await supabaseAdmin.rpc("refund_supplier_purchase", { _id: purchaseId }); throw new Error("No number available, try another country. Your wallet was refunded."); }
      throw new Error("Supplier confirmation is pending. Contact Support; do not buy again yet.");
    }
    if (!res.id || !res.phone) throw new Error("Supplier confirmation is pending. Contact Support with your purchase details.");
    const phone = res.phone.startsWith("+") ? res.phone : `+${res.phone}`;
    const { error: fulfillError } = await supabaseAdmin.rpc("fulfill_supplier_purchase", { _id: purchaseId, _request: String(res.id), _phone: phone });
    if (fulfillError) throw new Error("Number received; saving your order is pending. Contact Support before buying again.");
    return { success: true };
  });

// Called every 5 seconds from My Numbers: delivers codes, auto-finishes, and auto-cancels after 15 minutes.
export const pollSupplierCodes = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: purchases, error } = await context.supabase.from("supplier_purchases").select("id, order_id, provider_request_id, created_at").eq("user_id", context.userId).eq("status", "active").limit(10);
  if (error) throw new Error("Could not read orders.");
  const list = (purchases ?? []).filter((p) => p.order_id && p.provider_request_id);
  if (!list.length) return { success: true };
  const { data: orders } = await context.supabase.from("orders").select("id, status, otp_code").in("id", list.map((p) => p.order_id!));
  const byId = new Map((orders ?? []).map((o) => [o.id, o]));
  const { fivesim } = await import("@/lib/fivesim.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  for (const p of list) {
    const order = byId.get(p.order_id!);
    if (!order || order.status !== "active" || order.otp_code) continue;
    const r = await fivesim.check(p.provider_request_id!).catch(() => null);
    if (!r) continue;
    const code = r.sms?.find((s) => s.code)?.code;
    if (code) {
      await supabaseAdmin.from("orders").update({ otp_code: code }).eq("id", p.order_id!).eq("status", "active");
      await fivesim.finish(p.provider_request_id!).catch(() => null);
      continue;
    }
    const expired = Date.now() - Date.parse(p.created_at) >= WAIT_MS;
    if (["CANCELED", "TIMEOUT", "BANNED"].includes(r.status ?? "") || expired) {
      if (expired && r.status === "PENDING") { const c = await fivesim.cancel(p.provider_request_id!).catch(() => null); if (!c) continue; }
      await supabaseAdmin.rpc("refund_supplier_purchase", { _id: p.id });
    }
  }
  return { success: true };
});

export const cancelSupplierOrder = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: { orderId: string; ban?: boolean }) => z.object({ orderId: z.string().uuid(), ban: z.boolean().optional() }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: purchase } = await context.supabase.from("supplier_purchases").select("id, provider_request_id").eq("user_id", context.userId).eq("order_id", data.orderId).eq("status", "active").maybeSingle();
    if (!purchase?.provider_request_id) return { supplier: false };
    const { data: order } = await context.supabase.from("orders").select("otp_code, created_at, status").eq("id", data.orderId).maybeSingle();
    if (!order || order.status !== "active") throw new Error("Order is no longer active.");
    if (order.otp_code) throw new Error("OTP_ALREADY_RECEIVED");
    if (Date.now() - Date.parse(order.created_at) < 20000) throw new Error("TOO_EARLY");
    const { fivesim } = await import("@/lib/fivesim.server");
    try { await (data.ban ? fivesim.ban : fivesim.cancel)(purchase.provider_request_id); }
    catch { throw new Error("Cancellation was not confirmed by 5sim. Your wallet has not been refunded."); }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("refund_supplier_purchase", { _id: purchase.id });
    if (error) throw new Error("Cancelled; wallet refund is pending. Contact Support.");
    return { supplier: true };
  });

async function requireAdmin(ctx: { supabase: any; userId: string }) {
  const { data } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "admin" });
  if (!data) throw new Error("Admins only.");
}

export const fivesimOverview = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await requireAdmin(context);
  const { fivesim } = await import("@/lib/fivesim.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [profile, live, sold] = await Promise.all([
    fivesim.profile().catch(() => null),
    supabaseAdmin.from("supplier_purchases").select("id, country_code, service, price_naira, supplier_cost, status, created_at, provider_request_id").in("status", ["pending", "active"]).order("created_at", { ascending: false }).limit(50),
    supabaseAdmin.from("supplier_purchases").select("price_naira, supplier_cost").eq("status", "active").not("supplier_cost", "is", null),
  ]);
  const profit = (sold.data ?? []).reduce((s, r) => s + Number(r.price_naira) - Number(r.supplier_cost), 0);
  return { balance: profile?.balance ?? null, live: live.data ?? [], profit };
});
