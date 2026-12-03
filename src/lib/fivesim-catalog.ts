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
