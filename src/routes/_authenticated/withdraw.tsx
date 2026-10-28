import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageTitle } from "@/components/AppShell";
import { errMsg, naira } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/withdraw")({
  head: () => ({ meta: [{ title: "Withdraw — VerifyNumber Hub" }, { name: "description", content: "Request a withdrawal to your bank." }, { property: "og:title", content: "Withdraw — VerifyNumber Hub" }, { property: "og:description", content: "Request a withdrawal to your bank." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: WithdrawPage,
});

function WithdrawPage() {
  const qc = useQueryClient();
  const [f, setF] = useState({ bank: "", acct: "", name: "", amount: "" });
  const list = useQuery({ queryKey: ["withdrawals"], queryFn: async () => (await supabase.from("withdrawals").select("*").order("requested_at", { ascending: false })).data });
  const m = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("request_withdrawal", { _amount: Number(f.amount), _bank: f.bank, _acct: f.acct, _name: f.name });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Withdrawal requested"); setF({ bank: "", acct: "", name: "", amount: "" }); qc.invalidateQueries(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); m.mutate(); };

  return (
    <div className="space-y-6">
      <PageTitle title="Withdraw" />
      <form onSubmit={submit} className="grid gap-3 rounded-2xl border border-border bg-card p-5 sm:grid-cols-2">
        <Input placeholder="Bank name" required value={f.bank} onChange={(e) => setF({ ...f, bank: e.target.value })} />
        <Input placeholder="Account number (10 digits)" required pattern="[0-9]{10}" value={f.acct} onChange={(e) => setF({ ...f, acct: e.target.value })} />
        <Input placeholder="Account name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <Input placeholder="Amount" type="number" min={1} required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
        <Button variant="hero" disabled={m.isPending} className="sm:col-span-2">{m.isPending ? "Submitting…" : "Request withdrawal"}</Button>
      </form>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {list.data?.map((w) => (
          <li key={w.id} className="flex justify-between px-4 py-3 text-sm">
            <span>{w.bank_name} · {w.account_number}</span>
            <span>{naira(w.amount)} · <b className="capitalize">{w.status}</b></span>
          </li>
        ))}
        {!list.data?.length && <li className="p-6 text-center text-sm text-muted-foreground">No withdrawals yet.</li>}
      </ul>
    </div>
  );
}
