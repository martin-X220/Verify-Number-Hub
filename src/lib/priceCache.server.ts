import { createPriceCache } from '@/lib/priceCache';
import type { Catalog } from '@/lib/fivesim-catalog';
import { fivesim } from '@/lib/fivesim.server';
import { supabaseAdmin } from '@/integrations/supabase/client.server';
const cache = createPriceCache<Catalog>({
 async read(key) {
  const { data, error } = await supabaseAdmin.from('price_cache').select('data,updated_at').eq('cache_key',key).maybeSingle();
  if (error) throw new Error('Could not read price cache.');
  if (!data?.data || !data.updated_at) return null;
  return { data: data.data as unknown as Catalog, updatedAt: Date.parse(data.updated_at) };
 },
 async claim(key) { const { data,error } = await supabaseAdmin.rpc('claim_price_refresh',{ _key:key }); if(error) throw new Error('Could not refresh prices.'); return data === true; },
 async write(key,value) {
  const { error } = await supabaseAdmin.from('price_cache').update({data: value.data as never, updated_at:new Date(value.updatedAt).toISOString()}).eq('cache_key',key);
  if(error) throw new Error('Could not save price cache.');
 },
 async release(key) { await supabaseAdmin.from('price_cache').update({ refresh_until:null }).eq('cache_key',key); },
}, async () => fivesim.catalog());
export const getCachedPrices = cache.getCachedPrices;
// Manual refresh is throttled by the shared five-minute TTL, not by UI callers.
export async function clearPriceCache() {
 cache.clearPriceCache();
 return getCachedPrices('all','all');
}
