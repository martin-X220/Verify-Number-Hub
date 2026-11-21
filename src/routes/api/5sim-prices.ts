import { createFileRoute } from "@tanstack/react-router";

const PRODUCTS: Record<string, string> = {
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  instagram: "Instagram",
  tiktok: "TikTok",
  google: "Gmail",
};

type Offer = { cost?: number; count?: number };
type PriceData = Record<string, Record<string, Record<string, Offer>>>;

export const Route = createFileRoute("/api/5sim-prices")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { fivesim } = await import("@/lib/fivesim.server");
          const results = await Promise.allSettled(
            Object.entries(PRODUCTS).map(async ([product, service]) => {
              const prices = await fivesim.prices(service) as PriceData;
              const offers = prices[service] ?? {};
              return Object.entries(offers).flatMap(([country, operators]) =>
                Object.entries(operators).map(([operator, offer]) => ({
                  id: `5SIM-${product}-${country}-${operator}`,
                  count: Number(offer.count ?? 0),
                })),
              );
            }),
          );
          const stock = results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
          return Response.json(stock, { headers: { "Cache-Control": "no-store" } });
        } catch {
          return Response.json([], { headers: { "Cache-Control": "no-store" } });
        }
      },
    },
  },
});
