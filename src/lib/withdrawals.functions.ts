import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

function paystackKey() {
  const key = process.env["STRIPE_TEST_API_KEY"];
  if (!key) throw new Error("Paystack is not configured yet");
  return key;
}
async function paystack(path: string, init?: { method?: string; body?: unknown }) {
  const res = await fetch(`https://api.paystack.co${path}`, {
    method: init?.method ?? "GET",
    headers: { Authorization: `Bearer ${paystackKey()}`, "Content-Type": "application/json" },
    ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
  });
  const json = (await res.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: Record<string, unknown> & unknown };
  return { ok: res.ok && json.status === true, message: json.message ?? "Paystack request failed", data: json.data };
}

/** True when every word the user typed appears in the bank's verified account name. */
export function namesMatch(entered: string, verified: string) {
  const words = (s: string) => s.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
  const typed = words(entered);
  const official = new Set(words(verified));
  return typed.length >= 2 && typed.every((w) => official.has(w));
}

export const listBanks = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async () => {
  const r = await paystack("/bank?country=nigeria&perPage=100");
  if (!r.ok || !Array.isArray(r.data)) throw new Error("Could not load banks. Please try again.");
  return (r.data as { name: string; code: string }[]).map((b) => ({ name: b.name, code: b.code }));
});

export const verifyBankAccount = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { bankCode: string; bankName: string; accountNumber: string; accountName: string }) =>
    z.object({ bankCode: z.string().min(1).max(20), bankName: z.string().min(1).max(100), accountNumber: z.string().regex(/^\d{10}$/), accountName: z.string().min(2).max(100) }).parse(d))
  .handler(async ({ data, context }) => {
    const r = await paystack(`/bank/resolve?account_number=${data.accountNumber}&bank_code=${encodeURIComponent(data.bankCode)}`);
    const resolved = (r.data as { account_name?: string } | undefined)?.account_name;
    if (!r.ok || !resolved) throw new Error(r.message || "We couldn't verify this account. Check the bank and account number.");
    if (!namesMatch(data.accountName, resolved)) throw new Error(`Name does not match the bank record (${resolved}).`);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("bank_accounts").upsert({ user_id: context.userId, bank_name: data.bankName, bank_code: data.bankCode, account_number: data.accountNumber, account_name: resolved, verified_at: new Date().toISOString() });
    if (error) throw new Error("Could not save bank details.");
    return { accountName: resolved };
  });

async function payout(withdrawalId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: w } = await supabaseAdmin.from("withdrawals").select("*").eq("id", withdrawalId).maybeSingle();
  if (!w || w.status !== "approved" || !w.bank_code) throw new Error("Withdrawal is not ready for payout.");
  // Paystack definitively rejected the payout: mark failed and refund the user in one DB transaction.
  const fail = async (msg: string) => {
    await supabaseAdmin.rpc("fail_withdrawal_payout", { _id: w.id, _error: msg });
    return { payoutStatus: "failed", message: msg };
  };
  const rec = await paystack("/transferrecipient", { method: "POST", body: { type: "nuban", name: w.account_name, account_number: w.account_number, bank_code: w.bank_code, currency: "NGN" } });
  const recipient = (rec.data as { recipient_code?: string } | undefined)?.recipient_code;
  if (!rec.ok || !recipient) return fail(rec.message);
  const reference = `WDRPAY_${w.id.replace(/-/g, "")}_${Date.now()}`;
  await supabaseAdmin.from("withdrawals").update({ payout_status: "processing", transfer_reference: reference, payout_error: null }).eq("id", w.id);
  const tr = await paystack("/transfer", { method: "POST", body: { source: "balance", amount: Math.round(Number(w.amount) * 100), recipient, reference, reason: "Verify Number Hub withdrawal" } });
  const status = (tr.data as { status?: string } | undefined)?.status;
  if (!tr.ok) return fail(tr.message);
  if (status === "failed" || status === "reversed") return fail(tr.message);
  const payoutStatus = status === "success" ? "paid" : "processing";
  await supabaseAdmin.from("withdrawals").update({ payout_status: payoutStatus, payout_error: null }).eq("id", w.id);
  return { payoutStatus, message: tr.message };
}

const IdInput = z.object({ id: z.string().uuid() });

export const approveWithdrawal = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("admin_review_withdrawal", { _id: data.id, _approve: true });
    if (error) throw new Error(error.message);
    return payout(data.id);
  });

export const retryPayout = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("FORBIDDEN");
    const { data: w } = await context.supabase.from("withdrawals").select("status, payout_status").eq("id", data.id).maybeSingle();
    if (!w || w.status !== "approved" || w.payout_status !== "failed") throw new Error("Only failed payouts can be retried.");
    return payout(data.id);
  });

export const STARTER_PAYOUT_ERROR = "cannot initiate third party payouts as a starter business";
export function isStarterPayoutError(msg: string | null | undefined) {
  return !!msg && msg.toLowerCase().includes(STARTER_PAYOUT_ERROR);
}

const UserInput = z.object({ id: z.string().uuid() });
async function requireAdmin(context: { supabase: { rpc: (...a: never[]) => unknown }; userId: string }) {
  const { data } = await (context.supabase as unknown as { rpc: (n: string, a: object) => Promise<{ data: unknown }> }).rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!data) throw new Error("FORBIDDEN");
}
async function wipeUser(id: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  for (const t of ["support_chats", "wallet_transactions", "orders", "withdrawals", "bank_accounts", "deposit_intents", "supplier_purchases"] as const)
    await supabaseAdmin.from(t).delete().eq("user_id", id);
  const { error } = await supabaseAdmin.auth.admin.deleteUser(id);
  if (error) throw new Error("Could not delete account.");
}

export const adminDeleteUser = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => UserInput.parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    if (data.id === context.userId) throw new Error("You can't delete your own admin account here.");
    await wipeUser(data.id);
    return { ok: true };
  });

export const adminSetSuspended = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; suspended: boolean }) => z.object({ id: z.string().uuid(), suspended: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    if (data.id === context.userId) throw new Error("You can't suspend yourself.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.id, { ban_duration: data.suspended ? "876000h" : "none" });
    if (error) throw new Error("Could not update account access.");
    await supabaseAdmin.from("profiles").update({ suspended: data.suspended }).eq("id", data.id);
    return { ok: true };
  });

export const deleteMyAccount = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => { await wipeUser(context.userId); return { ok: true }; });

export const getPaystackSettlement = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await requireAdmin(context);
  const [bal, set] = await Promise.all([paystack("/balance"), paystack("/settlement?perPage=1")]);
  const ngn = Array.isArray(bal.data) ? (bal.data as { currency: string; balance: number }[]).find((b) => b.currency === "NGN") : undefined;
  const last = Array.isArray(set.data) ? (set.data as { settlement_date?: string; settled_date?: string; createdAt?: string }[])[0] : undefined;
  // Paystack has no "next settlement" endpoint; estimate the next business day (standard T+1 schedule).
  const next = new Date(); next.setUTCDate(next.getUTCDate() + 1);
  while ([0, 6].includes(next.getUTCDay())) next.setUTCDate(next.getUTCDate() + 1);
  return {
    balance: ngn ? ngn.balance / 100 : null,
    lastSettlement: last?.settled_date ?? last?.settlement_date ?? last?.createdAt ?? null,
    nextSettlement: next.toISOString(),
    error: bal.ok ? null : bal.message,
  };
});

export const adminWithdraw = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { amount: number; bankCode: string; accountNumber: string }) =>
    z.object({ amount: z.number().min(100).max(10_000_000), bankCode: z.string().min(1).max(20), accountNumber: z.string().regex(/^\d{10}$/) }).parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const res = await paystack(`/bank/resolve?account_number=${data.accountNumber}&bank_code=${encodeURIComponent(data.bankCode)}`);
    const name = (res.data as { account_name?: string } | undefined)?.account_name;
    if (!res.ok || !name) throw new Error(res.message || "Could not verify that bank account.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const reference = `ADMWDR_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const { error } = await (supabaseAdmin.rpc as unknown as (n: string, a: object) => Promise<{ error: { message: string } | null }>)("admin_ledger_withdrawal", { _amount: data.amount, _reference: reference, _reverse: false });
    if (error) throw new Error(error.message.includes("INSUFFICIENT") ? "Admin Bal is too low for this amount." : "Could not record withdrawal.");
    const reverse = async (msg: string) => { await (supabaseAdmin.rpc as unknown as (n: string, a: object) => Promise<{ error: { message: string } | null }>)("admin_ledger_withdrawal", { _amount: data.amount, _reference: reference, _reverse: true }); throw new Error(msg); };
    const rec = await paystack("/transferrecipient", { method: "POST", body: { type: "nuban", name, account_number: data.accountNumber, bank_code: data.bankCode, currency: "NGN" } });
    const recipient = (rec.data as { recipient_code?: string } | undefined)?.recipient_code;
    if (!rec.ok || !recipient) return reverse(rec.message);
    const tr = await paystack("/transfer", { method: "POST", body: { source: "balance", amount: Math.round(data.amount * 100), recipient, reference, reason: "Verify Number Hub admin withdrawal" } });
    const st = (tr.data as { status?: string } | undefined)?.status;
    if (!tr.ok || st === "failed" || st === "reversed") return reverse(tr.message);
    return { accountName: name, status: st ?? "processing" };
  });
