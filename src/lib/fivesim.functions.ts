import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const WAIT_MS = 15 * 60 * 1000;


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

const OUT_OF_STOCK_MESSAGE = "Out of stock right now. Please try another country or service. Your wallet was not charged.";

// Price, stock and operator come from the synced catalog tables; 5sim is only called to allocate the number.
export const buySupplierNumber = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: { country: string; service: string }) => z.object({ country: z.string().regex(/^[a-z0-9_]{2,40}$/), service: z.string().regex(/^[a-z0-9_]{1,40}$/) }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: reserved, error } = await supabaseAdmin.rpc("reserve_catalog_purchase", { _user: context.userId, _country: data.country, _service: data.service });
    const reservation = reserved as { id?: string; operator?: string } | null;
    if (error || !reservation?.id || !reservation.operator) {
      const reason = error?.message ?? "";
      if (reason.includes("INSUFFICIENT")) throw new Error("Insufficient balance, Fund Wallet");
      if (reason.includes("OUT_OF_STOCK")) throw new Error(OUT_OF_STOCK_MESSAGE);
      throw new Error("Could not reserve wallet funds. Your wallet was not charged.");
    }
    const purchaseId = reservation.id;
    const { fivesim, FiveSimError } = await import("@/lib/fivesim.server");
    try {
      const result = await fivesim.buy(data.country, reservation.operator, data.service);
      if (!result.id || !result.phone) throw new Error("Supplier returned no number allocation.");
      const phone = result.phone.startsWith("+") ? result.phone : `+${result.phone}`;
      const { error: fulfillError } = await supabaseAdmin.rpc("fulfill_supplier_purchase", { _id: purchaseId, _request: String(result.id), _phone: phone });
      if (fulfillError) throw new Error(`Number received; saving your order is pending. ${fulfillError.message}`);
      return { success: true };
    } catch (error) {
      // Network/5xx uncertainty is not safe to refund or retry: the supplier might have allocated a number.
      if (!(error instanceof FiveSimError)) throw new Error("Supplier confirmation is pending. Contact Support; the reserved purchase was left for safe reconciliation.");
      await supabaseAdmin.rpc("refund_supplier_purchase", { _id: purchaseId });
      if (/no free phones|no numbers|not available|no product/i.test(error.message)) {
        await supabaseAdmin.from("fivesim_prices").update({ stock_count: 0, is_available: false, updated_at: new Date().toISOString() }).eq("country_code", data.country).eq("service_code", data.service);
        throw new Error("Out of stock right now. Please try another country or service. Your wallet was refunded.");
      }
      console.error("5sim rejected purchase", error.message);
      throw new Error("Temporarily restocking, please try another country. Your wallet was refunded.");
    }
  });

export const fivesimOverview = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await requireAdmin(context);
  const { fivesim } = await import("@/lib/fivesim.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [profile, live, sold, run, state] = await Promise.all([
    fivesim.profile().catch(() => null),
    supabaseAdmin.from("supplier_purchases").select("id, country_code, service, price_naira, supplier_cost, status, created_at, provider_request_id").in("status", ["pending", "active"]).order("created_at", { ascending: false }).limit(50),
    supabaseAdmin.from("supplier_purchases").select("price_naira, supplier_cost").eq("status", "active").not("supplier_cost", "is", null),
    supabaseAdmin.from("fivesim_sync_runs").select("services_count, countries_count, prices_count, completed_at").order("completed_at", { ascending: false }).limit(1).maybeSingle(),
    supabaseAdmin.from("fivesim_sync_state").select("last_error, updated_at").eq("id", 1).maybeSingle(),
  ]);
  const profit = (sold.data ?? []).reduce((sum: number, row: { price_naira: number; supplier_cost: number | null }) => sum + Number(row.price_naira) - Number(row.supplier_cost ?? 0), 0);
  return {
    balance: profile?.balance ?? null, live: live.data ?? [], profit,
    catalogSync: { services: run.data?.services_count ?? null, countries: run.data?.countries_count ?? null, prices: run.data?.prices_count ?? null, lastSync: run.data?.completed_at ?? null, error: state.data?.last_error ?? null },
  };
});
