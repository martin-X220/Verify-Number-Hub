import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "crypto";

export const Route = createFileRoute("/api/public/flutterwave-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const key = process.env["FLUTTERWAVE_SECRET_KEY"];
        const hash = process.env["FLUTTERWAVE_WEBHOOK_HASH"];
        if (!key || !hash) return new Response("not configured", { status: 500 });
        const sig = request.headers.get("verif-hash") ?? "";
        if (sig.length !== hash.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(hash))) {
          return new Response("invalid signature", { status: 401 });
        }
        const evt = (await request.json()) as { event?: string; data?: { id?: number } };
        if (evt.event !== "charge.completed" || !evt.data?.id) return new Response("ignored");

        // Re-verify with Flutterwave before crediting
        const vr = await fetch(`https://api.flutterwave.com/v3/transactions/${evt.data.id}/verify`, { headers: { Authorization: `Bearer ${key}` } });
        const v = (await vr.json()) as { data?: { status: string; amount: number; currency: string; tx_ref: string; meta?: { user_id?: string } } };
        const d = v.data;
        const userId = d?.meta?.user_id;
        if (d?.status !== "successful" || d.currency !== "NGN" || !userId || !d.tx_ref.startsWith("FLW_")) return new Response("not verified", { status: 400 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await supabaseAdmin.rpc("credit_deposit", { _user_id: userId, _amount: d.amount, _reference: d.tx_ref });
        if (error) { console.error(error); return new Response("error", { status: 500 }); }
        return new Response("ok");
      },
    },
  },
});
