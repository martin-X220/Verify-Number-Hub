import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";
import { settlePaystackPayment } from "@/lib/paystack-settlement";

export const Route = createFileRoute("/api/public/paystack-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const key = process.env["PAYSTACK_SECRET_KEY"];
        if (!key) return new Response("not configured", { status: 500 });
        const body = await request.text();
        const sig = request.headers.get("x-paystack-signature") ?? "";
        const expected = createHmac("sha512", key).update(body).digest("hex");
        if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
          return new Response("invalid signature", { status: 401 });
        }
        try {
          const evt = JSON.parse(body) as { event?: string; data?: { reference?: unknown } };
          if (evt.event !== "charge.success") return new Response("ignored");
          const ref = evt.data?.reference;
          if (typeof ref !== "string" || ref.length > 100 || !/^PSK_[a-zA-Z0-9-]+$/.test(ref)) return new Response("invalid reference", { status: 400 });
          await settlePaystackPayment(key, ref);
          return new Response("ok");
        } catch {
          return new Response("verification failed", { status: 503 });
        }
      },
    },
  },
});
