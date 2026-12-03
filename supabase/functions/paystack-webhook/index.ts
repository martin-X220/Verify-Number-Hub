import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!secret) return json({ error: "Webhook not configured" }, 500);

  const body = await request.text();
  const signature = request.headers.get("x-paystack-signature") ?? "";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  const expected = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  if (signature.length !== expected.length || !/^[a-f0-9]+$/i.test(signature)) return json({ error: "Invalid signature" }, 401);
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= signature.charCodeAt(i) ^ expected.charCodeAt(i);
  if (mismatch !== 0) return json({ error: "Invalid signature" }, 401);

  let event: { event?: string; data?: { reference?: string; amount?: number; metadata?: { user_id?: string; purpose?: string } } };
  try { event = JSON.parse(body); } catch { return json({ error: "Invalid payload" }, 400); }
  if (event.event !== "charge.success") return json({ status: "ignored" });

  const reference = event.data?.reference;
  const amount = event.data?.amount;
  const userId = event.data?.metadata?.user_id;
  if (!reference || !Number.isSafeInteger(amount) || !amount || !userId || event.data?.metadata?.purpose !== "wallet_deposit") {
    return json({ error: "Invalid deposit metadata" }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return json({ error: "Webhook storage is not configured" }, 500);
  const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: existing, error: lookupError } = await supabase.from("wallet_transactions").select("reference").eq("reference", reference).maybeSingle();
  if (lookupError) return json({ error: "Could not check deposit status" }, 500);
  if (existing) return json({ status: "already_credited" });

  const { error: creditError } = await supabase.rpc("credit_deposit", {
    _user_id: userId,
    _amount: amount / 100,
    _reference: reference,
  });
  if (creditError) {
    // credit_deposit is idempotent by unique reference; acknowledge a concurrent webhook only if its credit exists.
    const { data: credited } = await supabase.from("wallet_transactions").select("reference").eq("reference", reference).maybeSingle();
    if (credited) return json({ status: "already_credited" });
    console.error("Paystack deposit credit failed", creditError);
    return json({ error: "Deposit credit failed" }, 500);
  }

  return json({ status: "credited" });
});
