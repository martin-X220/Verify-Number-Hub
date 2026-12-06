import { pickOffer, serviceLabel } from "@/lib/fivesim-catalog";

const COUNTRY_GROUP = 5;
const SERVICE_BATCH = 100;
const PRICE_BATCH = 500;

export type CatalogSyncResult = { status: "busy" | "partial" | "complete"; countriesProcessed: number; pricesChanged: number; nextCursor: number; failed: string[] };

/**
 * One scheduled catalog refresh: countries, then services (100 per write), then prices (500 per write).
 * The position is saved after every group of countries, so an interrupted run resumes on the next tick.
 */
export async function runCatalogSync(budgetMs = 110_000): Promise<CatalogSyncResult> {
  const started = Date.now();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { fivesim } = await import("@/lib/fivesim.server");

  const { data: claimData, error: claimError } = await supabaseAdmin.rpc("fivesim_sync_claim");
  if (claimError) throw new Error(`Could not start 5sim sync: ${claimError.message}`);
  const claim = claimData as { claimed?: boolean; cursor?: number; catalogDue?: boolean } | null;
  if (!claim?.claimed) return { status: "busy", countriesProcessed: 0, pricesChanged: 0, nextCursor: 0, failed: [] };

  let cursor = Math.max(0, Number(claim.cursor ?? 0));
  const failed: string[] = [];
  let pricesChanged = 0;
  let processed = 0;
  try {
    const countryInfo = await fivesim.countries();
    const slugs = Object.keys(countryInfo).filter((slug) => /^[a-z0-9_]+$/.test(slug)).sort();
    if (slugs.length < 20) throw new Error("5sim returned too few countries; saved catalog left unchanged.");
    const countryRows = slugs.map((slug) => {
      const info = countryInfo[slug];
      const fallbackName = slug.charAt(0).toUpperCase() + slug.slice(1);
      return { code: slug, name: info?.text_en?.trim() || fallbackName, iso: Object.keys(info?.iso ?? {})[0]?.toUpperCase() ?? "", dial: Object.keys(info?.prefix ?? {})[0] ?? "" };
    });
    const { error: countryError } = await supabaseAdmin.rpc("fivesim_sync_countries", { _rows: countryRows });
    if (countryError) throw new Error(`Could not save 5sim countries: ${countryError.message}`);

    let catalogDone = false;
    if (claim.catalogDue) {
      const products = await fivesim.allProducts();
      const serviceRows = Object.entries(products).filter(([code]) => /^[a-z0-9_]+$/.test(code)).map(([code, info]) => ({ code, name: serviceLabel(code), category: info?.Category ?? "" }));
      for (let index = 0; index < serviceRows.length; index += SERVICE_BATCH) {
        const { error } = await supabaseAdmin.rpc("fivesim_sync_services", { _rows: serviceRows.slice(index, index + SERVICE_BATCH) });
        if (error) throw new Error(`Could not save 5sim services: ${error.message}`);
      }
      catalogDone = serviceRows.length > 0;
    }

    if (cursor >= slugs.length) cursor = 0;
    const syncCountry = async (slug: string) => {
      const body = await fivesim.countryPrices(slug);
      const products = body[slug] ?? {};
      const rows: Array<{ s: string; o: string; c: number; n: number; r: number | null }> = [];
      for (const [service, vendors] of Object.entries(products)) {
        if (!/^[a-z0-9_]+$/.test(service)) continue;
        const offer = pickOffer(vendors ?? {});
        if (offer) rows.push({ s: service, o: offer.operator, c: offer.cost, n: offer.count, r: offer.rate });
      }
      const allServices = rows.map((row) => row.s);
      let changed = 0;
      for (let index = 0; index === 0 || index < rows.length; index += PRICE_BATCH) {
        const last = index + PRICE_BATCH >= rows.length;
        const { data, error } = await supabaseAdmin.rpc("fivesim_sync_prices", { _country: slug, _rows: rows.slice(index, index + PRICE_BATCH), ...(last ? { _all_services: allServices } : {}) } as never);
        if (error) throw new Error(error.message);
        changed += Number(data ?? 0);
      }
      return changed;
    };

    while (cursor < slugs.length && Date.now() - started < budgetMs) {
      const group = slugs.slice(cursor, cursor + COUNTRY_GROUP);
      const results = await Promise.allSettled(group.map(syncCountry));
      results.forEach((result, index) => {
        if (result.status === "fulfilled") pricesChanged += result.value;
        else { failed.push(group[index] ?? "unknown"); console.error("5sim country sync failed", group[index], result.reason); }
      });
      processed += group.length;
      cursor += group.length;
      const done = cursor >= slugs.length;
      const { error } = await supabaseAdmin.rpc("fivesim_sync_progress", { _cursor: cursor, _done: done, _catalog_done: catalogDone, _error: failed.length ? `Skipped this round: ${failed.slice(-10).join(", ")}` : null } as never);
      if (error) throw new Error(`Could not save 5sim sync progress: ${error.message}`);
      if (done) return { status: "complete", countriesProcessed: processed, pricesChanged, nextCursor: 0, failed };
    }
    // Out of time: release the lock so the next scheduled run continues from the saved position.
    await supabaseAdmin.rpc("fivesim_sync_progress", { _cursor: cursor, _done: false, _catalog_done: false, _error: "Continuing on the next run." } as never);
    return { status: "partial", countriesProcessed: processed, pricesChanged, nextCursor: cursor, failed };
  } catch (error) {
    const message = error instanceof Error ? error.message : "5sim sync failed.";
    await supabaseAdmin.rpc("fivesim_sync_progress", { _cursor: cursor, _done: false, _catalog_done: false, _error: message.slice(0, 300) } as never).then(() => null, () => null);
    throw error;
  }
}
