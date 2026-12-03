import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authorization = request.headers.get("Authorization");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const paystackKey = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!authorization?.startsWith("Bearer ") || !supabaseUrl || !anonKey || !serviceRoleKey || !paystackKey) {
    return json({ error: "Unauthorized or server configuration missing" }, 401);
  }

  const token = authorization.slice("Bearer ".length);
  const authClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Unauthorized" }, 401);

  const adminClient = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const [{ data: role, error: roleError }, { data: profile, error: profileError }] = await Promise.all([
    adminClient.from("user_roles").select("id").eq("user_id", authData.user.id).eq("role", "admin").eq("is_active", true).maybeSingle(),
    adminClient.from("profiles").select("suspended").eq("id", authData.user.id).maybeSingle(),
  ]);
  if (roleError || profileError) return json({ error: "Could not verify admin access" }, 500);
  if (!role || profile?.suspended !== false) return json({ error: "Forbidden" }, 403);

  let paystackResponse: Response;
  try {
    paystackResponse = await fetch("https://api.paystack.co/transaction?status=success&perPage=100", {
      headers: { Authorization: `Bearer ${paystackKey}` },
    });
  } catch (error) {
    console.error("Paystack transaction listing failed", error);
    return json({ error: "Could not reach Paystack" }, 502);
  }
  const payload = await paystackResponse.json().catch(() => null) as {
    status?: boolean;
    message?: string;
    data?: Array<{
      status?: string;
      reference?: string;
      amount?: number;
      currency?: string;
      metadata?: { user_id?: string; purpose?: string };
      customer?: { email?: string };
    }>;
  } | null;
  if (!paystackResponse.ok || payload?.status !== true || !Array.isArray(payload.data)) {
    console.error("Paystack transaction listing returned an invalid response", payload?.message);
    return json({ error: "Could not retrieve Paystack transactions" }, 502);
  }

  let credited_count = 0;
  let already_credited_count = 0;
  const list: Array<{ reference: string; status: string }> = [];

  for (const transaction of payload.data) {
    const reference = transaction.reference;
    if (transaction.status !== "success" || !reference || !reference.startsWith("PSK_") ||
      transaction.currency !== "NGN" || !Number.isSafeInteger(transaction.amount) || !transaction.amount || transaction.amount <= 0) continue;

    const { data: existing, error: lookupError } = await adminClient.from("wallet_transactions").select("reference").eq("reference", reference).maybeSingle();
    if (lookupError) {
      console.error("Could not check wallet transaction", { reference, lookupError });
      list.push({ reference, status: "error" });
      continue;
    }
    if (existing) {
      already_credited_count++;
      list.push({ reference, status: "already_credited" });
      continue;
    }

    let userId = transaction.metadata?.user_id;
    if (!userId && transaction.customer?.email) {
      const { data: matchingProfiles, error: profileLookupError } = await adminClient
        .from("profiles").select("id").ilike("email", transaction.customer.email).limit(2);
      if (profileLookupError) {
        console.error("Could not find deposit owner by email", { reference, profileLookupError });
        list.push({ reference, status: "error" });
        continue;
      }
      if (matchingProfiles?.length === 1) userId = matchingProfiles[0].id;
    }
    if (!userId) {
      console.error("Could not determine Paystack deposit owner", { reference });
      list.push({ reference, status: "unmatched_user" });
      continue;
    }

    const { error: creditError } = await adminClient.rpc("credit_deposit", {
      _user_id: userId,
      _amount: transaction.amount / 100,
      _reference: reference,
    });
    if (creditError) {
      const { data: credited } = await adminClient.from("wallet_transactions").select("reference").eq("reference", reference).maybeSingle();
      if (credited) {
        already_credited_count++;
        list.push({ reference, status: "already_credited" });
      } else {
        console.error("Could not credit Paystack deposit", { reference, creditError });
        list.push({ reference, status: "error" });
      }
      continue;
    }

    credited_count++;
    list.push({ reference, status: "credited" });
  }

  return json({ credited_count, already_credited_count, list });
});
