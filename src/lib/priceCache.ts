export const PRICE_CACHE_TTL = 300_000;
export type CachedPrices<T> = { data: T; updatedAt: number };
export type CacheStore<T> = {
 read: (key: string) => Promise<CachedPrices<T> | null>;
 claim: (key: string) => Promise<boolean>;
 write: (key: string, value: CachedPrices<T>) => Promise<void>;
 release: (key: string) => Promise<void>;
};
// Each server instance coalesces requests; the persistent lease coalesces across instances.
export function createPriceCache<T>(store: CacheStore<T>, fetchFresh: (country: string, service: string) => Promise<T>, now = Date.now) {
 const memory = new Map<string, CachedPrices<T>>();
 const inFlight = new Map<string, Promise<CachedPrices<T>>>();
 async function load(country: string, service: string) {
  const key = `${country}:${service}`;
  const saved = memory.get(key) ?? await store.read(key);
  if (saved && now() - saved.updatedAt < PRICE_CACHE_TTL) { memory.set(key, saved); return saved; }
  if (!(await store.claim(key))) {
   if (saved) return saved;
   for (let i = 0; i < 60; i++) {
    await new Promise(resolve => setTimeout(resolve, 500));
    const ready = await store.read(key);
    if (ready) { memory.set(key, ready); return ready; }
   }
   throw new Error('Prices are refreshing. Please try again shortly.');
  }
  try {
   const value = { data: await fetchFresh(country, service), updatedAt: now() };
   await store.write(key, value); memory.set(key, value); return value;
  } catch (error) { if (saved) return saved; throw error; }
  finally { await store.release(key); }
 }
 return {
  getCachedPrices(country: string, service: string) {
   const key = `${country}:${service}`;
   const running = inFlight.get(key); if (running) return running;
   const task = load(country, service).finally(() => inFlight.delete(key));
   inFlight.set(key, task); return task;
  },
  clearPriceCache() { memory.clear(); },
 };
}
