import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { settlePaystackPayment } from "./paystack-settlement";

const Input = z.object({
  provider: z.enum(["paystack", "flutterwave"]),
  amount: z.number().finite().min(100).max(1_000_000).refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.00001, "Use at most two decimal places"),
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
      const key = process.env["PAYSTACK_SECRET_KEY"];
      const publicKey = process.env["PAYSTACK_PUBLIC_KEY"];
      if (!key || !publicKey) throw new Error("Paystack is not configured yet");
      if (!(key.startsWith("sk_test_") && publicKey.startsWith("pk_test_")) &&
          !(key.startsWith("sk_live_") && publicKey.startsWith("pk_live_"))) {
        throw new Error("Paystack keys must use the same payment mode");
      }
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin.from("deposit_intents").insert({
        reference, user_id: context.userId, amount_minor: Math.round(data.amount * 100), currency: "NGN",
      });
      if (error) throw new Error("Could not record your deposit");
      const res = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ email, amount: Math.round(data.amount * 100), currency: "NGN", reference, callback_url: callback, metadata: { user_id: context.userId } }),
      });
      const j = (await res.json()) as { status: boolean; data?: { authorization_url: string; access_code: string } };
      if (!res.ok || !j.status || !j.data?.access_code) throw new Error("Could not start Paystack payment");
      return { url: j.data.authorization_url, reference, accessCode: j.data.access_code };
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

export const verifyPaystackDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { reference: string }) => z.object({ reference: z.string().max(100).regex(/^PSK_[a-zA-Z0-9-]+$/) }).parse(data))
  .handler(async ({ data, context }) => {
    const key = process.env["PAYSTACK_SECRET_KEY"];
    if (!key) throw new Error("Paystack is not configured yet");
    const { data: intent, error } = await context.supabase.from("deposit_intents")
      .select("reference").eq("reference", data.reference).eq("user_id", context.userId).maybeSingle();
    if (error || !intent) throw new Error("Deposit not found");
    return settlePaystackPayment(key, data.reference, context.userId);
  });
