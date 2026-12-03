import { describe, expect, it } from "vitest";
import { normalizeCountry, countryAliasVariants, countrySearchTerms } from "@/lib/countryAliases";
import { fallbackCatalogue } from "@/lib/fallbackCatalogue";

describe("Store country search aliases", () => {
  it.each([["England", "england"], ["UK", "england"], ["GB", "england"], ["France", "france"], ["FR", "france"]])("maps %s to 5sim slug %s", (input, expected) => {
    expect(normalizeCountry(input)).toBe(expected);
  });
  it("includes UK and France fallback services searchable by country and dial", () => {
    expect(fallbackCatalogue.some((item) => item.country_code === "GB" && item.platform === "WhatsApp")).toBe(true);
    expect(fallbackCatalogue.some((item) => item.country_code === "FR" && item.platform === "WhatsApp")).toBe(true);
    expect(countryAliasVariants("UK")).toContain("england");
    expect(countrySearchTerms("France")).toContain("france");
  });
});
