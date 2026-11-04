import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";
import { verifiedPaystackTransaction } from "@/lib/paystack";

export const Route = createFileRoute("/api/public/paystack-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const key = process.env["STRIPE_TEST_API_KEY"];
        if (!key) return new Response("not configured", { status: 500 });
        if (!key.startsWith("sk_test_")) return new Response("test payments not configured", { status: 503 });
        const body = await request.text();
        const sig = request.headers.get("x-paystack-signature") ?? "";
        const expected = createHmac("sha512", key).update(body).digest("hex");
        if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
          return new Response("invalid signature", { status: 401 });
        }
        const evt = JSON.parse(body) as { event: string; data?: { reference?: string } };
        if (evt.event.startsWith("transfer.") && evt.data?.reference?.startsWith("WDRPAY_")) {
          // Re-check the transfer with Paystack before updating payout status
          const tv = await fetch(`https://api.paystack.co/transfer/verify/${encodeURIComponent(evt.data.reference)}`, { headers: { Authorization: `Bearer ${key}` } });
          const tj = (await tv.json().catch(() => ({}))) as { status?: boolean; data?: { status?: string; reference?: string } };
          if (!tv.ok || !tj.status || tj.data?.reference !== evt.data.reference) return new Response("not verified", { status: 400 });
          const st = tj.data?.status;
          const payout = st === "success" ? "paid" : st === "failed" || st === "reversed" ? "failed" : null;
          if (payout) {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            if (payout === "paid") await supabaseAdmin.from("withdrawals").update({ payout_status: "paid", payout_error: null }).eq("transfer_reference", evt.data.reference).eq("status", "approved");
            else {
              const { data: wd } = await supabaseAdmin.from("withdrawals").select("id").eq("transfer_reference", evt.data.reference).eq("status", "approved").maybeSingle();
              if (wd) await supabaseAdmin.rpc("fail_withdrawal_payout", { _id: wd.id, _error: `Transfer ${st}` });
            }
          }
          return new Response("ok");
        }
        if (evt.event !== "charge.success" || !evt.data?.reference) return new Response("ignored");

        // Re-verify with Paystack before crediting
        const ref = evt.data.reference;
        const vr = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(ref)}`, { headers: { Authorization: `Bearer ${key}` } });
        if (!vr.ok) return new Response("verification unavailable", { status: 502 });
        const tx = verifiedPaystackTransaction(await vr.json(), ref);
        const userId = tx?.metadata?.user_id;
        if (!tx || !userId) return new Response("not verified", { status: 400 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await supabaseAdmin.rpc("credit_deposit", { _user_id: userId, _amount: tx.amount / 100, _reference: ref });
        if (error) { console.error(error); return new Response("error", { status: 500 }); }
        return new Response("ok");
      },
    },
  },
});
