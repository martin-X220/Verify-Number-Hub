import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { BadgeCheck, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageTitle } from "@/components/AppShell";
import { errMsg, naira } from "@/lib/format";
import { listBanks, verifyBankAccount } from "@/lib/withdrawals.functions";

export const Route = createFileRoute("/_authenticated/withdraw")({
  head: () => ({ meta: [{ title: "Withdraw — VerifyNumber Hub" }, { name: "description", content: "Request a withdrawal to your bank." }, { property: "og:title", content: "Withdraw — VerifyNumber Hub" }, { property: "og:description", content: "Request a withdrawal to your bank." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: WithdrawPage,
});

function statusLabel(w: { status: string; payout_status: string | null; payout_error: string | null }) {
  if (w.status === "failed" || w.payout_status === "failed") return { text: `Failed: ${w.payout_error ?? "Payout failed"}${w.status === "failed" ? " (refunded)" : ""}`, cls: "text-destructive" };
  if (w.status === "rejected") return { text: "Rejected (refunded)", cls: "text-destructive" };
  if (w.status === "approved") return w.payout_status === "paid" ? { text: "Approved (paid)", cls: "text-success" } : { text: "Approved (payout processing)", cls: "text-primary" };
  return { text: "Pending", cls: "text-muted-foreground" };
}

function WithdrawPage() {
  const qc = useQueryClient();
  const banksFn = useServerFn(listBanks);
  const verifyFn = useServerFn(verifyBankAccount);
  const [b, setB] = useState({ code: "", acct: "", name: "" });
  const [amount, setAmount] = useState("");
  const [editing, setEditing] = useState(false);
  const banks = useQuery({ queryKey: ["banks"], queryFn: () => banksFn(), staleTime: Infinity });
  const saved = useQuery({ queryKey: ["bank-account"], queryFn: async () => (await supabase.from("bank_accounts").select("*").maybeSingle()).data });
  const list = useQuery({ queryKey: ["withdrawals"], queryFn: async () => (await supabase.from("withdrawals").select("*").order("requested_at", { ascending: false })).data });

  const verify = useMutation({
    mutationFn: () => verifyFn({ data: { bankCode: b.code, bankName: banks.data?.find((x) => x.code === b.code)?.name ?? "", accountNumber: b.acct, accountName: b.name } }),
    onSuccess: (r) => { toast.success(`Verified: ${r.accountName}`); setEditing(false); qc.invalidateQueries({ queryKey: ["bank-account"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const n = Number(amount);
  const tooMuch = n > 1_000_000;
  const req = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("request_verified_withdrawal", { _amount: n });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Withdrawal requested"); setAmount(""); qc.invalidateQueries(); },
    onError: (e) => toast.error(errMsg(e)),
  });

  const account = saved.data;
  const showBankForm = editing || (!saved.isLoading && !account);

  return (
    <div className="space-y-6">
      <PageTitle title="Withdraw" />
      <div className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <h2 className="mb-3 text-sm font-semibold">Bank account</h2>
        {showBankForm ? (
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); verify.mutate(); }} className="grid min-w-0 gap-3 sm:grid-cols-2">
            <select aria-label="Bank name" required className="h-10 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-sm" value={b.code} onChange={(e) => setB({ ...b, code: e.target.value })}>
              <option value="">{banks.isLoading ? "Loading banks…" : "Select bank"}</option>
              {banks.data?.map((x) => <option key={`${x.code}-${x.name}`} value={x.code}>{x.name}</option>)}
            </select>
            <Input placeholder="Account number (10 digits)" required pattern="[0-9]{10}" value={b.acct} onChange={(e) => setB({ ...b, acct: e.target.value })} />
            <Input placeholder="Account name (as on your bank)" required className="sm:col-span-2" value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} />
            <Button variant="hero" disabled={verify.isPending} className="w-full sm:col-span-2">{verify.isPending && <Loader2 className="animate-spin" />} Verify & save account</Button>
            {verify.isError && <p role="alert" className="text-sm text-destructive sm:col-span-2">{errMsg(verify.error)}</p>}
          </form>
        ) : account ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="flex min-w-0 flex-wrap items-center gap-2 break-all"><BadgeCheck className="h-4 w-4 shrink-0 text-success" /> <b>{account.account_name}</b> · {account.bank_name} · {account.account_number}</span>
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Change</Button>
          </div>
        ) : <div className="h-10 animate-pulse rounded bg-muted" />}
      </div>

      <form onSubmit={(e: FormEvent) => { e.preventDefault(); req.mutate(); }} className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <label className="text-sm text-muted-foreground">Amount (₦, min 100, max 1,000,000)</label>
        <Input type="number" min={100} max={1000000} required value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-2" />
        {tooMuch && <p className="mt-1 text-xs text-muted-foreground">Max withdrawal is ₦1,000,000</p>}
        {!account && !saved.isLoading && <p className="mt-1 text-xs text-muted-foreground">Verify your bank account above first.</p>}
        <Button variant="hero" className="mt-4 w-full sm:w-auto" disabled={req.isPending || !account || n < 100 || tooMuch}>{req.isPending ? "Submitting…" : "Request withdrawal"}</Button>
      </form>

      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {list.data?.map((w) => {
          const s = statusLabel(w);
          return (
            <li key={w.id} className="flex min-w-0 justify-between gap-2 px-3 py-3 text-sm sm:px-4">
              <span className="min-w-0 break-words">{w.bank_name} · {w.account_number}</span>
              <span className="min-w-0 max-w-[60%] break-words text-right">{naira(w.amount)} · <b className={s.cls}>{s.text}</b></span>
            </li>
          );
        })}
        {!list.data?.length && <li className="p-6 text-center text-sm text-muted-foreground">No withdrawals yet.</li>}
      </ul>
    </div>
  );
}
