import { describe, expect, it } from "vitest";
import { normalizeCountry, countryAliasVariants, countrySearchTerms, matchesCountryServiceSearch } from "@/lib/countryAliases";
import { fallbackCatalogue, FALLBACK_DIAL_BY_ISO } from "@/lib/fallbackCatalogue";

describe("Store country search aliases", () => {
  it.each([["England", "england"], ["UK", "england"], ["GB", "england"], ["France", "france"], ["FR", "france"], ["FX", "france"]])("maps %s to 5sim slug %s", (input, expected) => {
    expect(normalizeCountry(input)).toBe(expected);
  });
  it("includes UK and France fallback services searchable by country and dial", () => {
    expect(fallbackCatalogue.some((item) => item.country_code === "GB" && item.platform === "WhatsApp")).toBe(true);
    expect(fallbackCatalogue.some((item) => item.country_code === "FR" && item.platform === "WhatsApp")).toBe(true);
    expect(countryAliasVariants("UK")).toContain("england");
    expect(countrySearchTerms("France")).toContain("france");
  });
  it.each([["England", "GB", "United Kingdom", "+44"], ["UK", "GB", "United Kingdom", "+44"], ["+44", "GB", "United Kingdom", "+44"], ["France", "FR", "France", "+33"], ["fr", "FR", "France", "+33"], ["whatsapp", "FR", "France", "+33"]])("matches %s on country/service card", (query, countryCode, displayName, dialCode) => {
    expect(matchesCountryServiceSearch({ query, countryCode, displayName, serviceName: "WhatsApp", dialCode: FALLBACK_DIAL_BY_ISO[countryCode] ?? dialCode })).toBe(true);
  });
  it("does not match other countries for UK/England/France queries", () => {
    for (const query of ["England", "UK", "uk", "+44", "France", "fr", "+33"]) {
      const matching = fallbackCatalogue.filter((item) => matchesCountryServiceSearch({ query, countryCode: item.country_code, displayName: item.country_name, serviceName: item.platform, dialCode: FALLBACK_DIAL_BY_ISO[item.country_code] }));
      expect(new Set(matching.map((item) => item.country_code)).size).toBe(1);
      expect(matching[0]?.country_code).toBe(["France", "fr", "+33"].includes(query) ? "FR" : "GB");
    }
  });
  it.each([["Fr", "FR"], ["Eng", "GB"], ["Usa", "US"]])("filters %s to only %s", (query, expected) => {
    const items = fallbackCatalogue.filter((item) => matchesCountryServiceSearch({ query, countryCode: item.country_code, displayName: item.country_name, serviceName: item.platform, dialCode: FALLBACK_DIAL_BY_ISO[item.country_code] }));
    expect([...new Set(items.map((item) => item.country_code))]).toEqual([expected]);
  });
});
