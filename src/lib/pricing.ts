// Mirrors public.price_for_cost so the store can show the same price the database charges.
export type PricingTier = { min_cost: number; max_cost: number | null; sell_price: number | null };
export type PricingConfig = { exchange_rate: number; markup_percent: number; markup_fixed: number };

export function sellPrice(costNgn: number, tiers: PricingTier[], config: PricingConfig): number {
  const tier = [...tiers].sort((a, b) => b.min_cost - a.min_cost).find((t) => costNgn >= t.min_cost && (t.max_cost == null || costNgn < t.max_cost));
  if (tier?.sell_price != null) return Number(tier.sell_price);
  return Math.ceil((costNgn * (1 + config.markup_percent / 100) + config.markup_fixed) / 100) * 100;
}
