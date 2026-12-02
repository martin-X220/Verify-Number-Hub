export type Vendor = { cost: number; count: number; rate?: number; sms_count?: number };
export type Catalog = Record<string, Record<string, Record<string, Vendor>>>;
export type CountryInfo = { iso?: Record<string, number>; prefix?: Record<string, number> };
export type SupplierOffer = { id: string; country: string; country_code: string; product: string; platform: string; operator: string; vendorCost: number; count: number; successRate: number | null; smsCount: number | null; masked_number: string };
export const SERVICE_LABELS: Record<string, string> = { whatsapp: 'WhatsApp', telegram: 'Telegram', google: 'Gmail', instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook' };
export function chooseVendor(vendors: Record<string, Vendor>) {
 const available = Object.entries(vendors).filter(([, v]) => Number.isFinite(v.cost) && v.cost > 0 && Number.isFinite(v.count) && v.count > 0);
 const quality = available.filter(([, v]) => (v.rate ?? 0) > 15 && (v.sms_count == null || v.sms_count > 1));
 return (quality.length ? quality : available).sort((a,b) => a[1].cost-b[1].cost || a[0].localeCompare(b[0]))[0];
}
export function normalizeCatalog(catalog: Catalog, countries: Record<string, CountryInfo>): SupplierOffer[] {
 const offers: SupplierOffer[] = [];
 for (const [country, products] of Object.entries(catalog)) {
  const info = countries[country];
  const country_code = Object.keys(info?.iso ?? {})[0]?.toUpperCase() ?? (country === 'england' ? 'GB' : null);
  if (!country_code) continue;
  for (const [product, vendors] of Object.entries(products)) {
   const best = chooseVendor(vendors); if (!best) continue;
   const [operator, value] = best;
   offers.push({ id: `5SIM-${product}-${country}-${operator}`, country, country_code, product, platform: SERVICE_LABELS[product] ?? product, operator, vendorCost: value.cost, count: value.count, successRate: value.rate ?? null, smsCount: value.sms_count ?? null, masked_number: `${Object.keys(info?.prefix ?? {})[0] ?? ''} · Assigned on purchase` });
  }
 }
 return offers;
}
