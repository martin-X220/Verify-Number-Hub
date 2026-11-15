import { createFileRoute, Link } from "@tanstack/react-router";
import { requireAdminPage } from "@/lib/admin-guard";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageTitle } from "@/components/AppShell";
import { errMsg, flag, naira } from "@/lib/format";
import { fivesimOverview } from "@/lib/fivesim.functions";

export const Route = createFileRoute("/_authenticated/admin_/pricing")({
  head: () => ({ meta: [{ title: "5sim & Pricing — Verify Number Hub Admin" }, { name: "description", content: "5sim balance, live orders and pricing tiers." }, { name: "robots", content: "noindex, nofollow" }, { property: "og:title", content: "5sim & Pricing — Verify Number Hub Admin" }, { property: "og:description", content: "5sim balance, live orders and pricing tiers." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  beforeLoad: requireAdminPage,
  component: PricingPage,
});

type Tier = { id: string; min_cost: number; max_cost: number | null; sell_price: number | null };

function PricingPage() {
  const { data: acct, isLoading } = useAccount();
  const ok = !!acct?.isAdmin;
  const qc = useQueryClient();
  const overviewFn = useServerFn(fivesimOverview);
  const overview = useQuery({ queryKey: ["admin", "fivesim"], enabled: ok, queryFn: () => overviewFn(), refetchInterval: 15000 });
  const config = useQuery({ queryKey: ["admin", "pricing-config"], enabled: ok, queryFn: async () => (await supabase.from("pricing_config").select("*").eq("id", 1).single()).data });
  const tiers = useQuery({ queryKey: ["admin", "tiers"], enabled: ok, queryFn: async () => ((await supabase.from("pricing_tiers").select("*").order("min_cost")).data ?? []) as Tier[] });
  const [rate, setRate] = useState("");
  const [nt, setNt] = useState({ min: "", max: "", price: "" });

  if (isLoading) return null;
  if (!ok) return <p className="text-muted-foreground">Admins only.</p>;

  async function run(p: PromiseLike<{ error: unknown }>, msg: string) {
    const { error } = await p;
    if (error) return void toast.error(errMsg(error));
    toast.success(msg); qc.invalidateQueries({ queryKey: ["admin"] });
  }
  const o = overview.data;
  return (
    <div className="space-y-6">
      <PageTitle title="5sim & pricing" sub="Powered by 5sim - Real Numbers" />
      <Link to="/admin" className="text-sm text-primary">← Back to Admin</Link>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">5sim balance</p><p className="text-2xl font-bold">{overview.isLoading ? "…" : o?.balance == null ? "Unavailable" : o.balance.toLocaleString()}</p></div>
        <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">Live orders</p><p className="text-2xl font-bold">{o?.live.length ?? "…"}</p></div>
        <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">Profit on live orders</p><p className="text-2xl font-bold text-success">{o ? naira(o.profit) : "…"}</p></div>
      </div>
      {overview.error && <p className="text-sm text-destructive">{errMsg(overview.error)}</p>}

      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="font-semibold">Pricing tiers</h2>
        <p className="mb-3 text-xs text-muted-foreground">Cost = 5sim price × exchange rate (₦). A tier with no fixed price uses cost × (1 + {config.data?.markup_percent ?? 150}%) + ₦{config.data?.markup_fixed ?? 500}, rounded up to ₦100.</p>
        <form className="mb-4 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void run(supabase.from("pricing_config").update({ exchange_rate: Number(rate), updated_at: new Date().toISOString() }).eq("id", 1), "Exchange rate saved"); }}>
          <label className="text-sm">Exchange rate (₦ per 5sim unit)<Input type="number" step="0.01" min="0.01" required placeholder={String(config.data?.exchange_rate ?? 18)} value={rate} onChange={(e) => setRate(e.target.value)} /></label>
          <Button type="submit" size="sm">Save rate</Button>
        </form>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-muted-foreground"><th className="py-1">Cost from</th><th>Cost below</th><th>Sell price</th><th /></tr></thead>
            <tbody>{tiers.data?.map((t) => (
              <tr key={t.id} className="border-t border-border"><td className="py-2">{naira(t.min_cost)}</td><td>{t.max_cost == null ? "and above" : naira(t.max_cost)}</td><td>{t.sell_price == null ? "Formula" : naira(t.sell_price)}</td>
                <td className="text-right"><Button size="sm" variant="outline" onClick={() => void run(supabase.from("pricing_tiers").delete().eq("id", t.id), "Tier removed")}>Delete</Button></td></tr>
            ))}</tbody>
          </table>
        </div>
        <form className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); void run(supabase.from("pricing_tiers").insert({ min_cost: Number(nt.min), max_cost: nt.max ? Number(nt.max) : null, sell_price: nt.price ? Number(nt.price) : null }), "Tier added").then(() => setNt({ min: "", max: "", price: "" })); }}>
          <Input type="number" min="0" required placeholder="Cost from ₦" value={nt.min} onChange={(e) => setNt({ ...nt, min: e.target.value })} />
          <Input type="number" min="0" placeholder="Cost below ₦ (blank = no limit)" value={nt.max} onChange={(e) => setNt({ ...nt, max: e.target.value })} />
          <Input type="number" min="0" placeholder="Sell ₦ (blank = formula)" value={nt.price} onChange={(e) => setNt({ ...nt, price: e.target.value })} />
          <Button type="submit">Add tier</Button>
        </form>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="mb-2 font-semibold">Live 5sim orders</h2>
        {!o?.live.length ? <p className="text-sm text-muted-foreground">No live orders.</p> : (
          <ul className="divide-y divide-border text-sm">{o.live.map((l) => (
            <li key={l.id} className="flex flex-wrap justify-between gap-2 py-2"><span>{flag(l.country_code)} {l.service} · #{l.provider_request_id ?? "pending"}</span><span>{naira(l.price_naira)} <span className="text-muted-foreground">(cost {l.supplier_cost == null ? "—" : naira(l.supplier_cost)})</span></span></li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}
