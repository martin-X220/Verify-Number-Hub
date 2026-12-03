import { COUNTRY_CODES } from "@/data/countries";
import { countryAliasVariants, normalizeCountry } from "@/lib/countryAliases";

export type FallbackCatalogueItem = {
  id: string;
  country_code: string;
  country_name: string;
  platform: string;
  masked_number: string;
  price: number;
  fallback: true;
};

const COUNTRIES = [
  ["United Kingdom", "GB"], ["France", "FR"], ["United States", "US"], ["Canada", "CA"],
  ["Nigeria", "NG"], ["Germany", "DE"], ["Netherlands", "NL"], ["Spain", "ES"],
  ["Italy", "IT"], ["Poland", "PL"], ["India", "IN"], ["Brazil", "BR"],
  ["Kenya", "KE"], ["Ghana", "GH"], ["South Africa", "ZA"],
] as const;

const SERVICES = [
  ["WhatsApp", 1500], ["Telegram", 1200], ["Gmail", 2500], ["TikTok", 1100],
] as const;

const dialByIso = Object.fromEntries(Object.entries(COUNTRY_CODES).map(([name, iso]) => [iso, name]));
const dials: Record<string, string> = { GB: "+44", FR: "+33", US: "+1", CA: "+1", NG: "+234", DE: "+49", NL: "+31", ES: "+34", IT: "+39", PL: "+48", IN: "+91", BR: "+55", KE: "+254", GH: "+233", ZA: "+27" };

export const fallbackCatalogue: FallbackCatalogueItem[] = COUNTRIES.flatMap(([country_name, country_code]) => SERVICES.map(([platform, price]) => ({
  id: `fallback-${country_code}-${platform.toLowerCase()}`,
  country_code,
  country_name,
  platform,
  masked_number: `${dials[country_code] ?? ""} · Number assigned on purchase`,
  price,
  fallback: true as const,
})));

export const FALLBACK_COUNTRY_CODES = [...new Set(COUNTRIES.map(([, code]) => normalizeCountry(code)))];
export const FALLBACK_COUNTRY_BY_ISO = Object.fromEntries(COUNTRIES.map(([name, code]) => [code, normalizeCountry(code)]));
export const FALLBACK_COUNTRY_VARIANTS = countryAliasVariants;
