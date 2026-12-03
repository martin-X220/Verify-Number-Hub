import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!secret) return json({ error: "Webhook not configured" }, 500);

  const body = await request.text();
  const signature = request.headers.get("x-paystack-signature") ?? "";
  const hmacKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, new TextEncoder().encode(body)));
  const expected = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  if (signature.length !== expected.length || !/^[a-f0-9]+$/i.test(signature)) return json({ error: "Invalid signature" }, 401);
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= signature.charCodeAt(i) ^ expected.charCodeAt(i);
  if (mismatch !== 0) return json({ error: "Invalid signature" }, 401);

  let event: { event?: string; data?: { reference?: string } };
  try { event = JSON.parse(body); } catch { return json({ error: "Invalid payload" }, 400); }
  if (event.event !== "charge.success") return json({ status: "ignored" });
  const reference = event.data?.reference;
  if (!reference) return json({ status: "ignored" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return json({ error: "Webhook storage is not configured" }, 500);
  const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: existing, error: existingError } = await supabase.from("wallet_transactions").select("reference").eq("reference", reference).maybeSingle();
  if (existingError) return json({ error: "Could not check credit status" }, 500);
  if (existing) {
    await supabase.from("pending_deposits").update({ status: "completed" }).eq("reference", reference).eq("status", "pending");
    return json({ status: "already_credited" });
  }

  const { data: pending, error: pendingError } = await supabase.from("pending_deposits").select("user_id, amount, status").eq("reference", reference).maybeSingle();
  if (pendingError) return json({ error: "Could not load pending deposit" }, 500);
  if (!pending || pending.status !== "pending") {
    console.error("Paystack webhook has no pending deposit", { reference });
    return json({ status: "ignored" });
  }

  let verificationResponse: Response;
  try {
    verificationResponse = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
  } catch (error) {
    console.error("Paystack transaction verification request failed", error);
    return json({ error: "Verification temporarily unavailable" }, 500);
  }
  if (!verificationResponse.ok) return json({ error: "Verification temporarily unavailable" }, 500);
  const verification = await verificationResponse.json().catch(() => null) as {
    status?: boolean;
    data?: { status?: string; reference?: string; amount?: number; metadata?: { user_id?: string } };
  } | null;
  const transaction = verification?.data;
  if (verification?.status !== true || transaction?.status !== "success" || transaction.reference !== reference ||
    transaction.amount !== Math.round(Number(pending.amount) * 100) || transaction.metadata?.user_id !== pending.user_id) {
    console.error("Paystack verified transaction does not match pending deposit", { reference });
    return json({ status: "mismatch" });
  }

  const { error: creditError } = await supabase.rpc("credit_deposit", {
    _user_id: pending.user_id,
    _amount: Number(pending.amount),
    _reference: reference,
  });
  if (creditError) {
    const { data: credited } = await supabase.from("wallet_transactions").select("reference").eq("reference", reference).maybeSingle();
    if (credited) {
      await supabase.from("pending_deposits").update({ status: "completed" }).eq("reference", reference).eq("status", "pending");
      return json({ status: "already_credited" });
    }
    console.error("Paystack deposit credit failed", creditError);
    return json({ error: "Deposit credit failed" }, 500);
  }

  const { error: updateError } = await supabase.from("pending_deposits").update({ status: "completed" }).eq("reference", reference).eq("status", "pending");
  if (updateError) {
    console.error("Could not mark pending deposit completed", updateError);
    return json({ error: "Could not update deposit status" }, 500);
  }
  return json({ status: "credited" });
});
