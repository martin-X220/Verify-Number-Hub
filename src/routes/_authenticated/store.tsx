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
import { fallbackCatalogue, type FallbackCatalogueItem } from "@/lib/fallbackCatalogue";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";

export const Route = createFileRoute("/_authenticated/store")({
  head: () => ({ meta: [{ title: "Store — Verify Number Hub" }, { name: "description", content: "Browse available virtual numbers." }, { property: "og:title", content: "Store — Verify Number Hub" }, { property: "og:description", content: "Browse available virtual numbers." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: StorePage,
});

const selectCls = "h-10 rounded-lg border border-input bg-card px-3 text-sm";
type StoreItem = { id: string; country_code: string; platform: string; masked_number: string; price: number; fallback?: boolean };
type StockRow = { service_code: string; country_code: string; stock_count: number | null };
const fallbackItems: StoreItem[] = fallbackCatalogue as FallbackCatalogueItem[];
const FALLBACK_BUY_MESSAGE = "Live inventory is temporarily unavailable. Your wallet was not charged. Please try again shortly.";

function StorePage() {
  return <PageErrorBoundary fallbackTitle="Number Store is temporarily unavailable"><StoreContent /></PageErrorBoundary>;
}

function StoreContent() {
  const test = useTestMode();
  const [platform, setPlatform] = useState("");
  const [country, setCountry] = useState("");
  const [search, setSearch] = useState("");
  const qc = useQueryClient();
  const navigate = useNavigate();

  // These optional data sources never prevent the catalogue from rendering.
  const inventory = useQuery({
    queryKey: ["store", "inventory", platform, country],
    enabled: test.ready && !test.enabled,
    initialData: fallbackItems,
    retry: false,
    queryFn: async (): Promise<StoreItem[]> => {
      try {
        const { data, error } = await supabase.rpc("list_available_numbers", { ...(platform ? { _platform: platform } : {}), ...(country ? { _country: country } : {}) });
        if (error) throw error;
        return Array.isArray(data) && data.length ? data as StoreItem[] : fallbackItems;
      } catch (error) {
        console.warn("Store inventory unavailable; using local catalogue", error);
        return fallbackItems;
      }
    },
  });

  const stock = useQuery({
    queryKey: ["store", "optional-stock-counts"],
    enabled: test.ready && !test.enabled,
    initialData: [] as StockRow[],
    retry: false,
    refetchInterval: 60_000,
    queryFn: async (): Promise<StockRow[]> => {
      try {
        const client = supabase as unknown as { from: (table: string) => any };
        const { data, error } = await client.from("fivesim_prices").select("service_code,country_code,stock_count").limit(10000);
        if (error) throw error;
        return (data ?? []) as StockRow[];
      } catch (error) {
        console.warn("Optional stock table unavailable", error);
        return [];
      }
    },
  });

  const buy = useMutation({
    mutationFn: async (item: StoreItem) => {
      if (test.enabled) {
        if (item.id.startsWith("TEST-")) { test.buy(item.id); return; }
        throw new Error(FALLBACK_BUY_MESSAGE);
      }
      if (item.fallback || item.id.startsWith("fallback-")) throw new Error(FALLBACK_BUY_MESSAGE);
      try {
        const { error } = await supabase.rpc("buy_number", { _number_id: item.id });
        if (error) throw error;
      } catch (error) {
        console.warn("Inventory purchase could not be completed", error);
        throw new Error(errMsg(error) || "Could not complete the purchase. Your wallet was not charged.");
      }
    },
    onSuccess: () => {
      toast.success("Number purchased! Waiting for your OTP.");
      void qc.invalidateQueries();
      void navigate({ to: "/numbers" });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not complete the purchase. Your wallet was not charged."),
  });

  const matches = (item: { platform: string; country_code: string }) => (!platform || item.platform === platform) && (!country || item.country_code === country);
  const searchQuery = search.trim().toLowerCase();
  const searchMatch = (item: { country_code: string; platform: string }) => {
    if (!searchQuery) return true;
    const name = fallbackCatalogue.find((entry) => entry.country_code === item.country_code)?.country_name ?? COUNTRIES[item.country_code] ?? item.country_code;
    const alias = item.country_code === "GB" ? " uk england" : item.country_code === "US" ? " usa us" : "";
    return `${name} ${item.country_code} ${item.platform} ${alias}`.toLowerCase().includes(searchQuery);
  };
  const sourceItems: StoreItem[] = test.enabled
    ? demoInventory() as StoreItem[]
    : (inventory.data?.length ? inventory.data : fallbackItems);
  const items = sourceItems.filter(matches).filter(searchMatch);

  const stockCounts = new Map<string, number>();
  for (const row of stock.data ?? []) {
    if (row.stock_count == null || !Number.isFinite(Number(row.stock_count))) continue;
    const service = String(row.service_code).toLowerCase();
    const countryCode = String(row.country_code).toUpperCase();
    const key = `${service}|${countryCode}`;
    stockCounts.set(key, (stockCounts.get(key) ?? 0) + Number(row.stock_count));
  }

  return (
    <div>
      <PageTitle title="Number store" sub="Live prices, instant codes." />
      <input type="search" className={`${selectCls} mb-2 w-full`} placeholder="Search country..." aria-label="Search country..." value={search} onChange={(event) => setSearch(event.target.value)} />
      <div className="mb-5 flex flex-wrap gap-2">
        <select className={`${selectCls} min-w-0 max-w-full`} value={platform} onChange={(event) => setPlatform(event.target.value)} aria-label="Platform">
          <option value="">All platforms</option>{PLATFORMS.map((value) => <option key={value}>{value}</option>)}
        </select>
        <select className={`${selectCls} min-w-0 max-w-full flex-1`} value={country} onChange={(event) => setCountry(event.target.value)} aria-label="Country">
          <option value="">All countries</option>{COUNTRY_LIST.map(({ name, dial }) => <option key={name} value={COUNTRY_CODES[name]}>{name} ({dial})</option>)}
        </select>
      </div>
      {!test.ready ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{fallbackItems.filter(matches).filter(searchMatch).map((item) => <div key={item.id} className="h-40 animate-pulse rounded-2xl bg-muted" />)}</div>
      ) : !items.length ? <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No numbers match this search.</p> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const code = item.country_code.toUpperCase();
            const platformCode: Record<string, string> = { "WhatsApp": "whatsapp", "Telegram": "telegram", "Gmail": "google", "TikTok": "tiktok", "Instagram": "instagram" };
            const service = platformCode[item.platform] ?? item.platform.toLowerCase();
            const rawCount = stockCounts.get(`${service}|${code}`) ?? (code === "GB" ? stockCounts.get(`${service}|ENGLAND`) : undefined);
            const count = item.fallback ? rawCount : undefined;
            const isOut = item.fallback && count === 0;
            const color = count === undefined ? "#22C55E" : count >= 200 ? "#22C55E" : count >= 100 ? "#F97316" : count > 0 ? "#EF4444" : "#EF4444";
            const countryName = fallbackCatalogue.find((entry) => entry.country_code === item.country_code)?.country_name ?? COUNTRIES[item.country_code] ?? item.country_code;
            return (
              <div key={item.id} className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card p-5 transition hover:border-primary ${isOut ? "opacity-65" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2"><span className="text-3xl">{flag(item.country_code)}</span>
                    <span className="inline-flex min-w-0 items-center gap-1 whitespace-nowrap text-xs font-semibold" style={{ color }}>
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                      {isOut ? "Out of Stock • Unavailable" : count === undefined ? "• Available" : <><span>In Stock</span><b>{Number(count).toLocaleString()}</b><span>• Available</span></>}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-full bg-primary/15 px-2.5 py-1 text-xs font-semibold text-primary">{test.enabled && "TEST · "}{item.platform}</span>
                </div>
                <p className="mt-4 truncate font-mono text-lg">{item.masked_number}</p>
                <p className="text-xs text-muted-foreground">{countryName}</p>
                <div className="mt-4 flex items-center justify-between">
                  <span className="text-xl font-bold text-success">{test.enabled ? dollars(Number(item.price)) : naira(item.price)}</span>
                  <Button variant="hero" size="sm" disabled={buy.isPending || isOut} onClick={() => buy.mutate(item)}>
                    {buy.isPending && buy.variables?.id === item.id && <Loader2 className="animate-spin" />}{isOut ? "Out of Stock" : "Buy"}
                  </Button>
                </div>
                {isOut && <p className="mt-2 text-xs text-muted-foreground">Try USA • UK • Canada</p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
