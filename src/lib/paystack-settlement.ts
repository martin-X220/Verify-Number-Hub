import { createServerOnlyFn } from "@tanstack/react-start";
import { validatePaystackPayment } from "./paystack-verification";

export const settlePaystackPayment = createServerOnlyFn(async (key: string, reference: string, userId?: string) => {
  const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!response.ok) throw new Error("Payment verification is temporarily unavailable");
  const payment = validatePaystackPayment(await response.json(), reference, userId);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("settle_paystack_deposit", {
    _reference: payment.reference,
    _user_id: payment.metadata.user_id,
    _amount_minor: payment.amount,
    _currency: payment.currency,
  });
  if (error) throw new Error("Payment does not match a pending wallet deposit");
  return { credited: data === true };
});