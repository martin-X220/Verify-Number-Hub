import { describe, expect, it } from "vitest";
import { sellPrice } from "@/lib/pricing";
const tiers = [{ min_cost: 0, max_cost: 500, sell_price: 1500 }, { min_cost: 500, max_cost: 1000, sell_price: 2500 }, { min_cost: 1000, max_cost: 1500, sell_price: 3500 }, { min_cost: 1500, max_cost: null, sell_price: null }];
const config = { exchange_rate: 18, markup_percent: 150, markup_fixed: 500 };
describe("tiered pricing", () => {
  it("cost under 500 sells for 1500", () => expect(sellPrice(400, tiers, config)).toBe(1500));
  it("cost 500-1000 sells for 2500", () => expect(sellPrice(900, tiers, config)).toBe(2500));
  it("cost 1000-1500 sells for 3500", () => expect(sellPrice(1200, tiers, config)).toBe(3500));
  it("cost over 1500 uses cost x2.5 + 500 rounded up to 100", () => expect(sellPrice(1650, tiers, config)).toBe(4700));
});
import { compactNaira } from "@/lib/format";
describe("header balance", () => {
  it("shows 8,995,000 as ₦8.99M", () => expect(compactNaira(8995000)).toBe("₦8.99M"));
});
