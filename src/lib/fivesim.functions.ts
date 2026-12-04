import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { COUNTRIES, COUNTRY_CODES } from "@/data/countries";
import { sellPrice, type PricingConfig, type PricingTier } from "@/lib/pricing";
import { normalizeCountry, countryAliasVariants } from "@/lib/countryAliases";

export const PRODUCTS: Record<string, string> = { whatsapp: "WhatsApp", telegram: "Telegram", instagram: "Instagram", tiktok: "TikTok", google: "Gmail" };
const WAIT_MS = 15 * 60 * 1000;
const CATALOG_SYNC_TTL_MS = 15 * 60 * 1000;
let catalogSyncInFlight: Promise<{ services: number; countries: number; prices: number; lastSync: string } | null> | null = null;

type Stock = { id: string; country_code: string; platform: string; masked_number: string; price: number; count: number };
type Vendor = { cost: number; count: number; rate?: number; sms_count?: number };
type FullCatalog = Record<string, Record<string, Record<string, Vendor>>>;
type FiveSimCountry = { iso?: Record<string, number>; text_en?: string; prefix?: Record<string, number> };

async function requireAdmin(context: { supabase: import("@supabase/supabase-js").SupabaseClient<import("@/integrations/supabase/types").Database>; userId: string }) {
  const { data, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (error || !data) throw new Error("Not authorized");
}

export const pollSupplierCodes = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: purchases, error } = await context.supabase.from("supplier_purchases").select("id,order_id,provider_request_id,created_at").eq("user_id", context.userId).eq("status", "active").order("created_at").limit(50);
  if (error) throw new Error("Could not read active purchases.");
  const { fivesim } = await import("@/lib/fivesim.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  for (const purchase of purchases ?? []) {
    const orderId = purchase.order_id;
    const requestId = purchase.provider_request_id;
    if (!orderId || !requestId) continue;
    const { data: order } = await context.supabase.from("orders").select("status,otp_code").eq("id", orderId).eq("user_id", context.userId).maybeSingle();
    if (!order || order.status !== "active" || order.otp_code) continue;
    const result = await fivesim.check(requestId).catch(() => null);
    if (!result) continue;
    const code = result.sms?.find((sms) => sms.code)?.code;
    if (code) {
      const { error: updateError } = await supabaseAdmin.from("orders").update({ otp_code: code }).eq("id", orderId).eq("status", "active").is("otp_code", null);
      if (!updateError) await fivesim.finish(requestId).catch(() => null);
      continue;
    }
    let status = result.status;
    if (Date.now() - Date.parse(purchase.created_at) >= WAIT_MS && status === "PENDING") {
      const cancelled = await fivesim.cancel(requestId).catch(() => null);
      if (!cancelled) continue;
      status = cancelled.status;
    }
    if (["CANCELED", "TIMEOUT", "BANNED"].includes(status ?? "")) {
      const { error: refundError } = await supabaseAdmin.rpc("refund_supplier_purchase", { _id: purchase.id });
      if (refundError) throw new Error("Supplier cancellation confirmed; refund is pending. Contact Support.");
    }
  }
  return { success: true };
});

export const cancelSupplierOrder = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: { orderId: string; ban?: boolean }) => z.object({ orderId: z.string().uuid(), ban: z.boolean().optional() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: purchase, error } = await context.supabase.from("supplier_purchases").select("id,provider_request_id").eq("user_id", context.userId).eq("order_id", data.orderId).eq("status", "active").maybeSingle();
    if (error) throw new Error("Could not read purchase.");
    if (!purchase) return { supplier: false };
    if (!purchase.provider_request_id) throw new Error("Supplier confirmation pending. Contact Support.");
    const { data: order } = await context.supabase.from("orders").select("otp_code,status,created_at").eq("id", data.orderId).eq("user_id", context.userId).maybeSingle();
    if (!order || order.status !== "active") throw new Error("Order is no longer active.");
    if (order.otp_code) throw new Error("OTP_ALREADY_RECEIVED");
    if (Date.now() - Date.parse(order.created_at) < 20000) throw new Error("TOO_EARLY");
    const { fivesim } = await import("@/lib/fivesim.server");
    const current = await fivesim.check(purchase.provider_request_id);
    if (current.sms?.some((sms) => sms.code)) throw new Error("OTP_ALREADY_RECEIVED");
    const result = await (data.ban ? fivesim.ban : fivesim.cancel)(purchase.provider_request_id);
    if (!["CANCELED", "BANNED", "TIMEOUT"].includes(result.status ?? "")) throw new Error("Cancellation not confirmed. Your wallet has not been refunded.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: refundError } = await supabaseAdmin.rpc("refund_supplier_purchase", { _id: purchase.id });
    if (refundError) throw new Error("Cancelled; wallet refund pending. Contact Support.");
    return { supplier: true };
  });

async function pricing() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [{ data: config, error: configError }, { data: tiers, error: tiersError }] = await Promise.all([
    supabaseAdmin.from("pricing_config").select("exchange_rate, markup_percent, markup_fixed").eq("id", 1).maybeSingle(),
    supabaseAdmin.from("pricing_tiers").select("min_cost, max_cost, sell_price").limit(1000),
  ]);
  if (configError || tiersError || !config) throw new Error("Pricing configuration is not available.");
  const num = (value: unknown) => value == null ? null : Number(value);
  return {
    config: { exchange_rate: Number(config.exchange_rate), markup_percent: Number(config.markup_percent), markup_fixed: Number(config.markup_fixed) } as PricingConfig,
    tiers: (tiers ?? []).map((tier: any) => ({ min_cost: Number(tier.min_cost), max_cost: num(tier.max_cost), sell_price: num(tier.sell_price) })) as PricingTier[],
  };
}

let isoCache: Record<string, string> | null = null;
async function isoMap() {
  if (isoCache) return isoCache;
  const { fivesim } = await import("@/lib/fivesim.server");
  const countries = await fivesim.countries();
  const map: Record<string, string> = {};
  for (const [countrySlug, info] of Object.entries(countries)) {
    const iso = Object.keys(info.iso ?? {})[0];
    if (iso) map[normalizeCountry(countrySlug)] = iso.toUpperCase();
  }
  return (isoCache = map);
}

function chooseFastest(vendors: Record<string, Vendor>) {
  return Object.entries(vendors)
    .filter(([, value]) => Number.isFinite(value.cost) && value.cost > 0 && Number.isFinite(value.count) && value.count > 0)
    .sort((a, b) => b[1].count - a[1].count || a[1].cost - b[1].cost || a[0].localeCompare(b[0]));
}

async function offers(product: string, rate: number) {
  const { fivesim } = await import("@/lib/fivesim.server");
  const [prices, isos] = await Promise.all([fivesim.prices(product), isoMap()]);
  const result: Array<{ country: string; iso: string; operator: string; costNgn: number; count: number }> = [];
  for (const [countrySlug, vendors] of Object.entries(prices[product] ?? {})) {
    const normalized = normalizeCountry(countrySlug);
    const iso = isos[normalized] ?? (normalized === "england" ? "GB" : normalized === "usa" ? "US" : undefined);
    if (!iso) continue;
    const best = chooseFastest(vendors)[0];
    if (!best) continue;
    const [operator, value] = best;
    result.push({ country: normalized, iso, operator, costNgn: Math.round(value.cost * rate * 100) / 100, count: value.count });
  }
  return result;
}

async function syncCatalogIfStale(adminClient: any) {
  try {
    const { data: previous } = await adminClient.from("fivesim_sync_runs").select("services_count,countries_count,prices_count,completed_at").order("completed_at", { ascending: false }).limit(1).maybeSingle();
    if (previous && Date.now() - Date.parse(previous.completed_at) < CATALOG_SYNC_TTL_MS) {
      return { services: previous.services_count, countries: previous.countries_count, prices: previous.prices_count, lastSync: previous.completed_at };
    }
  } catch (error) { console.warn("Could not read previous 5sim sync record", error); }

  if (catalogSyncInFlight) return await catalogSyncInFlight;
  catalogSyncInFlight = (async () => {
    const { fivesim } = await import("@/lib/fivesim.server");
    // Profile confirms the configured secret before catalog import. Prices carry every sellable service/operator.
    await fivesim.profile();
    const [rawCatalog, countryInfo] = await Promise.all([fivesim.catalog(), fivesim.countries()]);
    const catalog = rawCatalog as FullCatalog;
    if (!catalog || typeof catalog !== "object" || !Object.keys(catalog).length) throw new Error("5sim returned an empty service catalog; previous data was left intact.");
    if (!countryInfo || typeof countryInfo !== "object" || !Object.keys(countryInfo).length) throw new Error("5sim returned an empty country catalog; previous data was left intact.");

    const allCountryRows = Object.entries(countryInfo).map(([countrySlug, info]) => ({
      country_code: normalizeCountry(countrySlug),
      display_name: info.text_en?.trim() || normalizeCountry(countrySlug).replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
      iso_code: Object.keys(info.iso ?? {})[0]?.toUpperCase() ?? null,
      dial: Object.keys(info.prefix ?? {})[0] ?? null,
      is_active: true,
      updated_at: new Date().toISOString(),
    }));
    const { error: countryError } = await adminClient.from("fivesim_countries").upsert(allCountryRows, { onConflict: "country_code" });
    if (countryError) throw new Error(`Could not save 5sim countries: ${countryError.message}`);

    const { data: imported, error: importError } = await adminClient.rpc("import_fivesim_catalog", { _catalog: catalog, _countries: countryInfo });
    if (importError) throw new Error(`Could not import 5sim catalog: ${importError.message}`);
    const parsed = imported as { services?: number; countries?: number; prices?: number; completedAt?: string } | null;
    const services = Object.values(catalog).reduce((set, servicesForCountry) => {
      for (const service of Object.keys(servicesForCountry ?? {})) set.add(service);
      return set;
    }, new Set<string>()).size;
    const prices = Object.values(catalog).reduce((total, servicesForCountry) => total + Object.values(servicesForCountry ?? {}).reduce((serviceTotal, operators) => serviceTotal + Object.keys(operators ?? {}).length, 0), 0);
    return {
      services: parsed?.services ?? services,
      countries: allCountryRows.length,
      prices: parsed?.prices ?? prices,
      lastSync: parsed?.completedAt ?? new Date().toISOString(),
    };
  })();
  try { return await catalogSyncInFlight; }
  finally { catalogSyncInFlight = null; }
}

export const listSupplierStock = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async () => {
  const { config, tiers } = await pricing();
  const dial = Object.fromEntries(COUNTRIES.map((country) => [COUNTRY_CODES[country.name], country.dial]));
  const result: Stock[] = [];
  const services = new Set<string>();
  try {
    const { fivesim } = await import("@/lib/fivesim.server");
    const [catalog, countries] = await Promise.all([fivesim.catalog(), fivesim.countries()]);
    for (const [country, products] of Object.entries(catalog as FullCatalog)) {
      const normalizedCountry = normalizeCountry(country);
      const iso = Object.keys(countries[country]?.iso ?? {})[0]?.toUpperCase() ?? (normalizedCountry === "england" ? "GB" : normalizedCountry === "usa" ? "US" : undefined);
      if (!iso) continue;
      for (const [product, operators] of Object.entries(products ?? {})) {
        services.add(product);
        const best = chooseFastest(operators ?? {})[0];
        if (!best) continue;
        const [operator, vendor] = best;
        const serviceLabel = ({ whatsapp: "WhatsApp", telegram: "Telegram", google: "Gmail", instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook" } as Record<string, string>)[product] ?? product.replace(/\b\w/g, (letter) => letter.toUpperCase());
        result.push({ id: `5SIM-${product}-${normalizedCountry}-${operator}`, country_code: iso, platform: serviceLabel, masked_number: `${dial[iso] ?? ""} · Number assigned on purchase`, price: sellPrice(Math.round(vendor.cost * config.exchange_rate * 100) / 100, tiers, config), count: vendor.count });
      }
    }
  } catch (error) {
    console.warn("5sim live list unavailable; returning inventory fallback to caller", error);
  }
  return result;
});

export const buySupplierNumber = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: { id: string }) => z.object({ id: z.string().regex(/^5SIM-[a-z]+-[a-z0-9_]+-[a-z0-9_]+$/) }).parse(data))
  .handler(async ({ data, context }) => {
    const [, product = "", rawCountry = "", selectedOperator = ""] = data.id.split("-");
    if (!PRODUCTS[product]) throw new Error("Unsupported service.");
    const country = normalizeCountry(rawCountry);
    const { config, tiers } = await pricing();
    const candidates = await offers(product, config.exchange_rate);
    const offer = candidates.filter((candidate) => candidate.country === country && candidate.operator === selectedOperator).sort((a, b) => b.count - a.count || a.costNgn - b.costNgn)[0];
    if (!offer || offer.count <= 0) throw new Error("OUT_OF_STOCK: Live 5sim stock is zero for this service and country.");

    // Confirmed positive live provider stock is checked before any wallet reservation.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: purchaseId, error } = await supabaseAdmin.rpc("reserve_supplier_purchase", { _user: context.userId, _country: offer.iso, _service: PRODUCTS[product]!, _product: product, _cost_ngn: offer.costNgn });
    if (error || !purchaseId) throw new Error(error?.message?.includes("INSUFFICIENT") ? "Insufficient balance, Fund Wallet" : "Could not reserve wallet funds.");
    const { fivesim, FiveSimError } = await import("@/lib/fivesim.server");
    try {
      const result = await fivesim.buy(country, selectedOperator, product);
      if (!result.id || !result.phone) throw new Error("Supplier returned no number allocation.");
      const phone = result.phone.startsWith("+") ? result.phone : `+${result.phone}`;
      const { error: fulfillError } = await supabaseAdmin.rpc("fulfill_supplier_purchase", { _id: purchaseId, _request: String(result.id), _phone: phone });
      if (fulfillError) throw new Error(`Number received; saving your order is pending. ${fulfillError.message}`);
      return { success: true };
    } catch (error) {
      if (!(error instanceof FiveSimError) || !/no numbers|not available|not found/i.test(error.message)) {
        // Network/5xx uncertainty is not safe to refund or retry: the supplier might have allocated a number.
        if (!(error instanceof FiveSimError)) throw new Error("Supplier confirmation is pending. Contact Support; the reserved purchase was left for safe reconciliation.");
      }
      await supabaseAdmin.rpc("refund_supplier_purchase", { _id: purchaseId });
      throw new Error(`OUT_OF_STOCK: ${error instanceof Error ? error.message : "No numbers left from the supplier."}`);
    }
  });

export const syncFivesimCatalog = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await requireAdmin(context);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const result = await syncCatalogIfStale(supabaseAdmin);
  if (!result) throw new Error("5sim sync did not return a result.");
  return result;
});

export const fivesimOverview = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await requireAdmin(context);
  const { fivesim } = await import("@/lib/fivesim.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const sync = await syncCatalogIfStale(supabaseAdmin).catch((error) => {
    console.error("Automatic 5sim catalog sync failed", error);
    return { error: error instanceof Error ? error.message : "5sim catalog sync failed." };
  });
  const [profile, live, sold] = await Promise.all([
    fivesim.profile().catch(() => null),
    supabaseAdmin.from("supplier_purchases").select("id, country_code, service, price_naira, supplier_cost, status, created_at, provider_request_id").in("status", ["pending", "active"]).order("created_at", { ascending: false }).limit(50),
    supabaseAdmin.from("supplier_purchases").select("price_naira, supplier_cost").eq("status", "active").not("supplier_cost", "is", null),
  ]);
  const profit = (sold.data ?? []).reduce((sum: number, row: { price_naira: number; supplier_cost: number | null }) => sum + Number(row.price_naira) - Number(row.supplier_cost ?? 0), 0);
  return { balance: profile?.balance ?? null, live: live.data ?? [], profit, catalogSync: sync };
});
