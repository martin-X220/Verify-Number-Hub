import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { COUNTRIES, COUNTRY_CODES } from "@/data/countries";

const services: Record<string, string> = { whatsapp: "WhatsApp", instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok" };
type Stock = { id: string; country_code: string; platform: string; masked_number: string; price: number; count: number; countryId: string; applicationId: string };
function stockRows(limits: Record<string, unknown>): Stock[] {
  const countriesByCode = Object.fromEntries(COUNTRIES.map((country) => [COUNTRY_CODES[country.name], country]));
  const result: Stock[] = [];
  for (const country of Object.values(limits)) {
    if (!country || typeof country !== "object") continue;
    for (const value of Object.values(country)) {
      const row = value as { country?: string; application?: string; country_id?: string; application_id?: string; count?: number };
      const code = row.country?.toUpperCase();
      const platform = services[row.application?.trim().toLowerCase() ?? ""];
      const countryInfo = code ? countriesByCode[code] : undefined;
      if (!code || !countryInfo || !platform || !row.country_id || !row.application_id || Number(row.count) <= 0) continue;
      result.push({ id: `SMSMAN-${row.country_id}-${row.application_id}`, country_code: code, platform, masked_number: `${countryInfo.dial} · Number assigned on purchase`, price: code === "GH" ? 1300 : 1500, count: Number(row.count), countryId: String(row.country_id), applicationId: String(row.application_id) });
    }
  }
  return result;
}
export const listSupplierStock = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async () => {
  const { smsman } = await import("@/lib/smsman.server");
  const limits = await smsman("limits");
  if (limits["error_code"]) throw new Error("Could not load SMS-MAN stock. Check supplier settings.");
  return stockRows(limits);
});
export const buySupplierNumber = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: { id: string }) => z.object({ id: z.string().regex(/^SMSMAN-\d+-\d+$/) }).parse(data))
  .handler(async ({ data, context }) => {
    const { smsman } = await import("@/lib/smsman.server");
    const item = stockRows(await smsman("limits")).find((item) => item.id === data.id);
    if (!item) throw new Error("This supplier stock is no longer available.");
    const { data: purchaseId, error } = await context.supabase.rpc("reserve_supplier_purchase", { _country: item.country_code, _service: item.platform });
    if (error || !purchaseId) throw new Error(error?.message ?? "Could not reserve wallet funds.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Network uncertainty must not create a second purchase or an unearned refund.
    let response: Record<string, unknown>;
    try { response = await smsman("get-number", { country_id: item.countryId, application_id: item.applicationId }); }
    catch { throw new Error("Supplier confirmation is pending. Contact Support; do not buy again yet."); }
    if (response["error_code"]) {
      await supabaseAdmin.rpc("refund_supplier_purchase", { _id: purchaseId });
      throw new Error("Supplier could not provide a number. Your wallet reservation was refunded.");
    }
    const requestId = response["request_id"];
    const number = response["number"];
    if ((typeof requestId !== "string" && typeof requestId !== "number") || (typeof number !== "string" && typeof number !== "number")) throw new Error("Supplier confirmation is pending. Contact Support with your purchase details.");
    await supabaseAdmin.from("supplier_purchases").update({ provider_request_id: String(requestId) }).eq("id", purchaseId);
    const { error: fulfillError } = await supabaseAdmin.rpc("fulfill_supplier_purchase", { _id: purchaseId, _request: String(requestId), _phone: String(number).startsWith("+") ? String(number) : `+${number}` });
    if (fulfillError) throw new Error("Number received; saving your order is pending. Contact Support before buying again.");
    return { success: true };
  });
export const pollSupplierCodes = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: purchases, error } = await context.supabase.from("supplier_purchases").select("id, order_id, provider_request_id").eq("user_id", context.userId).eq("status", "active").limit(10);
  if (error) throw new Error("Could not read supplier orders.");
  const { smsman } = await import("@/lib/smsman.server");
  for (const purchase of purchases ?? []) {
    if (!purchase.order_id || !purchase.provider_request_id) continue;
    const { data: order } = await context.supabase.from("orders").select("status, otp_code").eq("id", purchase.order_id).maybeSingle();
    if (!order || order.status !== "active" || order.otp_code) continue;
    const result = await smsman("get-sms", { request_id: purchase.provider_request_id });
    if (typeof result["sms_code"] === "string" && result["sms_code"].trim()) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("orders").update({ otp_code: result["sms_code"] }).eq("id", purchase.order_id).eq("user_id", context.userId).eq("status", "active");
    }
  }
  return { success: true };
});

export const cancelSupplierOrder = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: { orderId: string }) => z.object({ orderId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: purchase } = await context.supabase.from("supplier_purchases").select("id, provider_request_id").eq("user_id", context.userId).eq("order_id", data.orderId).eq("status", "active").maybeSingle();
    if (!purchase?.provider_request_id) return { supplier: false };
    const { data: order } = await context.supabase.from("orders").select("otp_code, created_at, status").eq("id", data.orderId).maybeSingle();
    if (!order || order.status !== "active") throw new Error("Order is no longer active.");
    if (order.otp_code) throw new Error("OTP_ALREADY_RECEIVED");
    if (Date.now() - Date.parse(order.created_at) < 600000) throw new Error("TOO_EARLY");
    const { smsman } = await import("@/lib/smsman.server");
    const response = await smsman("set-status", { request_id: purchase.provider_request_id, status: "reject" });
    if (response["error_code"]) throw new Error("Supplier cancellation was not confirmed. Your wallet has not been refunded.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("refund_supplier_purchase", { _id: purchase.id });
    if (error) throw new Error("Supplier cancellation confirmed; wallet refund is pending. Contact Support.");
    return { supplier: true };
  });