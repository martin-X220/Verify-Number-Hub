import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-paystack-signature",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: { ok: boolean; error?: string; credited_count: number; [key: string]: unknown }, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const fail = (error: string, status = 400) => json({ ok: false, error, credited_count: 0 }, status);
const dbUrl = () => Deno.env.get("SUPABASE_URL");

async function adminClientFor(request: Request) {
  const url = dbUrl();
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = request.headers.get("Authorization");
  if (!url || !anonKey || !serviceKey || !authorization?.startsWith("Bearer ")) throw new Error("Sign in as an active admin to reconcile deposits.");

  const authClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await authClient.auth.getUser(authorization.slice("Bearer ".length));
  if (authError || !authData.user) throw new Error("Your session is invalid. Sign in again.");

  const adminClient = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const [{ data: role, error: roleError }, { data: profile, error: profileError }] = await Promise.all([
    adminClient.from("user_roles").select("id").eq("user_id", authData.user.id).eq("role", "admin").eq("is_active", true).maybeSingle(),
    adminClient.from("profiles").select("suspended").eq("id", authData.user.id).maybeSingle(),
  ]);
  if (roleError || profileError) throw new Error("Could not verify admin access.");
  if (!role || profile?.suspended !== false) throw new Error("Only an active admin can reconcile deposits.");
  return adminClient;
}

type PaystackTx = {
  status?: string;
  reference?: string;
  amount?: number;
  currency?: string;
  metadata?: { user_id?: string; purpose?: string };
  customer?: { email?: string };
};

async function findUserByEmail(adminClient: ReturnType<typeof createClient>, email: string) {
  const { data, error } = await adminClient.from("profiles").select("id, email").ilike("email", email).limit(2);
  if (error) throw new Error("Could not look up the account email.");
  if (data?.length !== 1 || data[0].email?.toLowerCase() !== email.toLowerCase()) return null;
  return data[0].id as string;
}

async function creditVerifiedTransaction(adminClient: ReturnType<typeof createClient>, tx: PaystackTx, expectedEmail?: string, expectedAmount?: number) {
  const reference = tx.reference;
  const amount = tx.amount;
  if (tx.status !== "success" || !reference || !reference.startsWith("PSK_") || tx.currency !== "NGN" || !Number.isSafeInteger(amount) || !amount || amount <= 0) {
    return { status: "not_successful", credited: false, reference: reference ?? "" };
  }
  if (expectedAmount !== undefined && amount !== Math.round(expectedAmount * 100)) {
    return { status: "amount_mismatch", credited: false, reference };
  }

  let userId = tx.metadata?.user_id;
  if (expectedEmail) {
    const email = tx.customer?.email;
    if (!email || email.toLowerCase() !== expectedEmail.toLowerCase()) return { status: "email_mismatch", credited: false, reference };
    const matchedUserId = await findUserByEmail(adminClient, expectedEmail);
    if (!matchedUserId || (userId && userId !== matchedUserId)) return { status: "email_not_matched_to_user", credited: false, reference };
    userId = matchedUserId;
  } else if (!userId && tx.customer?.email) {
    userId = await findUserByEmail(adminClient, tx.customer.email) ?? undefined;
  }
  if (!userId) return { status: "user_not_found", credited: false, reference };

  const { data: existing, error: lookupError } = await adminClient.from("wallet_transactions").select("reference").eq("reference", reference).maybeSingle();
  if (lookupError) throw new Error("Could not check whether this payment was already credited.");
  if (existing) return { status: "already_credited", credited: false, reference };

  const { error: creditError } = await adminClient.rpc("credit_deposit", { _user_id: userId, _amount: amount / 100, _reference: reference });
  if (creditError) {
    const { data: credited } = await adminClient.from("wallet_transactions").select("reference").eq("reference", reference).maybeSingle();
    if (credited) return { status: "already_credited", credited: false, reference };
    console.error("Paystack deposit credit failed", { reference, creditError });
    throw new Error("Paystack confirmed this payment, but wallet credit failed. Retry safely or contact support.");
  }
  return { status: "credited", credited: true, reference };
}

async function reconcile(request: Request, paystackKey: string) {
  let adminClient: Awaited<ReturnType<typeof adminClientFor>>;
  try { adminClient = await adminClientFor(request); } catch (error) { return fail(error instanceof Error ? error.message : "Admin authorization failed.", 403); }

  let response: Response;
  try {
    response = await fetch("https://api.paystack.co/transaction?status=success&perPage=100", { headers: { Authorization: `Bearer ${paystackKey}` } });
  } catch (error) {
    console.error("Paystack transaction listing failed", error);
    return fail("Could not reach Paystack. Please try again.", 502);
  }
  console.log("Paystack reconciliation API response status:", response.status);
  const result = await response.json().catch(() => null) as { status?: boolean; message?: string; data?: PaystackTx[] } | null;
  if (!response.ok || result?.status !== true || !Array.isArray(result.data)) {
    console.error("Paystack transaction list error", { status: response.status, message: result?.message });
    return fail(result?.message || "Paystack could not list successful transactions.", 502);
  }

  let credited_count = 0;
  let already_credited_count = 0;
  const list: Array<{ reference: string; status: string }> = [];
  for (const item of result.data) {
    const reference = item.reference;
    if (item.status !== "success" || !reference?.startsWith("PSK_")) continue;
    try {
      const verifiedResponse = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, { headers: { Authorization: `Bearer ${paystackKey}` } });
      if (!verifiedResponse.ok) {
        console.error("Paystack verification status during reconcile:", verifiedResponse.status, reference);
        list.push({ reference, status: "verification_failed" });
        continue;
      }
      const verified = await verifiedResponse.json().catch(() => null) as { status?: boolean; data?: PaystackTx } | null;
      if (verified?.status !== true || verified.data?.reference !== reference) {
        list.push({ reference, status: "verification_failed" });
        continue;
      }
      const credit = await creditVerifiedTransaction(adminClient, verified.data);
      if (credit.credited) credited_count++;
      if (credit.status === "already_credited") already_credited_count++;
      list.push({ reference, status: credit.status });
    } catch (error) {
      console.error("Could not reconcile Paystack reference", { reference, error });
      list.push({ reference, status: "error" });
    }
  }
  return json({ ok: true, credited_count, already_credited_count, list });
}

async function manualCredit(request: Request, body: { reference?: unknown; email?: unknown; amount?: unknown }, paystackKey: string) {
  let adminClient: Awaited<ReturnType<typeof adminClientFor>>;
  try { adminClient = await adminClientFor(request); } catch (error) { return fail(error instanceof Error ? error.message : "Admin authorization failed.", 403); }
  const reference = typeof body.reference === "string" ? body.reference.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const amount = typeof body.amount === "number" ? body.amount : Number(body.amount);
  if (!/^PSK_[a-f0-9-]{36}$/i.test(reference) || !email.includes("@") || !Number.isFinite(amount) || amount < 100 || amount > 1_000_000) {
    return fail("Enter a valid Paystack reference, account email, and amount between ₦100 and ₦1,000,000.");
  }
  let response: Response;
  try {
    response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, { headers: { Authorization: `Bearer ${paystackKey}` } });
  } catch (error) {
    console.error("Paystack manual verification failed", error);
    return fail("Could not reach Paystack. Please try again.", 502);
  }
  console.log("Paystack manual verification API response status:", response.status);
  const verified = await response.json().catch(() => null) as { status?: boolean; message?: string; data?: PaystackTx } | null;
  if (!response.ok || verified?.status !== true || !verified.data || verified.data.reference !== reference) {
    return fail(verified?.message || "Paystack could not verify this reference.", 400);
  }
  try {
    const credit = await creditVerifiedTransaction(adminClient, verified.data, email, amount);
    if (credit.status !== "credited" && credit.status !== "already_credited") return fail(`Payment not credited: ${credit.status.replaceAll("_", " ")}.`, 400);
    return json({ ok: true, credited_count: credit.credited ? 1 : 0, status: credit.status, reference });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Could not credit this payment.", 500);
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return fail("Method not allowed.", 405);
  try {
    const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!secret) return fail("PAYSTACK_SECRET_KEY missing in Supabase Secrets - add it in Supabase Dashboard > Settings > Edge Functions > Secrets", 500);
    const rawBody = await request.text();
    let body: { action?: string; reference?: unknown; email?: unknown; amount?: unknown; event?: string; data?: { reference?: string } };
    try { body = JSON.parse(rawBody); } catch { return fail("Invalid JSON request body.", 400); }
    if (body.action === "reconcile") return await reconcile(request, secret);
    if (body.action === "manual_credit") return await manualCredit(request, body, secret);

    const signature = request.headers.get("x-paystack-signature") ?? "";
    const hmacKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
    const digest = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, new TextEncoder().encode(rawBody)));
    const expected = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    if (signature.length !== expected.length || !/^[a-f0-9]+$/i.test(signature)) return fail("Invalid Paystack signature.", 401);
    let mismatch = 0;
    for (let i = 0; i < expected.length; i++) mismatch |= signature.charCodeAt(i) ^ expected.charCodeAt(i);
    if (mismatch !== 0) return fail("Invalid Paystack signature.", 401);

    if (body.event !== "charge.success") return json({ ok: true, credited_count: 0, status: "ignored" });
    const reference = body.data?.reference;
    if (!reference) return json({ ok: true, credited_count: 0, status: "ignored" });
    const url = dbUrl();
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return fail("Webhook storage is not configured.", 500);
    const adminClient = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

    let response: Response;
    try {
      response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, { headers: { Authorization: `Bearer ${secret}` } });
    } catch (error) {
      console.error("Paystack transaction verification request failed", error);
      return fail("Paystack verification is temporarily unavailable.", 502);
    }
    if (!response.ok) return fail("Paystack verification is temporarily unavailable.", 502);
    const verified = await response.json().catch(() => null) as { status?: boolean; data?: PaystackTx } | null;
    if (verified?.status !== true || !verified.data || verified.data.reference !== reference || verified.data.metadata?.purpose !== "wallet_deposit") {
      return json({ ok: true, credited_count: 0, status: "verification_mismatch" });
    }
    const credit = await creditVerifiedTransaction(adminClient, verified.data);
    return json({ ok: true, credited_count: credit.credited ? 1 : 0, status: credit.status });
  } catch (error) {
    console.error("Paystack webhook handler failed", error);
    return fail(error instanceof Error ? error.message : "Unexpected payment processing error.", 500);
  }
});
