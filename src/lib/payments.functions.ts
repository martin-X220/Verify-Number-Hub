import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const ALLOWED_ORIGINS = [
  "https://verifynumberhub.lovable.app",
  "https://verify-number-hub.lovable.app",
  "http://localhost:5173",
] as const;
const FALLBACK_CALLBACK = "https://verifynumberhub.lovable.app/wallet";

const Input = z.object({
  provider: z.enum(["paystack", "flutterwave"]),
  amount: z.number().min(100).max(1_000_000),
  origin: z.string().url(),
  reference: z.string().regex(/^VNH_\d+_[a-z0-9]{8}$/i).optional(),
});

export const initDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof Input>) => Input.parse(d))
  .handler(async ({ data, context }) => {
    const email = (context.claims as { email?: string }).email;
    if (!email) throw new Error("Your account has no email address");
    const reference = data.provider === "paystack"
      ? data.reference ?? `VNH_${Date.now()}_${Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => "abcdefghijklmnopqrstuvwxyz0123456789"[byte % 36]).join("")}`
      : `FLW_${crypto.randomUUID()}`;
    const callbackOrigin = (ALLOWED_ORIGINS as readonly string[]).includes(data.origin) ? data.origin : "https://verifynumberhub.lovable.app";
    const callback = callbackOrigin === "https://verifynumberhub.lovable.app" && !ALLOWED_ORIGINS.includes(data.origin as (typeof ALLOWED_ORIGINS)[number])
      ? FALLBACK_CALLBACK
      : `${callbackOrigin}/wallet?ref=${encodeURIComponent(reference)}`;

    if (data.provider === "paystack") {
      const key = process.env["PAYSTACK_SECRET_KEY"];
      if (!key) throw new Error("Paystack is not configured yet");
      const res = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ email, amount: Math.round(data.amount * 100), currency: "NGN", reference, callback_url: callback, metadata: { user_id: context.userId, purpose: "wallet_deposit", email } }),
      });
      const j = (await res.json()) as { status: boolean; message: string; data?: { authorization_url: string } };
      if (!res.ok || !j.status || !j.data) throw new Error(j.message === "Invalid key" ? "Paystack key invalid - check PAYSTACK_SECRET_KEY in Secrets" : "Could not start Paystack payment");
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
