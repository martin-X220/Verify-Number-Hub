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
  if (existing) return json({ status: "already_credited" });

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
    data?: { status?: string; reference?: string; amount?: number; currency?: string; domain?: string; metadata?: { user_id?: string; purpose?: string } };
  } | null;
  const transaction = verification?.data;
  const userId = transaction?.metadata?.user_id;
  const amount = transaction?.amount;
  if (verification?.status !== true || transaction?.status !== "success" || transaction.reference !== reference ||
    transaction.currency !== "NGN" || transaction.metadata?.purpose !== "wallet_deposit" || !userId ||
    !Number.isSafeInteger(amount) || !amount || amount <= 0) {
    console.error("Paystack verified transaction is not a valid wallet deposit", { reference });
    return json({ status: "mismatch" });
  }

  // pending_deposits is optional for deployments that have not applied its migration.
  let pending: { user_id: string; amount: number; status: string } | null = null;
  try {
    const result = await supabase.from("pending_deposits").select("user_id, amount, status").eq("reference", reference).maybeSingle();
    if (!result.error) pending = result.data;
    else if (!(["42P01", "PGRST205"].includes(result.error.code ?? ""))) {
      console.error("Could not read optional pending deposit", result.error);
      return json({ error: "Could not check pending deposit" }, 500);
    }
  } catch (error) {
    console.error("Optional pending_deposits table unavailable", error);
  }

  if (pending && (pending.status !== "pending" || pending.user_id !== userId || Math.round(Number(pending.amount) * 100) !== amount)) {
    console.error("Paystack transaction does not match pending deposit", { reference });
    return json({ status: "mismatch" });
  }

  const { error: creditError } = await supabase.rpc("credit_deposit", {
    _user_id: userId,
    _amount: amount / 100,
    _reference: reference,
  });
  if (creditError) {
    const { data: credited } = await supabase.from("wallet_transactions").select("reference").eq("reference", reference).maybeSingle();
    if (!credited) {
      console.error("Paystack deposit credit failed", creditError);
      return json({ error: "Deposit credit failed" }, 500);
    }
  }

  if (pending) {
    try {
      const { error } = await supabase.from("pending_deposits").update({ status: "completed" }).eq("reference", reference).eq("status", "pending");
      if (error) console.error("Could not mark optional pending deposit completed", error);
    } catch (error) {
      console.error("Could not update optional pending deposit", error);
    }
  }
  return json({ status: creditError ? "already_credited" : "credited" });
});
