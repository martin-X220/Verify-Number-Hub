export type Vendor = { cost: number; count: number; rate?: number; sms_count?: number };
export type Catalog = Record<string, Record<string, Record<string, Vendor>>>;
export type CountryInfo = { iso?: Record<string, number>; prefix?: Record<string, number> };
export type SupplierOffer = { id: string; country: string; country_code: string; product: string; platform: string; operator: string; vendorCost: number; count: number; successRate: number | null; smsCount: number | null; masked_number: string };
export const SERVICE_LABELS: Record<string, string> = { whatsapp: "WhatsApp", telegram: "Telegram", google: "Gmail", instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook" };

// fastest = max stock; cost breaks ties between equally stocked operators.
export function chooseVendor(vendors: Record<string, Vendor>) {
  return Object.entries(vendors)
    .filter(([, vendor]) => Number.isFinite(vendor.cost) && vendor.cost > 0 && Number.isFinite(vendor.count) && vendor.count > 0)
    .sort((a, b) => b[1].count - a[1].count || a[1].cost - b[1].cost || a[0].localeCompare(b[0]))[0];
}

export function normalizeCatalog(catalog: Catalog, countries: Record<string, CountryInfo>): SupplierOffer[] {
  const offers: SupplierOffer[] = [];
  for (const [country, products] of Object.entries(catalog)) {
    const info = countries[country];
    const country_code = Object.keys(info?.iso ?? {})[0]?.toUpperCase() ?? (country === "england" ? "GB" : country === "usa" ? "US" : null);
    if (!country_code) continue;
    for (const [product, vendors] of Object.entries(products)) {
      const best = chooseVendor(vendors);
      if (!best) continue;
      const [operator, value] = best;
      offers.push({ id: `5SIM-${product}-${country}-${operator}`, country, country_code, product, platform: SERVICE_LABELS[product] ?? product, operator, vendorCost: value.cost, count: value.count, successRate: value.rate ?? null, smsCount: value.sms_count ?? null, masked_number: `${Object.keys(info?.prefix ?? {})[0] ?? ""} · Assigned on purchase` });
    }
  }
  return offers;
}

const EXTRA_LABELS: Record<string, string> = { google: "Gmail (Google)", twitter: "Twitter / X", openai: "OpenAI", vkontakte: "VKontakte", wechat: "WeChat", linkedin: "LinkedIn", paypal: "PayPal", youtube: "YouTube", aliexpress: "AliExpress", ebay: "eBay", tiktok: "TikTok", whatsapp: "WhatsApp" };

/** Display name for a 5sim service code; unknown codes are shown capitalised. */
export function serviceLabel(code: string): string {
  const known = EXTRA_LABELS[code] ?? SERVICE_LABELS[code];
  if (known) return known;
  const text = code.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export type CatalogOffer = { operator: string; cost: number; count: number; rate: number | null };

/**
 * One sellable offer per country and service: the cheapest in-stock operator with a success rate above 15%,
 * else the cheapest in-stock operator, else the cheapest operator shown as out of stock.
 */
export function pickOffer(vendors: Record<string, Vendor>): CatalogOffer | null {
  const all = Object.entries(vendors).filter(([, vendor]) => Number.isFinite(vendor.cost) && vendor.cost > 0);
  const stocked = all.filter(([, vendor]) => Number.isFinite(vendor.count) && vendor.count > 0);
  const reliable = stocked.filter(([, vendor]) => (vendor.rate ?? 0) > 15);
  const pool = reliable.length ? reliable : stocked.length ? stocked : all;
  const best = pool.sort((a, b) => a[1].cost - b[1].cost || b[1].count - a[1].count || a[0].localeCompare(b[0]))[0];
  if (!best) return null;
  const [operator, vendor] = best;
  return { operator, cost: vendor.cost, count: Math.max(0, Math.floor(Number(vendor.count) || 0)), rate: typeof vendor.rate === "number" && Number.isFinite(vendor.rate) ? vendor.rate : null };
}
