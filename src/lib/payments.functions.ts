import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { verifiedPaystackTransaction } from "@/lib/paystack";

const Input = z.object({
  provider: z.enum(["paystack", "flutterwave"]),
  amount: z.number().min(100).max(1_000_000),
  origin: z.string().url(),
});

export const initDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof Input>) => Input.parse(d))
  .handler(async ({ data, context }) => {
    const email = (context.claims as { email?: string }).email;
    if (!email) throw new Error("Your account has no email address");
    const reference = `${data.provider === "paystack" ? "PSK" : "FLW"}_${crypto.randomUUID()}`;
    const callback = `${data.origin}/wallet?ref=${reference}`;

    if (data.provider === "paystack") {
      const key = process.env["STRIPE_TEST_API_KEY"];
      if (!key) throw new Error("Paystack is not configured yet");
      if (!key.startsWith("sk_test_")) throw new Error("Paystack test payments are not configured. Please update the payment settings.");
      const res = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ email, amount: Math.round(data.amount * 100), currency: "NGN", reference, callback_url: callback, metadata: { user_id: context.userId } }),
      });
      const j = (await res.json()) as { status: boolean; message: string; data?: { authorization_url: string } };
      if (!res.ok || !j.status || !j.data) throw new Error(j.message === "Invalid key" ? "Paystack rejected the saved test secret. Please update it with your Paystack Test Secret Key." : "Could not start Paystack payment");
      return { url: j.data.authorization_url, reference };
    }

    const key = process.env["FLUTTERWAVE_SECRET_KEY"];
    if (!key) throw new Error("Flutterwave is not configured yet");
    const res = await fetch("https://api.flutterwave.com/v3/payments", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ tx_ref: reference, amount: data.amount, currency: "NGN", redirect_url: callback, customer: { email }, meta: { user_id: context.userId } }),
    });
    const j = (await res.json()) as { status: string; message: string; data?: { link: string } };
    if (j.status !== "success" || !j.data) { console.error("flw init", j); throw new Error("Could not start Flutterwave payment"); }
    return { url: j.data.link, reference };
  });

export const verifyDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { reference: string }) => z.object({ reference: z.string().regex(/^PSK_[a-f0-9-]{36}$/) }).parse(data))
  .handler(async ({ data, context }) => {
    const key = process.env["STRIPE_TEST_API_KEY"];
    if (!key || !key.startsWith("sk_test_")) throw new Error("Paystack test payments are not configured. Please update the payment settings.");
    const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(data.reference)}`, {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!response.ok) throw new Error("Payment verification failed. Please try again.");
    const tx = verifiedPaystackTransaction(await response.json(), data.reference, context.userId);
    if (!tx) throw new Error("Payment was not successful. Your wallet has not been credited.");
    // Only the provider-verified transaction owned by the caller may credit their wallet.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("credit_deposit", { _user_id: context.userId, _amount: tx.amount / 100, _reference: data.reference });
    if (error) {
      // A simultaneous webhook can win the unique-reference race; confirm its persisted credit.
      const { data: existing } = await context.supabase.from("wallet_transactions").select("id").eq("reference", data.reference).eq("user_id", context.userId).maybeSingle();
      if (!existing) throw new Error("Payment verified, but the wallet update is pending. Please try again.");
    }
    return { success: true };
  });
