import { COUNTRIES, COUNTRY_CODES } from "@/data/countries";

const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

// 5sim's country slugs are canonical. Alias lists cover display names, common search forms, and ISO codes.
export const COUNTRY_ALIASES: Record<string, string[]> = {
  england: ["england", "unitedkingdom", "uk", "greatbritain", "gb", "britain"],
  france: ["france", "fr", "fx"],
  usa: ["usa", "unitedstates", "us", "america"],
  russia: ["russia", "russianfederation", "ru"],
  czech: ["czech", "czechrepublic", "czechia", "cz"],
  ivorycoast: ["ivorycoast", "cotedivoire", "ci"],
  southkorea: ["southkorea", "republicofkorea", "kr"],
  northkorea: ["northkorea", "dprk", "kp"],
  drcongo: ["drcongo", "democraticrepublicofthecongo", "cd"],
  congo: ["congo", "republicofthecongo", "cg"],
  macao: ["macao", "macau", "mo"],
  myanmar: ["myanmar", "burma", "mm"],
  turkey: ["turkey", "türkiye", "tr"],
  netherlands: ["netherlands", "holland", "nl"],
  unitedarabemirates: ["unitedarabemirates", "uae", "ae"],
  vietnam: ["vietnam", "vietnameserepublic", "vn"],
};

export const COUNTRY_DIAL_CODES: Record<string, string> = {
  england: "+44", france: "+33", usa: "+1", russia: "+7", czech: "+420", ivorycoast: "+225",
  southkorea: "+82", northkorea: "+850", drcongo: "+243", congo: "+242", macao: "+853",
  myanmar: "+95", turkey: "+90", netherlands: "+31", unitedarabemirates: "+971", vietnam: "+84",
};

const aliasToSlug = new Map<string, string>();
for (const [canonical, aliases] of Object.entries(COUNTRY_ALIASES)) {
  aliasToSlug.set(slug(canonical), canonical);
  for (const alias of aliases) aliasToSlug.set(slug(alias), canonical);
}
for (const country of COUNTRIES) {
  const iso = COUNTRY_CODES[country.name];
  const normalizedName = slug(country.name);
  const canonical = aliasToSlug.get(normalizedName) ?? normalizedName;
  aliasToSlug.set(normalizedName, canonical);
  if (iso) aliasToSlug.set(slug(iso), canonical);
}

/** Resolve display names, ISO codes, and aliases to the canonical 5sim catalog slug. */
export function normalizeCountry(value: string): string {
  const normalized = slug(value.trim());
  return aliasToSlug.get(normalized) ?? normalized;
}

export function countryAliasVariants(value: string): string[] {
  const canonical = normalizeCountry(value);
  const aliases = COUNTRY_ALIASES[canonical] ?? [canonical];
  return [...new Set([canonical, ...aliases.map(slug)])];
}

export function countrySearchTerms(value: string): string[] {
  const canonical = normalizeCountry(value);
  return [...new Set([slug(value), canonical, ...(COUNTRY_ALIASES[canonical] ?? []).map(slug)])];
}

/** Match a search against a country's visible name, 5sim slug, ISO/aliases, dial code, or service. */
export function matchesCountryServiceSearch(input: {
  query: string;
  countryCode: string;
  displayName: string;
  serviceName: string;
  dialCode?: string | null | undefined;
}): boolean {
  const query = slug(input.query.trim());
  if (!query) return true;
  const canonical = normalizeCountry(input.countryCode);
  // Exact country aliases take precedence over substrings in other country names.
  const selectedCountry = aliasToSlug.get(query);
  if (selectedCountry) return canonical === selectedCountry;
  if (input.query.trim().startsWith("+")) {
    return slug(input.dialCode ?? COUNTRY_DIAL_CODES[canonical] ?? "") === query;
  }
  const terms = [
    input.displayName,
    input.countryCode,
    canonical,
    input.serviceName,
    input.dialCode ?? "",
    COUNTRY_DIAL_CODES[canonical] ?? "",
    ...countrySearchTerms(input.displayName),
    ...countrySearchTerms(input.countryCode),
  ].map(slug).filter(Boolean);
  return terms.some((term) => term.includes(query));
}
