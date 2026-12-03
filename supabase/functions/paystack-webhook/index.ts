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
const isNewReference = (reference: string) => /^VNH_\d+_[a-z0-9]{8}$/i.test(reference);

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

async function authenticatedClientFor(request: Request) {
  const url = dbUrl();
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = request.headers.get("Authorization");
  if (!url || !anonKey || !serviceKey || !authorization?.startsWith("Bearer ")) throw new Error("Sign in to verify your payment.");
  const authClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await authClient.auth.getUser(authorization.slice("Bearer ".length));
  if (error || !data.user) throw new Error("Your session is invalid. Sign in again.");
  return { adminClient: createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }), user: data.user };
}

type PaystackTx = {
  id?: number;
  status?: string;
  reference?: string;
  amount?: number;
  currency?: string;
  created_at?: string;
  paid_at?: string;
  metadata?: { user_id?: string; purpose?: string };
  customer?: { email?: string };
};

async function findUserByEmail(adminClient: ReturnType<typeof createClient>, email: string) {
  const { data, error } = await adminClient.from("profiles").select("id, email").ilike("email", email).limit(2);
  if (error) throw new Error("Could not look up the account email.");
  if (data?.length !== 1 || data[0].email?.toLowerCase() !== email.toLowerCase()) return null;
  return data[0].id as string;
}

async function internalLegacyReference(reference: string, email: string, amount: number, paidAt: string) {
  const input = `${reference.toLowerCase()}|${email.trim().toLowerCase()}|${amount}|${paidAt}`;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input)));
  return `LEGACY_${[...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

function datesMatch(a: string, b: string) {
  const first = Date.parse(a);
  const second = Date.parse(b);
  return Number.isFinite(first) && Number.isFinite(second) && new Date(first).toISOString().slice(0, 10) === new Date(second).toISOString().slice(0, 10);
}

async function creditVerifiedTransaction(
  adminClient: ReturnType<typeof createClient>,
  tx: PaystackTx,
  expectedEmail?: string,
  expectedAmount?: number,
  expectedUserId?: string,
) {
  const reference = tx.reference?.trim();
  const amount = tx.amount;
  if (tx.status !== "success" || !reference || tx.currency !== "NGN" || !Number.isSafeInteger(amount) || !amount || amount <= 0) {
    return { status: "not_successful", credited: false, reference: reference ?? "" };
  }
  if (expectedAmount !== undefined && amount !== Math.round(expectedAmount * 100)) return { status: "amount_mismatch", credited: false, reference };

  const email = tx.customer?.email?.trim();
  let userId = tx.metadata?.user_id;
  if (expectedEmail) {
    if (!email || email.toLowerCase() !== expectedEmail.toLowerCase()) return { status: "email_mismatch", credited: false, reference };
    const matchedUserId = await findUserByEmail(adminClient, expectedEmail);
    if (!matchedUserId || (userId && userId !== matchedUserId)) return { status: "email_not_matched_to_user", credited: false, reference };
    userId = matchedUserId;
  } else if (!userId && email) {
    userId = await findUserByEmail(adminClient, email) ?? undefined;
  }
  if (!userId || (expectedUserId && userId !== expectedUserId)) return { status: "user_not_found", credited: false, reference };

  const payerEmail = email ?? (await adminClient.from("profiles").select("email").eq("id", userId).maybeSingle()).data?.email;
  const paidAt = tx.paid_at ?? tx.created_at;
  const legacy = !isNewReference(reference);
  if (legacy && (!payerEmail || !paidAt || !Number.isFinite(Date.parse(paidAt)))) {
    return { status: "legacy_payment_missing_match_fields", credited: false, reference };
  }

  // For legacy provider references, match on reference, owner email, amount and calendar date.
  // This avoids treating a repeated old provider reference as proof that a different payment was credited.
  if (legacy) {
    const { data: sameOwner, error } = await adminClient.from("wallet_transactions").select("reference, amount, created_at")
      .eq("reference", reference).eq("user_id", userId).eq("type", "deposit").limit(20);
    if (error) throw new Error("Could not check whether this payment was already credited.");
    if (sameOwner?.some((row: { amount: number; created_at: string }) => Number(row.amount) * 100 === amount && datesMatch(row.created_at, paidAt!))) {
      return { status: "already_credited", credited: false, reference };
    }
  }

  const { data: rawReference, error: rawLookupError } = await adminClient.from("wallet_transactions").select("user_id, type, amount")
    .eq("reference", reference).maybeSingle();
  if (rawLookupError) throw new Error("Could not check whether this payment was already credited.");
  let ledgerReference = reference;
  if (rawReference) {
    if (rawReference.user_id === userId && rawReference.type === "deposit" && Number(rawReference.amount) * 100 === amount && (!legacy || datesMatch(String((await adminClient.from("wallet_transactions").select("created_at").eq("reference", reference).eq("user_id", userId).maybeSingle()).data?.created_at ?? ""), paidAt!))) {
      return { status: "already_credited", credited: false, reference };
    }
    if (!payerEmail || !paidAt) return { status: "legacy_payment_missing_match_fields", credited: false, reference };
    ledgerReference = await internalLegacyReference(reference, payerEmail, amount, paidAt);
  }

  if (ledgerReference !== reference) {
    const { data: existingInternal, error } = await adminClient.from("wallet_transactions").select("user_id, type, amount").eq("reference", ledgerReference).maybeSingle();
    if (error) throw new Error("Could not check whether this payment was already credited.");
    if (existingInternal) {
      if (existingInternal.user_id === userId && existingInternal.type === "deposit" && Number(existingInternal.amount) * 100 === amount) return { status: "already_credited", credited: false, reference };
      throw new Error("A legacy payment reference conflicts with another ledger entry.");
    }
  }

  const { error: creditError } = await adminClient.rpc("credit_deposit", { _user_id: userId, _amount: amount / 100, _reference: ledgerReference });
  if (creditError) {
    const { data: credited } = await adminClient.from("wallet_transactions").select("user_id, type, amount").eq("reference", ledgerReference).maybeSingle();
    if (credited?.user_id === userId && credited.type === "deposit" && Number(credited.amount) * 100 === amount) return { status: "already_credited", credited: false, reference };
    console.error("Paystack deposit credit failed", { reference, creditError });
    throw new Error("Paystack confirmed this payment, but wallet credit failed. Retry safely or contact support.");
  }
  return { status: "credited", credited: true, reference };
}

async function verifyPayment(request: Request, body: { reference?: unknown }, paystackKey: string) {
  let adminClient: Awaited<ReturnType<typeof authenticatedClientFor>>["adminClient"];
  let user: Awaited<ReturnType<typeof authenticatedClientFor>>["user"];
  try { ({ adminClient, user } = await authenticatedClientFor(request)); }
  catch (error) { return fail(error instanceof Error ? error.message : "Sign in to verify your payment.", 401); }
  const reference = typeof body.reference === "string" ? body.reference.trim() : "";
  if (!/^VNH_\d+_[a-z0-9]{8}$/i.test(reference)) return fail("Invalid payment reference.");
  let response: Response;
  try {
    response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, { headers: { Authorization: `Bearer ${paystackKey}` } });
  } catch (error) {
    console.error("Paystack return verification failed", error);
    return fail("Could not reach Paystack. Please try again.", 502);
  }
  const verified = await response.json().catch(() => null) as { status?: boolean; message?: string; data?: PaystackTx } | null;
  if (!response.ok || verified?.status !== true || !verified.data || verified.data.reference !== reference) {
    const message = /not found|does not exist/i.test(verified?.message ?? "") ? "Reference not found in Paystack" : verified?.message || "Paystack could not verify this reference.";
    return fail(message, response.status === 404 ? 404 : 400);
  }
  if (verified.data.metadata?.purpose !== "wallet_deposit") return fail("This Paystack reference is not a wallet deposit.");
  try {
    const credit = await creditVerifiedTransaction(adminClient, verified.data, undefined, undefined, user.id);
    if (credit.status !== "credited" && credit.status !== "already_credited") return fail(`Payment not credited: ${credit.status.replaceAll("_", " ")}.`, 400);
    return json({ ok: true, credited_count: credit.credited ? 1 : 0, status: credit.status, reference });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Could not credit this payment.", 500);
  }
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
  const result = await response.json().catch(() => null) as { status?: boolean; message?: string; data?: PaystackTx[] } | null;
  if (!response.ok || result?.status !== true || !Array.isArray(result.data)) return fail(result?.message || "Paystack could not list successful transactions.", 502);
  let credited_count = 0;
  let already_credited_count = 0;
  const list: Array<{ reference: string; status: string }> = [];
  for (const item of result.data) {
    const reference = item.reference;
    if (item.status !== "success" || !reference || item.currency !== "NGN" || !Number.isSafeInteger(item.amount) || !item.amount) continue;
    try {
      const verifiedResponse = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, { headers: { Authorization: `Bearer ${paystackKey}` } });
      const verified = await verifiedResponse.json().catch(() => null) as { status?: boolean; data?: PaystackTx } | null;
      if (!verifiedResponse.ok || verified?.status !== true || verified.data?.reference !== reference) {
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
  if (!reference || reference.length > 150 || !email.includes("@") || !Number.isFinite(amount) || amount < 100 || amount > 1_000_000) {
    return fail("Enter a valid Paystack reference, account email, and amount between ₦100 and ₦1,000,000.");
  }
  let response: Response;
  try {
    response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, { headers: { Authorization: `Bearer ${paystackKey}` } });
  } catch (error) {
    console.error("Paystack manual verification failed", error);
    return fail("Could not reach Paystack. Please try again.", 502);
  }
  const verified = await response.json().catch(() => null) as { status?: boolean; message?: string; data?: PaystackTx } | null;
  if (!response.ok || verified?.status !== true || !verified.data || verified.data.reference !== reference) {
    const message = /not found|does not exist/i.test(verified?.message ?? "") ? "Reference not found in Paystack" : verified?.message || "Paystack could not verify this reference.";
    return fail(message, response.status === 404 ? 404 : 400);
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
    if (body.action === "verify") return await verifyPayment(request, body, secret);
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
