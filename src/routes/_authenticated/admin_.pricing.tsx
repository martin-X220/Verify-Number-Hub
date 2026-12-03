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
import { fivesimOverview, syncFivesimCatalog } from "@/lib/fivesim.functions";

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
  const syncFn = useServerFn(syncFivesimCatalog);
  const overview = useQuery({ queryKey: ["admin", "fivesim"], enabled: ok, queryFn: () => overviewFn(), refetchInterval: 60_000, retry: 1 });
  const config = useQuery({ queryKey: ["admin", "pricing-config"], enabled: ok, retry: false, queryFn: async () => { try { const { data, error } = await supabase.from("pricing_config").select("*").eq("id", 1).single(); if (error) throw error; return data; } catch (error) { console.warn("Pricing config unavailable", error); return null; } } });
  const tiers = useQuery({ queryKey: ["admin", "tiers"], enabled: ok, retry: false, queryFn: async () => { try { const { data, error } = await supabase.from("pricing_tiers").select("*").order("min_cost"); if (error) throw error; return (data ?? []) as Tier[]; } catch (error) { console.warn("Pricing tiers unavailable", error); return [] as Tier[]; } } });
  const [rate, setRate] = useState("");
  const [nt, setNt] = useState({ min: "", max: "", price: "" });
  const [syncBusy, setSyncBusy] = useState(false);

  if (isLoading) return null;
  if (!ok) return <p className="text-muted-foreground">Admins only.</p>;

  async function run(promise: PromiseLike<{ error: unknown }>, message: string) {
    try {
      const { error } = await promise;
      if (error) return void toast.error(errMsg(error));
      toast.success(message);
      void qc.invalidateQueries({ queryKey: ["admin"] });
    } catch (error) { toast.error(errMsg(error)); }
  }

  async function syncNow() {
    if (syncBusy) return;
    setSyncBusy(true);
    try {
      const result = await syncFn();
      toast.success(`5sim synced: ${result.services} services, ${result.countries} countries, ${result.prices} prices.`);
      await qc.invalidateQueries({ queryKey: ["admin", "fivesim"] });
    } catch (error) { toast.error(errMsg(error)); }
    finally { setSyncBusy(false); }
  }

  const overviewData = overview.data;
  const sync = overviewData?.catalogSync as { services?: number; countries?: number; prices?: number; lastSync?: string; error?: string } | undefined;
  return (
    <div className="space-y-6">
      <PageTitle title="5sim & pricing" sub="Powered by 5sim - Real Numbers" />
      <Link to="/admin" className="text-sm text-primary">← Back to Admin</Link>
      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-semibold">5sim full catalog sync</h2><p className="text-xs text-muted-foreground">Imports every service, country, operator, price and stock count returned by the 5sim catalog. England is kept as 5sim's canonical slug.</p></div>
          <Button type="button" variant="hero" disabled={syncBusy} onClick={() => void syncNow()}>{syncBusy && <span className="animate-spin">⟳</span>}{syncBusy ? "Syncing…" : "Sync all 5sim services & countries"}</Button>
        </div>
        {sync?.error && <p role="alert" className="mt-3 text-sm text-destructive">{sync.error}</p>}
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <p>Services <b>{sync?.services ?? "—"}</b></p><p>Countries <b>{sync?.countries ?? "—"}</b></p><p>Prices <b>{sync?.prices ?? "—"}</b></p><p>Last sync <b>{sync?.lastSync ? new Date(sync.lastSync).toLocaleString() : "Never"}</b></p>
        </div>
      </section>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">5sim balance</p><p className="text-2xl font-bold">{overview.isLoading ? "…" : overviewData?.balance == null ? "Unavailable" : overviewData.balance.toLocaleString()}</p></div>
        <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">Live orders</p><p className="text-2xl font-bold">{overviewData?.live.length ?? "…"}</p></div>
        <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">Profit on live orders</p><p className="text-2xl font-bold text-success">{overviewData ? naira(overviewData.profit) : "…"}</p></div>
      </div>
      {overview.error && <p role="alert" className="text-sm text-destructive">{errMsg(overview.error)}</p>}
      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="font-semibold">Pricing tiers</h2>
        <p className="mb-3 text-xs text-muted-foreground">Cost = 5sim price × exchange rate (₦). A tier with no fixed price uses cost × (1 + {config.data?.markup_percent ?? 150}%) + ₦{config.data?.markup_fixed ?? 500}, rounded up to ₦100.</p>
        <form className="mb-4 flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void run(supabase.from("pricing_config").update({ exchange_rate: Number(rate), updated_at: new Date().toISOString() }).eq("id", 1), "Exchange rate saved"); }}>
          <label className="text-sm">Exchange rate (₦ per 5sim unit)<Input type="number" step="0.01" min="0.01" required placeholder={String(config.data?.exchange_rate ?? 18)} value={rate} onChange={(event) => setRate(event.target.value)} /></label>
          <Button type="submit" size="sm">Save rate</Button>
        </form>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-muted-foreground"><th className="py-1">Cost from</th><th>Cost below</th><th>Sell price</th><th /></tr></thead><tbody>{tiers.data?.map((tier) => <tr key={tier.id} className="border-t border-border"><td className="py-2">{naira(tier.min_cost)}</td><td>{tier.max_cost == null ? "and above" : naira(tier.max_cost)}</td><td>{tier.sell_price == null ? "Formula" : naira(tier.sell_price)}</td><td className="text-right"><Button size="sm" variant="outline" onClick={() => void run(supabase.from("pricing_tiers").delete().eq("id", tier.id), "Tier removed")}>Delete</Button></td></tr>)}</tbody></table></div>
        <form className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" onSubmit={(event) => { event.preventDefault(); void run(supabase.from("pricing_tiers").insert({ min_cost: Number(nt.min), max_cost: nt.max ? Number(nt.max) : null, sell_price: nt.price ? Number(nt.price) : null }), "Tier added"); setNt({ min: "", max: "", price: "" }); }}>
          <Input type="number" min="0" required placeholder="Cost from ₦" value={nt.min} onChange={(event) => setNt({ ...nt, min: event.target.value })} />
          <Input type="number" min="0" placeholder="Cost below ₦ (blank = no limit)" value={nt.max} onChange={(event) => setNt({ ...nt, max: event.target.value })} />
          <Input type="number" min="0" placeholder="Sell ₦ (blank = formula)" value={nt.price} onChange={(event) => setNt({ ...nt, price: event.target.value })} />
          <Button type="submit">Add tier</Button>
        </form>
      </section>
      <section className="rounded-2xl border border-border bg-card p-4"><h2 className="mb-2 font-semibold">Live 5sim orders</h2>{!overviewData?.live.length ? <p className="text-sm text-muted-foreground">No live orders.</p> : <ul className="divide-y divide-border text-sm">{overviewData.live.map((order: any) => <li key={order.id} className="flex flex-wrap justify-between gap-2 py-2"><span>{flag(order.country_code)} {order.service} · #{order.provider_request_id ?? "pending"}</span><span>{naira(order.price_naira)} · {order.status}</span></li>)}</ul>}</section>
    </div>
  );
}
