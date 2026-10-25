import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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
      const key = process.env["PAYSTACK_SECRET_KEY"];
      if (!key) throw new Error("Paystack is not configured yet");
      const res = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ email, amount: Math.round(data.amount * 100), reference, callback_url: callback, metadata: { user_id: context.userId } }),
      });
      const j = (await res.json()) as { status: boolean; message: string; data?: { authorization_url: string } };
      if (!j.status || !j.data) { console.error("paystack init", j); throw new Error("Could not start Paystack payment"); }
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
