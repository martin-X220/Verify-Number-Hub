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
type PriceStockRow = { service_code: string; country_code: string; stock_count: number | null; updated_at: string };

function cachedSupplierStock(): SupplierItem[] {
  if (typeof window === "undefined") return [];
  try {
    const cached = JSON.parse(window.localStorage.getItem(supplierCacheKey) ?? "[]");
    return Array.isArray(cached) ? cached : [];
  } catch { return []; }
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
  const stockRows = useQuery({
    queryKey: ["fivesim-stock-counts"],
    enabled: test.ready && !test.enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("fivesim_prices").select("service_code,country_code,stock_count,updated_at").limit(10000);
      if (error) return [] as PriceStockRow[];
      return (data ?? []) as PriceStockRow[];
    },
    refetchInterval: 60000,
    retry: false,
  });

  useEffect(() => {
    if (supplier.data?.length) {
      try { window.localStorage.setItem(supplierCacheKey, JSON.stringify(supplier.data)); } catch { /* Storage may be unavailable. */ }
    }
  }, [supplier.data]);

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
    onError: (error) => { toast.error(errMsg(error)); qc.invalidateQueries({ queryKey: ["store"] }); },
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
  const stockByOffer = new Map<string, number>();
  for (const row of stockRows.data ?? []) {
    if (row.stock_count == null || !Number.isFinite(Number(row.stock_count))) continue;
    const key = `${row.service_code}-${row.country_code}`;
    stockByOffer.set(key, (stockByOffer.get(key) ?? 0) + Number(row.stock_count));
  }

  return (
    <div>
      <PageTitle title="Number store" sub="Live prices, instant codes." />
      <input type="search" className={`${selectCls} mb-2 w-full`} placeholder="Search country..." aria-label="Search country..." value={search} onChange={(event) => setSearch(event.target.value)} />
      <div className="mb-5 flex flex-wrap gap-2">
        <select className={`${selectCls} min-w-0 max-w-full`} value={platform} onChange={(event) => setPlatform(event.target.value)} aria-label="Platform">
          <option value="">All platforms</option>
          {PLATFORMS.map((value) => <option key={value}>{value}</option>)}
        </select>
        <select className={`${selectCls} min-w-0 max-w-full flex-1`} value={country} onChange={(event) => setCountry(event.target.value)} aria-label="Country">
          <option value="">All countries</option>
          {COUNTRY_LIST.map(({ name, dial }) => <option key={name} value={COUNTRY_CODES[name]}>{name} ({dial})</option>)}
        </select>
      </div>
      {!test.ready || (!test.enabled && list.isLoading) ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[...Array(6)].map((_, index) => <div key={index} className="h-40 animate-pulse rounded-2xl bg-muted" />)}</div>
      ) : !items?.length ? null : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const parts = item.id.split("-");
            const stockKey = parts[0] === "5SIM" ? `${parts[1]}-${parts[2]}` : "";
            const count = test.enabled ? undefined : stockByOffer.get(stockKey);
            const isOut = count === 0;
            const color = count === undefined ? "#9CA3AF" : count >= 200 ? "#22C55E" : count >= 100 ? "#F97316" : count > 0 ? "#EF4444" : "#EF4444";
            return (
              <div key={item.id} className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card p-5 transition hover:border-primary ${isOut ? "opacity-65" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="text-3xl">{flag(item.country_code)}</span>
                    <span className="inline-flex min-w-0 items-center gap-1 whitespace-nowrap text-xs font-semibold" style={{ color }}>
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                      {count === undefined ? "Checking stock..." : isOut ? "Out of Stock • Unavailable" : <><span>In Stock</span><b>{Number(count).toLocaleString()}</b><span>• Available</span></>}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-full bg-primary/15 px-2.5 py-1 text-xs font-semibold text-primary">{test.enabled && "TEST · "}{item.platform}</span>
                </div>
                <p className="mt-4 truncate font-mono text-lg">{item.masked_number}</p>
                <p className="text-xs text-muted-foreground">{COUNTRIES[item.country_code] ?? item.country_code}</p>
                <div className="mt-4 flex items-center justify-between">
                  <span className="text-xl font-bold text-success">{test.enabled ? dollars(Number(item.price)) : naira(item.price)}</span>
                  <Button variant="hero" size="sm" disabled={buy.isPending || isOut} onClick={() => buy.mutate(item.id)}>
                    {buy.isPending && buy.variables === item.id && <Loader2 className="animate-spin" />}{isOut ? "Out of Stock" : "Buy"}
                  </Button>
                </div>
                {isOut && <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">Try {(["US", "GB", "CA"] as const).map((code, index) => <span key={code}><button type="button" className="underline" onClick={() => setCountry(code)}>{["USA", "UK", "Canada"][index]}</button>{index < 2 ? " • " : ""}</span>)}</div>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
