import { createFileRoute, Link } from "@tanstack/react-router";
import { requireAdminPage } from "@/lib/admin-guard";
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
import { BankSelect } from "@/components/BankSelect";
import { adminWithdraw, approveWithdrawal, getPaystackSettlement, isStarterPayoutError, listBanks, retryPayout } from "@/lib/withdrawals.functions";
import { PLATFORMS } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({ meta: [{ title: "Admin — Verify Number Hub" }, { name: "description", content: "Admin console." }, { property: "og:title", content: "Admin — Verify Number Hub" }, { property: "og:description", content: "Admin console." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  beforeLoad: requireAdminPage,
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
  const [edit, setEdit] = useState<{ id: string; phone: string; platform: string; price: string; status: string } | null>(null);
  const ledger = useQuery({ queryKey: ["admin", "ledger"], enabled: ok, queryFn: async () => (await supabase.from("admin_ledger").select("*").order("created_at", { ascending: false }).limit(50)).data });
  const approveFn = useServerFn(approveWithdrawal);
  const retryFn = useServerFn(retryPayout);
  const settleFn = useServerFn(getPaystackSettlement);
  const banksFn = useServerFn(listBanks);
  const admWdFn = useServerFn(adminWithdraw);
  const settle = useQuery({ queryKey: ["admin", "settlement"], enabled: ok, queryFn: () => settleFn() });
  const breakdown = useQuery({ queryKey: ["admin", "breakdown"], enabled: ok, queryFn: async () => (await supabase.rpc("admin_balance_breakdown")).data as Record<string, number> | null });
  const [aw, setAw] = useState<{ open: boolean; amount: string; code: string; acct: string; busy: boolean }>({ open: false, amount: "", code: "", acct: "", busy: false });
  const banks = useQuery({ queryKey: ["banks"], enabled: ok && aw.open, queryFn: () => banksFn(), staleTime: Infinity });
  async function adminWd(e: FormEvent) {
    e.preventDefault();
    if (!aw.code) return void toast.error("Select a bank.");
    setAw({ ...aw, busy: true });
    try {
      const r = await admWdFn({ data: { amount: Number(aw.amount), bankCode: aw.code, accountNumber: aw.acct } });
      toast.success(`Payout to ${r.accountName}: ${r.status}`);
      setAw({ open: false, amount: "", code: "", acct: "", busy: false });
      qc.invalidateQueries({ queryKey: ["admin"] });
    } catch (err) { toast.error(errMsg(err)); setAw((x) => ({ ...x, busy: false })); }
  }
  const bd = breakdown.data;
  const bdTotal = bd ? Number(bd["sales"]) + Number(bd["deposits"]) - Number(bd["user_withdrawals"]) - Number(bd["admin_withdrawals"]) : null;
  const [paying, setPaying] = useState<string | null>(null);
  const balances = useQuery({ queryKey: ["admin", "balances"], enabled: ok, queryFn: async () => Object.fromEntries(((await supabase.from("platform_balances").select("*")).data ?? []).map((r) => [r.key, Number(r.amount)])) });
  async function pay(id: string, retry: boolean) {
    setPaying(id);
    try {
      const r = retry ? await retryFn({ data: { id } }) : await approveFn({ data: { id } });
      if (r.payoutStatus === "failed") toast.error(`Payout failed and user refunded: ${r.message}`); else toast.success(r.payoutStatus === "paid" ? "Approved and paid" : "Approved — payout processing");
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
      <div className="flex flex-wrap gap-2"><Link to="/admin/users"><Button variant="outline" size="sm">User management</Button></Link><Link to="/admin/pricing"><Button variant="outline" size="sm">5sim & pricing</Button></Link><Link to="/admin/support"><Button variant="outline" size="sm">Support inbox</Button></Link><Link to="/admin/deposits"><Button variant="outline" size="sm">Deposits</Button></Link></div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[["Users", stats.data?.["total_users"]], ["Revenue", naira(stats.data?.["total_revenue"])], ["Admin Bal", naira(stats.data?.["admin_balance"])], ["Available", stats.data?.["available_numbers"]], ["Pending payouts", stats.data?.["pending_withdrawals"]]].map(([l, v]) => (
          l === "Users"
            ? <Link key="users" to="/admin/users" className="rounded-xl border border-border bg-card p-4 hover:border-primary"><p className="text-xs text-muted-foreground">Users · manage</p><p className="text-xl font-bold">{v ?? "–"}</p></Link>
            : <div key={String(l)} className="min-w-0 rounded-xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">{l}</p><p className="break-words text-lg font-bold">{v ?? "–"}</p></div>
        ))}
      </div>

      <section className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <h2 className="mb-2 font-semibold">Admin Bal breakdown</h2>
        <ul className="space-y-1 text-sm">
          <li className="flex justify-between gap-2"><span>Revenue from number sales</span><b className="whitespace-nowrap">+{naira(bd?.["sales"])}</b></li>
          <li className="flex justify-between gap-2"><span>Total deposits from users</span><b className="whitespace-nowrap">+{naira(bd?.["deposits"])}</b></li>
          <li className="flex justify-between gap-2"><span>Total user withdrawals</span><b className="whitespace-nowrap">−{naira(bd?.["user_withdrawals"])}</b></li>
          <li className="flex justify-between gap-2"><span>Admin withdrawals</span><b className="whitespace-nowrap">−{naira(bd?.["admin_withdrawals"])}</b></li>
          <li className="flex justify-between gap-2 border-t border-border pt-1"><span>Total</span><b>{naira(bdTotal)}</b></li>
        </ul>
        <p className="mt-2 text-xs text-muted-foreground">Admin Bal (ledger): {naira(stats.data?.["admin_balance"])}</p>
        <p className="mt-2 text-xs text-warning">This is internal ledger. Real money is in Paystack Dashboard. Settle to your bank from Paystack.</p>
      </section>

      <section className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <h2 className="mb-2 font-semibold">Paystack Settlement</h2>
        {settle.isLoading ? <div className="h-16 animate-pulse rounded bg-muted" /> : settle.data?.error ? <p className="text-sm text-destructive">{settle.data.error}</p> : (
          <div className="grid gap-3 text-sm sm:grid-cols-3">
            <div><p className="text-xs text-muted-foreground">Paystack Balance</p><b className="text-lg">{settle.data?.balance == null ? "–" : naira(settle.data.balance)}</b></div>
            <div><p className="text-xs text-muted-foreground">Last Settlement Date</p><b>{settle.data?.lastSettlement ? new Date(settle.data.lastSettlement).toLocaleDateString() : "No settlements yet"}</b></div>
            <div><p className="text-xs text-muted-foreground">Next Settlement Date (estimated)</p><b>{settle.data?.nextSettlement ? new Date(settle.data.nextSettlement).toLocaleDateString() : "–"}</b></div>
          </div>
        )}
        {!aw.open ? <Button className="mt-4" variant="hero" size="sm" onClick={() => setAw({ ...aw, open: true })}>Record Admin Withdrawal</Button> : (
          <form onSubmit={adminWd} className="mt-4 grid min-w-0 gap-2 sm:grid-cols-4">
            <Input aria-label="Amount" type="number" min={100} required placeholder="Amount (₦)" value={aw.amount} onChange={(e) => setAw({ ...aw, amount: e.target.value })} />
            <BankSelect banks={banks.data} loading={banks.isLoading} value={aw.code} onChange={(code) => setAw({ ...aw, code })} />
            <Input aria-label="Account number" required pattern="[0-9]{10}" placeholder="Account number" value={aw.acct} onChange={(e) => setAw({ ...aw, acct: e.target.value })} />
            <span className="flex gap-2"><Button variant="hero" size="sm" disabled={aw.busy}>Send payout</Button><Button type="button" size="sm" variant="outline" onClick={() => setAw({ ...aw, open: false })}>Cancel</Button></span>
          </form>
        )}
      </section>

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
        <div className="space-y-2">
          {nums.data?.map((x) => edit?.id === x.id ? (
            <form key={x.id} className="grid gap-2 rounded-xl border border-primary bg-card p-3 sm:grid-cols-5" onSubmit={async (e) => { e.preventDefault(); await run(supabase.from("numbers_inventory").update({ phone_number: edit.phone.trim(), platform: edit.platform, price: Number(edit.price), status: edit.status }).eq("id", x.id), "Number updated"); setEdit(null); }}>
              <Input aria-label="Phone" required value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} />
              <select aria-label="Platform" className="h-10 rounded-lg border border-input bg-card px-3 text-sm" value={edit.platform} onChange={(e) => setEdit({ ...edit, platform: e.target.value })}>{[...new Set([edit.platform, ...PLATFORMS])].map((p) => <option key={p}>{p}</option>)}</select>
              <Input aria-label="Price" type="number" min={1} required value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value })} />
              <select aria-label="Status" className="h-10 rounded-lg border border-input bg-card px-3 text-sm" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>{["available", "sold"].map((s) => <option key={s}>{s}</option>)}</select>
              <span className="flex gap-2"><Button size="sm" variant="hero">Save</Button><Button size="sm" type="button" variant="outline" onClick={() => setEdit(null)}>Cancel</Button></span>
            </form>
          ) : (
            <div key={x.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3 text-sm">
              <span className="min-w-0"><b className="block break-all font-mono">{x.phone_number}</b><span className="text-xs text-muted-foreground">{x.platform} · {naira(x.price)} · {x.status}</span></span>
              <span className="flex shrink-0 gap-2">
                <Button size="sm" variant="outline" onClick={() => setEdit({ id: x.id, phone: x.phone_number, platform: x.platform, price: String(x.price), status: x.status === "sold" ? "sold" : "available" })}>Edit</Button>
                <Button size="sm" variant="destructive" onClick={() => { if (confirm(`Delete ${x.phone_number} permanently?`)) void run(supabase.from("numbers_inventory").delete().eq("id", x.id), "Number deleted"); }}>Delete</Button>
              </span>
            </div>))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Withdrawals</h2>
        <p className="mb-3 text-sm text-muted-foreground">Held for pending: {naira(balances.data?.["held"])} · Platform balance: {naira(balances.data?.["admin"])}</p>
        <div className="space-y-2">{wds.data?.map((w) => {
          const payout = w.status === "failed" ? "Failed (refunded)" : w.status !== "approved" ? "" : w.payout_status === "paid" ? "Paid" : w.payout_status === "failed" ? "approved - payout failed" : "payout processing";
          const starter = isStarterPayoutError(w.payout_error);
          return (
            <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3 text-sm">
              <span>{w.account_name} · {w.bank_name} {w.account_number} · {naira(w.amount)} · <b>{payout || w.status}</b>{w.payout_error && <span className="block text-xs text-destructive">{w.payout_error}</span>}{starter && <span className="block text-xs font-semibold text-warning">Upgrade Paystack from Starter to Business to enable payouts.</span>}</span>
              {w.status === "pending" && <span className="flex gap-2">
                <Button size="sm" variant="success" disabled={paying === w.id} onClick={() => pay(w.id, false)}>Approve</Button>
                <Button size="sm" variant="destructive" disabled={paying === w.id} onClick={() => run(supabase.rpc("admin_review_withdrawal", { _id: w.id, _approve: false }), "Rejected & refunded")}>Reject</Button>
              </span>}
              {w.status === "approved" && w.payout_status === "failed" && !starter && <Button size="sm" variant="outline" disabled={paying === w.id} onClick={() => pay(w.id, true)}>Retry payout</Button>}
            </div>);})}</div>
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Admin wallet history</h2>
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">{ledger.data?.map((l) => (
          <li key={l.id} className="flex justify-between gap-2 px-4 py-3 text-sm">
            <span><b>{({ sale: "Number sale", sale_refund: "Sale refunded", admin_withdrawal: "Admin withdrawal", admin_withdrawal_reversal: "Withdrawal reversed" } as Record<string, string>)[l.type] ?? l.type}</b> <span className="text-xs text-muted-foreground">{new Date(l.created_at).toLocaleString()}</span></span>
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
