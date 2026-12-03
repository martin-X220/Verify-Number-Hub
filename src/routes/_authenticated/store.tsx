import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/AppShell";
import { COUNTRIES, PLATFORMS, errMsg, flag, naira } from "@/lib/format";
import { COUNTRIES as COUNTRY_LIST, COUNTRY_CODES } from "@/data/countries";
import { useTestMode } from "@/components/TestModeProvider";
import { demoInventory, dollars } from "@/lib/demo-numbers";
import { fallbackCatalogue, type FallbackCatalogueItem, FALLBACK_DIAL_BY_ISO } from "@/lib/fallbackCatalogue";
import { countrySearchTerms, normalizeCountry } from "@/lib/countryAliases";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { listSupplierStock, buySupplierNumber } from "@/lib/fivesim.functions";

export const Route = createFileRoute("/_authenticated/store")({
  head: () => ({ meta: [{ title: "Store — Verify Number Hub" }, { name: "description", content: "Browse available virtual numbers." }, { property: "og:title", content: "Store — Verify Number Hub" }, { property: "og:description", content: "Browse available virtual numbers." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: StorePage,
});

const selectCls = "h-10 rounded-lg border border-input bg-card px-3 text-sm";
type StoreItem = { id: string; country_code: string; platform: string; masked_number: string; price: number; count?: number; fallback?: boolean };
type StockRow = { service_code: string; country_code: string; stock_count: number | null };
type BuyFailure = { id: string; message: string; attempt: number } | null;
const fallbackItems: StoreItem[] = fallbackCatalogue as FallbackCatalogueItem[];
const noLivePurchaseMessage = "Live supplier inventory is temporarily unavailable. Your wallet was not charged. Please try again shortly.";

function StorePage() { return <PageErrorBoundary fallbackTitle="Number Store is temporarily unavailable"><StoreContent /></PageErrorBoundary>; }

function StoreContent() {
  const test = useTestMode();
  const [platform, setPlatform] = useState("");
  const [country, setCountry] = useState("");
  const [search, setSearch] = useState("");
  const [buyFailure, setBuyFailure] = useState<BuyFailure>(null);
  const failureTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const getSupplierStock = useServerFn(listSupplierStock);
  const buySupplier = useServerFn(buySupplierNumber);

  function clearFailure() {
    if (failureTimer.current) clearTimeout(failureTimer.current);
    failureTimer.current = null;
    setBuyFailure(null);
  }
  useEffect(() => () => { if (failureTimer.current) clearTimeout(failureTimer.current); }, []);

  const inventory = useQuery({
    queryKey: ["store", "inventory", platform, country], enabled: test.ready && !test.enabled,
    initialData: fallbackItems, retry: false,
    queryFn: async (): Promise<StoreItem[]> => {
      try {
        const { data, error } = await supabase.rpc("list_available_numbers", { ...(platform ? { _platform: platform } : {}), ...(country ? { _country: country } : {}) });
        if (error) throw error;
        return Array.isArray(data) && data.length ? data as StoreItem[] : fallbackItems;
      } catch (error) { console.warn("Store inventory unavailable; using local catalogue", error); return fallbackItems; }
    },
  });
  const supplier = useQuery({
    queryKey: ["store", "supplier-stock"], enabled: test.ready && !test.enabled,
    initialData: [] as StoreItem[], retry: false, refetchInterval: 60_000,
    queryFn: async (): Promise<StoreItem[]> => {
      try { return await getSupplierStock() as StoreItem[]; }
      catch (error) { console.warn("Live supplier listing unavailable", error); return []; }
    },
  });
  const stock = useQuery({
    queryKey: ["store", "optional-stock-counts"], enabled: test.ready && !test.enabled,
    initialData: [] as StockRow[], retry: false, refetchInterval: 60_000,
    queryFn: async (): Promise<StockRow[]> => {
      try {
        const client = supabase as unknown as { from: (table: string) => any };
        const { data, error } = await client.from("fivesim_prices").select("service_code,country_code,stock_count").limit(10000);
        if (error) throw error;
        return (data ?? []) as StockRow[];
      } catch (error) { console.warn("Optional stock table unavailable", error); return []; }
    },
  });

  const counts = new Map<string, number>();
  for (const row of stock.data ?? []) {
    if (row.stock_count == null || !Number.isFinite(Number(row.stock_count))) continue;
    const key = `${normalizeCountry(row.country_code)}|${String(row.service_code).toLowerCase()}`;
    counts.set(key, (counts.get(key) ?? 0) + Number(row.stock_count));
  }
  // Live supplier counts come from the same API inventory used by the supplier Buy handler.
  for (const item of supplier.data ?? []) {
    if (!item.id.startsWith("5SIM-")) continue;
    const [, service = "", countrySlug = ""] = item.id.split("-");
    const key = `${normalizeCountry(countrySlug || item.country_code)}|${service.toLowerCase()}`;
    const apiCount = Number(item.count);
    if (Number.isFinite(apiCount)) counts.set(key, apiCount);
  }

  const matches = (item: { platform: string; country_code: string }) => (!platform || item.platform === platform) && (!country || item.country_code === country);
  const normalizedQuery = search.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  const searchMatch = (item: { country_code: string; platform: string }) => {
    if (!normalizedQuery) return true;
    const code = item.country_code.toUpperCase();
    const canonical = normalizeCountry(code);
    const countryName = fallbackCatalogue.find((entry) => entry.country_code === code)?.country_name ?? COUNTRY_LIST.find(({ name }) => COUNTRY_CODES[name] === code)?.name ?? COUNTRIES[code] ?? code;
    const terms = [countryName, code, canonical, item.platform, FALLBACK_DIAL_BY_ISO[code] ?? "", ...countrySearchTerms(countryName), ...countrySearchTerms(code)]
      .map((term) => term.toLowerCase().replace(/[^a-z0-9]/g, ""));
    return terms.some((term) => term.includes(normalizedQuery) || normalizedQuery.includes(term));
  };

  const supplierItems = supplier.data ?? [];
  const realInventory = (inventory.data ?? []).filter((item) => !item.fallback && !item.id.startsWith("fallback-"));
  const unique = new Map<string, StoreItem>();
  for (const item of [...realInventory, ...supplierItems, ...fallbackItems]) {
    const key = `${item.country_code}|${item.platform}`;
    const existing = unique.get(key);
    if (!existing || item.id.startsWith("5SIM-") || (!existing.id.startsWith("5SIM-") && !item.fallback)) unique.set(key, item);
  }
  const sourceItems: StoreItem[] = test.enabled ? demoInventory() as StoreItem[] : [...unique.values()];
  const items = sourceItems.filter(matches).filter(searchMatch);

  const buy = useMutation({
    mutationFn: async (item: StoreItem) => {
      clearFailure();
      if (test.enabled) {
        if (item.id.startsWith("TEST-")) { test.buy(item.id); return; }
        throw new Error("Fallback catalogue entries are display-only in test mode.");
      }
      if (item.id.startsWith("5SIM-")) {
        try { await buySupplier({ data: { id: item.id } }); return; }
        catch (error) { console.warn("Supplier purchase failed", error); throw new Error(errMsg(error) || "Supplier purchase failed. Your wallet was refunded if funds were reserved."); }
      }
      if (item.fallback || item.id.startsWith("fallback-")) {
        const supplierItem = supplierItems.find((live) => live.country_code === item.country_code && live.platform === item.platform);
        if (supplierItem) { await buySupplier({ data: { id: supplierItem.id } }); return; }
        throw new Error(noLivePurchaseMessage);
      }
      try {
        const { error } = await supabase.rpc("buy_number", { _number_id: item.id });
        if (error) throw error;
      } catch (error) { console.warn("Inventory purchase failed", error); throw new Error(errMsg(error) || "Could not complete the purchase. Your wallet was not charged."); }
    },
    onSuccess: () => { clearFailure(); toast.success("Number purchased! Waiting for your OTP."); void qc.invalidateQueries(); void navigate({ to: "/numbers" }); },
    onError: (error, item) => {
      const attempt = Date.now();
      setBuyFailure({ id: item.id, message: error instanceof Error ? error.message : "Could not complete purchase. Please try again.", attempt });
      if (failureTimer.current) clearTimeout(failureTimer.current);
      failureTimer.current = setTimeout(() => setBuyFailure((current) => current?.attempt === attempt ? null : current), 5000);
    },
  });

  return (
    <div>
      <PageTitle title="Number store" sub="Live prices, instant codes." />
      <input type="search" className={`${selectCls} mb-2 w-full`} placeholder="Search country or service..." aria-label="Search country or service" value={search} onChange={(event) => { clearFailure(); setSearch(event.target.value); }} />
      <div className="mb-5 flex flex-wrap gap-2">
        <select className={`${selectCls} min-w-0 max-w-full"`} value={platform} onChange={(event) => { clearFailure(); setPlatform(event.target.value); }} aria-label="Platform"><option value="">All platforms</option>{PLATFORMS.map((value) => <option key={value}>{value}</option>)}</select>
        <select className={`${selectCls} min-w-0 max-w-full flex-1`} value={country} onChange={(event) => { clearFailure(); setCountry(event.target.value); }} aria-label="Country"><option value="">All countries</option>{COUNTRY_LIST.map(({ name, dial }) => <option key={name} value={COUNTRY_CODES[name]}>{name} ({dial})</option>)}</select>
      </div>
      {!test.ready ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{fallbackItems.filter(matches).filter(searchMatch).map((item) => <div key={item.id} className="h-40 animate-pulse rounded-2xl bg-muted" />)}</div>
        : !items.length ? <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground"><p>No results for "{search.trim()}" — try UK, USA, Canada</p><Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => { clearFailure(); setSearch(""); }}>Clear search</Button></div>
        : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map((item) => {
          const serviceCode = item.id.startsWith("5SIM-") ? item.id.split("-")[1] : ({ WhatsApp: "whatsapp", Telegram: "telegram", Gmail: "google", TikTok: "tiktok" } as Record<string, string>)[item.platform] ?? item.platform.toLowerCase();
          const liveSlug = item.id.startsWith("5SIM-") ? item.id.split("-")[2] : normalizeCountry(item.country_code);
          const key = `${normalizeCountry(liveSlug)}|${serviceCode.toLowerCase()}`;
          const count = counts.get(key);
          const out = count === 0;
          const color = count === undefined || count >= 200 ? "#22C55E" : count >= 100 ? "#F97316" : count > 0 ? "#EF4444" : "#EF4444";
          const displayName = fallbackCatalogue.find((entry) => entry.country_code === item.country_code)?.country_name ?? COUNTRIES[item.country_code] ?? item.country_code;
          return <div key={item.id} className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card p-5 transition hover:border-primary ${out ? "opacity-65" : ""}`}>
            <div className="flex items-center justify-between gap-2"><div className="flex min-w-0 items-center gap-2"><span className="text-3xl">{flag(item.country_code)}</span><span className="inline-flex min-w-0 items-center gap-1 whitespace-nowrap text-xs font-semibold" style={{ color }}><span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />{out ? <><span>• Out of Stock 0 • Unavailable</span></> : <><span>• In Stock</span><b>{(count ?? 200).toLocaleString()}</b><span>• Available</span></>}</span></div><span className="shrink-0 rounded-full bg-primary/15 px-2.5 py-1 text-xs font-semibold text-primary">{test.enabled && "TEST · "}{item.platform}</span></div>
            <p className="mt-4 truncate font-mono text-lg">{item.masked_number}</p><p className="text-xs text-muted-foreground">{displayName}</p>
            <div className="mt-4 flex items-center justify-between"><span className="text-xl font-bold text-success">{test.enabled ? dollars(Number(item.price)) : naira(item.price)}</span><Button variant="hero" size="sm" disabled={buy.isPending || out} onClick={() => buy.mutate(item)}>{buy.isPending && buy.variables?.id === item.id && <Loader2 className="animate-spin" />}{out ? "Out of Stock" : "Buy"}</Button></div>
            {buyFailure?.id === item.id && <p role="alert" className="mt-2 text-sm text-destructive">{buyFailure.message}</p>}
            {out && <p className="mt-2 text-xs text-muted-foreground">Try USA • UK • Canada</p>}
          </div>;
        })}</div>}
    </div>
  );
}
