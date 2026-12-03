import { describe, expect, it } from "vitest";
import { chooseVendor, normalizeCatalog } from "@/lib/fivesim-catalog";
import { normalizeCountry, countryAliasVariants, countrySearchTerms } from "@/lib/countryAliases";
import { fallbackCatalogue } from "@/lib/fallbackCatalogue";
import { createPriceCache } from "@/lib/priceCache";

describe("supplier catalog", () => {
  it("maps England stock to GB without requiring account balance", () => {
    const items = normalizeCatalog({ england: { whatsapp: { virtual34: { cost: 0.49, count: 100 } } } }, { england: { iso: { gb: 1 }, prefix: { "+44": 1 } } });
    expect(items[0]?.country_code).toBe("GB");
    expect(items[0]?.count).toBe(100);
  });
  it("prefers most stocked operator, then cheaper price", () => {
    expect(chooseVendor({ costly: { cost: 1.2, count: 500 }, fast: { cost: 1.8, count: 1200 }, tie: { cost: 1, count: 1200 } })?.[0]).toBe("tie");
  });
  it("excludes zero cost and zero stock", () => expect(chooseVendor({ a: { cost: 0, count: 20 }, b: { cost: 1, count: 0 } })).toBeUndefined());
  it("includes Facebook and other catalog services", () => expect(normalizeCatalog({ england: { facebook: { v: { cost: 1, count: 3 } } } }, { england: { iso: { gb: 1 } } })[0]?.platform).toBe("Facebook"));
  it("coalesces ten price reads into one upstream call", async () => {
    let calls = 0;
    let saved: { data: number; updatedAt: number } | null = null;
    const cache = createPriceCache({ read: async () => saved, claim: async () => true, write: async (_, value) => { saved = value; }, release: async () => {} }, async () => { calls++; return 100; });
    await Promise.all(Array.from({ length: 10 }, () => cache.getCachedPrices("GB", "whatsapp")));
    expect(calls).toBe(1);
    await cache.getCachedPrices("GB", "whatsapp");
    expect(calls).toBe(1);
  });
  it.each([["UK", "england"], ["England", "england"], ["GB", "england"], ["France", "france"], ["FR", "france"], ["United States", "usa"], ["Russia", "russia"]])("normalizes %s to 5sim slug %s", (input, expected) => expect(normalizeCountry(input)).toBe(expected));
  it("keeps useful UK/France search aliases", () => {
    expect(countrySearchTerms("UK")).toContain("england");
    expect(countrySearchTerms("England")).toContain("uk");
    expect(fallbackCatalogue.some((item) => item.country_code === "FR")).toBe(true);
    expect(countryAliasVariants("GB")).toEqual(expect.arrayContaining(["england", "unitedkingdom", "uk"]));
  });
});
