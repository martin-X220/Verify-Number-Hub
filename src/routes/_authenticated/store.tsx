import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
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
  head: () => ({ meta: [{ title: "Store — Verify Number Hub" }, { name: "description", content: "Browse available virtual numbers." }, { property: "og:title", content: "Store — Verify Number Hub" }, { property: "og:description", content: "Browse available virtual numbers." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: StorePage,
});

const selectCls = "h-10 rounded-lg border border-input bg-card px-3 text-sm";
const supplierCacheKey = "verify-number-hub:supplier-stock";

type SupplierItem = { id: string; country_code: string; platform: string; masked_number: string; price: number; count?: number };

function cachedSupplierStock(): SupplierItem[] {
  if (typeof window === "undefined") return [];
  try {
    const cached = JSON.parse(window.localStorage.getItem(supplierCacheKey) ?? "[]");
    return Array.isArray(cached) ? cached : [];
  } catch { return []; }
}

function liveCounts(data: unknown): Map<string, number> {
  const counts = new Map<string, number>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!value || typeof value !== "object") return;
    const item = value as Record<string, unknown>;
    const id = item["id"];
    const count = item["count"];
    if (typeof id === "string" && count !== null && count !== undefined && count !== "" && Number.isFinite(Number(count))) counts.set(id, Number(count));
    for (const child of Object.values(item)) if (child && typeof child === "object") visit(child);
  };
  visit(data);
  return counts;
}

function StorePage() {
  const test = useTestMode();
  const [platform, setPlatform] = useState("");
  const [country, setCountry] = useState("");
  const [search, setSearch] = useState("");
  const qc = useQueryClient();
  const navigate = useNavigate();
  const supplierList = useServerFn(listSupplierStock);
  const supplierBuy = useServerFn(buySupplierNumber);
  const supplier = useQuery({
    queryKey: ["supplier-stock"],
    enabled: test.ready && !test.enabled,
    queryFn: () => supplierList(),
    initialData: cachedSupplierStock,
    refetchInterval: 60000,
  });
  const [stockCounts, setStockCounts] = useState<Map<string, number>>(() => new Map());

  useEffect(() => {
    if (supplier.data?.length) {
      try { window.localStorage.setItem(supplierCacheKey, JSON.stringify(supplier.data)); } catch { /* Storage may be unavailable. */ }
    }
  }, [supplier.data]);

  useEffect(() => {
    if (!test.ready || test.enabled) return;
    let active = true;
    const refreshCounts = async () => {
      try {
        const response = await fetch("/api/5sim-prices");
        if (!response.ok) throw new Error("Could not load stock counts");
        const counts = liveCounts(await response.json());
        if (active) setStockCounts(counts);
      } catch { if (active) setStockCounts(new Map()); }
    };
    void refreshCounts();
    const interval = window.setInterval(refreshCounts, 60000);
    return () => { active = false; window.clearInterval(interval); };
  }, [test.ready, test.enabled]);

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
      <PageTitle title="Number store" sub="Live prices, instant codes." />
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
      {!test.ready || (!test.enabled && list.isLoading) ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[...Array(6)].map((_, i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-muted" />)}</div>
      ) : !items?.length ? null : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((n) => {
            const count = stockCounts.get(n.id);
            const inStockColor = count !== undefined && count < 2000 ? "#FF5A5A" : "#2EEA8A";
            return (
              <div key={n.id} className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card p-5 transition hover:border-primary">
                <div className="flex items-center justify-between">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="text-3xl">{flag(n.country_code)}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold" style={{ color: inStockColor }}>
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: inStockColor }} />
                      {count === undefined ? "In Stock • Available" : `In Stock • ${count} available`}
                    </span>
                  </div>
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
            );
          })}
        </div>
      )}
    </div>
  );
}
