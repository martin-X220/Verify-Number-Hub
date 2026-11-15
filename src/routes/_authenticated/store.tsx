import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/AppShell";
import { COUNTRIES, PLATFORMS, errMsg, flag, naira } from "@/lib/format";
import { COUNTRIES as COUNTRY_LIST, COUNTRY_CODES } from "@/data/countries";
import { useTestMode } from "@/components/TestModeProvider";
import { demoInventory, dollars } from "@/lib/demo-numbers";
import { useServerFn } from "@tanstack/react-start";
import { listSupplierStock, buySupplierNumber } from "@/lib/fivesim.functions";

export const Route = createFileRoute("/_authenticated/store")({
  head: () => ({ meta: [{ title: "Store — Verify Number Hub" }, { name: "description", content: "Browse available virtual numbers." }, { property: "og:title", content: "Store — Verify Number Hub" }, { property: "og:description", content: "Browse available virtual numbers." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: StorePage,
});

const selectCls = "h-10 rounded-lg border border-input bg-card px-3 text-sm";

function StorePage() {
  const test = useTestMode();
  const [platform, setPlatform] = useState("");
  const [country, setCountry] = useState("");
  const [search, setSearch] = useState("");
  const qc = useQueryClient();
  const navigate = useNavigate();
  const supplierList = useServerFn(listSupplierStock);
  const supplierBuy = useServerFn(buySupplierNumber);
  const supplier = useQuery({ queryKey: ["supplier-stock"], enabled: test.ready && !test.enabled, queryFn: () => supplierList(), refetchInterval: 60000 });

  const list = useQuery({
    queryKey: ["store", platform, country],
    enabled: test.ready && !test.enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_available_numbers", { ...(platform ? { _platform: platform } : {}), ...(country ? { _country: country } : {}) });
      if (error) throw error;
      return data;
    },
  });

  const buy = useMutation({
    mutationFn: async (id: string) => {
      if (test.enabled) { test.buy(id); return; }
      if (id.startsWith("5SIM-")) { await supplierBuy({ data: { id } }); return; }
      const { error } = await supabase.rpc("buy_number", { _number_id: id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Number purchased! Waiting for your OTP.");
      qc.invalidateQueries();
      navigate({ to: "/numbers" });
    },
    onError: (e) => { toast.error(errMsg(e)); qc.invalidateQueries({ queryKey: ["store"] }); },
  });

  const matches = (item: { platform: string; country_code: string }) => (!platform || item.platform === platform) && (!country || item.country_code === country);
  const q = search.trim().toLowerCase();
  const searchMatch = (item: { country_code: string }) => {
    if (!q) return true;
    const name = (COUNTRIES[item.country_code] ?? item.country_code).toLowerCase();
    const alias = item.country_code === "GB" ? " uk" : item.country_code === "US" ? " usa us" : "";
    return (name + " " + item.country_code.toLowerCase() + alias).includes(q);
  };
  const items = (test.enabled ? demoInventory().filter(matches) : [...(list.data ?? []), ...(supplier.data ?? []).filter(matches)]).filter(searchMatch);

  return (
    <div>
      <PageTitle title="Number store" sub="Powered by 5sim - Real Numbers. Live prices, instant codes." />
      <input type="search" className={`${selectCls} mb-2 w-full`} placeholder="Search country..." aria-label="Search country..." value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="mb-5 flex flex-wrap gap-2">
        <select className={`${selectCls} min-w-0 max-w-full`} value={platform} onChange={(e) => setPlatform(e.target.value)} aria-label="Platform">
          <option value="">All platforms</option>
          {PLATFORMS.map((p) => <option key={p}>{p}</option>)}
        </select>
        <select className={`${selectCls} min-w-0 max-w-full flex-1`} value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country">
          <option value="">All countries</option>
          {COUNTRY_LIST.map(({ name, dial }) => <option key={name} value={COUNTRY_CODES[name]}>{name} ({dial})</option>)}
        </select>
      </div>
      {!test.enabled && supplier.error && <p role="alert" className="mb-4 text-sm text-destructive">{errMsg(supplier.error)}</p>}
      {!test.ready || (!test.enabled && (list.isLoading || supplier.isLoading)) ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[...Array(6)].map((_, i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-muted" />)}</div>
      ) : !test.enabled && list.error && !items.length ? (
        <p className="text-destructive">{errMsg(list.error)}</p>
      ) : !items?.length ? (
        <p className="rounded-xl border border-dashed border-border p-10 text-center text-muted-foreground">No numbers available for this filter.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((n) => (
            <div key={n.id} className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card p-5 transition hover:border-primary">
              <div className="flex items-center justify-between">
                <span className="text-3xl">{flag(n.country_code)}</span>
                <span className="rounded-full bg-primary/15 px-2.5 py-1 text-xs font-semibold text-primary">{test.enabled && "TEST · "}{n.platform}</span>
              </div>
              <p className="mt-4 truncate font-mono text-lg">{n.masked_number}</p>
              <p className="text-xs text-muted-foreground">{COUNTRIES[n.country_code] ?? n.country_code}</p>
              <div className="mt-4 flex items-center justify-between">
                <span className="text-xl font-bold text-success">{test.enabled ? dollars(Number(n.price)) : naira(n.price)}</span>
                <Button variant="hero" size="sm" disabled={buy.isPending} onClick={() => buy.mutate(n.id)}>
                  {buy.isPending && buy.variables === n.id && <Loader2 className="animate-spin" />} Buy
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
