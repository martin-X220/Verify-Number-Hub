import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageTitle } from "@/components/AppShell";
import { errMsg, naira } from "@/lib/format";
import { COUNTRIES, COUNTRY_CODES, fullPhoneNumber } from "@/data/countries";
import { useServerFn } from "@tanstack/react-start";
import { approveWithdrawal, retryPayout } from "@/lib/withdrawals.functions";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({ meta: [{ title: "Admin — VerifyNumber Hub" }, { name: "description", content: "Admin console." }, { property: "og:title", content: "Admin — VerifyNumber Hub" }, { property: "og:description", content: "Admin console." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: AdminPage,
});

function AdminPage() {
  const { data: acct, isLoading } = useAccount();
  const qc = useQueryClient();
  const ok = !!acct?.isAdmin;
  const stats = useQuery({ queryKey: ["admin", "stats"], enabled: ok, queryFn: async () => (await supabase.rpc("admin_stats")).data as Record<string, number> | null });
  const nums = useQuery({ queryKey: ["admin", "nums"], enabled: ok, queryFn: async () => (await supabase.from("numbers_inventory").select("*").order("created_at", { ascending: false }).limit(200)).data });
  const wds = useQuery({ queryKey: ["admin", "wds"], enabled: ok, queryFn: async () => (await supabase.from("withdrawals").select("*").order("requested_at", { ascending: false }).limit(100)).data });
  const orders = useQuery({ queryKey: ["admin", "orders"], enabled: ok, queryFn: async () => (await supabase.from("orders").select("*").order("created_at", { ascending: false }).limit(100)).data });
  const [n, setN] = useState({ phone: "", cc: "NG", platform: "WhatsApp", price: "" });
  const [bulk, setBulk] = useState("");
  const ledger = useQuery({ queryKey: ["admin", "ledger"], enabled: ok, queryFn: async () => (await supabase.from("admin_ledger").select("*").order("created_at", { ascending: false }).limit(50)).data });
  const approveFn = useServerFn(approveWithdrawal);
  const retryFn = useServerFn(retryPayout);
  const [paying, setPaying] = useState<string | null>(null);
  const balances = useQuery({ queryKey: ["admin", "balances"], enabled: ok, queryFn: async () => Object.fromEntries(((await supabase.from("platform_balances").select("*")).data ?? []).map((r) => [r.key, Number(r.amount)])) });
  async function pay(id: string, retry: boolean) {
    setPaying(id);
    try {
      const r = retry ? await retryFn({ data: { id } }) : await approveFn({ data: { id } });
      if (r.payoutStatus === "failed") toast.error(`Approved — payout failed: ${r.message}`); else toast.success(r.payoutStatus === "paid" ? "Approved and paid" : "Approved — payout processing");
    } catch (e) { toast.error(errMsg(e)); }
    setPaying(null); qc.invalidateQueries({ queryKey: ["admin"] });
  }

  async function run(p: PromiseLike<{ error: unknown }>, msg: string) {
    const { error } = await p;
    if (error) toast.error(errMsg(error)); else { toast.success(msg); qc.invalidateQueries({ queryKey: ["admin"] }); }
  }
  async function add(e: FormEvent) {
    e.preventDefault();
    const selected = COUNTRIES.find(({ name }) => COUNTRY_CODES[name] === n.cc);
    if (!selected) return;
    await run(supabase.from("numbers_inventory").insert({ phone_number: fullPhoneNumber(selected.dial, n.phone), country_code: n.cc, platform: n.platform, price: Number(n.price) }), "Number added");
  }
  async function restock(e: FormEvent) {
    e.preventDefault();
    const selected = COUNTRIES.find(({ name }) => COUNTRY_CODES[name] === n.cc);
    const price = Number(n.price);
    if (!selected) return;
    if (!n.platform || !(price > 0)) { toast.error("Set platform and price above first."); return; }
    const phones = [...new Set(bulk.split(/[\s,;]+/).map((p) => p.replace(/\D/g, "")).filter(Boolean))];
    if (!phones.length) { toast.error("Paste at least one number."); return; }
    await run(supabase.from("numbers_inventory").insert(phones.map((p) => ({ phone_number: fullPhoneNumber(selected.dial, p), country_code: n.cc, platform: n.platform, price }))), `${phones.length} numbers restocked in ${selected.name}`);
    setBulk("");
  }

  if (isLoading) return null;
  if (!ok) return <p className="text-muted-foreground">You don't have access to this page.</p>;

  return (
    <div className="space-y-8">
      <PageTitle title="Admin" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[["Users", stats.data?.["total_users"]], ["Revenue", naira(stats.data?.["total_revenue"])], ["Admin Bal", naira(stats.data?.["admin_balance"])], ["Available", stats.data?.["available_numbers"]], ["Pending payouts", stats.data?.["pending_withdrawals"]]].map(([l, v]) => (
          <div key={String(l)} className="rounded-xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">{l}</p><p className="text-xl font-bold">{v ?? "–"}</p></div>
        ))}
      </div>

      <section>
        <h2 className="mb-3 font-semibold">Numbers inventory</h2>
        <form onSubmit={add} className="mb-3 grid gap-2 sm:grid-cols-5">
          <Input placeholder="Phone number" aria-label="Phone number" type="tel" pattern="[0-9]+" required value={n.phone} onChange={(e) => setN({ ...n, phone: e.target.value })} />
          <select aria-label="Phone country" className="h-10 min-w-0 rounded-lg border border-input bg-card px-3 text-sm" required value={n.cc} onChange={(e) => setN({ ...n, cc: e.target.value })}>
            {COUNTRIES.map(({ name, dial }) => <option key={name} value={COUNTRY_CODES[name]}>{name} ({dial})</option>)}
          </select>
          <Input placeholder="Platform" required value={n.platform} onChange={(e) => setN({ ...n, platform: e.target.value })} />
          <Input placeholder="Price" type="number" required value={n.price} onChange={(e) => setN({ ...n, price: e.target.value })} />
          <Button variant="hero">Add</Button>
        </form>
        <form onSubmit={restock} className="mb-3 space-y-2 rounded-xl border border-border bg-card p-4">
          <h3 className="text-sm font-semibold">Bulk restock</h3>
          <p className="text-xs text-muted-foreground">Uses the country, platform and price above. Paste real numbers (local part, without the dial code) — one per line or separated by commas.</p>
          <textarea aria-label="Numbers to restock" required rows={5} className="w-full rounded-lg border border-input bg-background p-3 font-mono text-sm" value={bulk} onChange={(e) => setBulk(e.target.value)} />
          <Button variant="hero">Restock {COUNTRIES.find(({ name }) => COUNTRY_CODES[name] === n.cc)?.name}</Button>
        </form>
        <div className="overflow-x-auto rounded-xl border border-border"><table className="w-full text-sm"><tbody>
          {nums.data?.map((x) => (
            <tr key={x.id} className="border-b border-border">
              <td className="p-2 font-mono">{x.phone_number}</td><td className="p-2">{x.platform}</td><td className="p-2">{naira(x.price)}</td>
              <td className="p-2"><select className="rounded bg-card p-1" value={x.status} onChange={(e) => run(supabase.from("numbers_inventory").update({ status: e.target.value }).eq("id", x.id), "Status updated")}>
                {["available", "locked", "sold", "expired"].map((s) => <option key={s}>{s}</option>)}</select></td>
            </tr>))}
        </tbody></table></div>
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Withdrawals</h2>
        <p className="mb-3 text-sm text-muted-foreground">Held for pending: {naira(balances.data?.["held"])} · Platform balance: {naira(balances.data?.["admin"])}</p>
        <div className="space-y-2">{wds.data?.map((w) => {
          const payout = w.status !== "approved" ? "" : w.payout_status === "paid" ? "Paid" : w.payout_status === "failed" ? "approved - payout failed" : "payout processing";
          return (
          <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3 text-sm">
            <span>{w.account_name} · {w.bank_name} {w.account_number} · {naira(w.amount)} · <b>{payout || w.status}</b>{w.payout_error && <span className="block text-xs text-destructive">{w.payout_error}</span>}</span>
            {w.status === "pending" && <span className="flex gap-2">
              <Button size="sm" variant="success" disabled={paying === w.id} onClick={() => pay(w.id, false)}>Approve</Button>
              <Button size="sm" variant="destructive" disabled={paying === w.id} onClick={() => run(supabase.rpc("admin_review_withdrawal", { _id: w.id, _approve: false }), "Rejected & refunded")}>Reject</Button>
            </span>}
            {w.status === "approved" && w.payout_status === "failed" && <Button size="sm" variant="outline" disabled={paying === w.id} onClick={() => pay(w.id, true)}>Retry payout</Button>}
          </div>);})}</div>
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Admin wallet history</h2>
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">{ledger.data?.map((l) => (
          <li key={l.id} className="flex justify-between gap-2 px-4 py-3 text-sm">
            <span><b>{l.type === "sale" ? "Number sale" : "Sale refunded"}</b> <span className="text-xs text-muted-foreground">{new Date(l.created_at).toLocaleString()}</span></span>
            <span className="text-right"><b className={Number(l.amount) >= 0 ? "text-success" : ""}>{Number(l.amount) >= 0 ? "+" : "−"}{naira(Math.abs(Number(l.amount)))}</b> <span className="block text-xs text-muted-foreground">Bal {naira(l.balance_after)}</span></span>
          </li>))}
          {!ledger.data?.length && <li className="p-6 text-center text-sm text-muted-foreground">No sales yet.</li>}
        </ul>
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Orders</h2>
        <div className="space-y-2">{orders.data?.map((o) => (
          <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3 text-sm">
            <span className="font-mono">{o.phone_number}</span><span>{o.platform} · {naira(o.amount_paid)} · <b>{o.status}</b> {o.otp_code && `· OTP ${o.otp_code}`}</span>
            {o.status === "active" && <span className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => { const c = prompt("OTP code"); if (c) void run(supabase.rpc("admin_set_otp", { _order_id: o.id, _otp: c }), "OTP sent"); }}>Set OTP</Button>
              <Button size="sm" variant="outline" onClick={() => run(supabase.rpc("admin_refund_order", { _order_id: o.id }), "Refunded")}>Refund</Button>
            </span>}
          </div>))}</div>
      </section>
    </div>
  );
}
