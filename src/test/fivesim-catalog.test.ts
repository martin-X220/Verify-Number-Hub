import { describe, expect, it } from 'vitest';
import { normalizeCatalog, chooseVendor } from '@/lib/fivesim-catalog';
import { createPriceCache } from '@/lib/priceCache';
describe('supplier catalog', () => {
 it('maps England stock to GB without requiring account balance', () => {
  const items = normalizeCatalog({ england:{ whatsapp:{ virtual34:{cost:0.49,count:100} } } },{england:{iso:{gb:1},prefix:{'+44':1}}});
  expect(items[0]?.country_code).toBe('GB'); expect(items[0]?.count).toBe(100);
 });
 it('prefers qualifying quality then cheapest vendor', () => expect(chooseVendor({virtual8:{cost:0.52,count:100,rate:16,sms_count:2},virtual12:{cost:1.65,count:100,rate:90,sms_count:5},bad:{cost:0.1,count:100,rate:10}})?.[0]).toBe('virtual8'));
 it('excludes zero cost and zero stock', () => expect(chooseVendor({a:{cost:0,count:20},b:{cost:1,count:0}})).toBeUndefined());
 it('includes Facebook and other catalog services', () => expect(normalizeCatalog({england:{facebook:{v:{cost:1,count:3}}}},{england:{iso:{gb:1}}})[0]?.platform).toBe('Facebook'));
 it('coalesces ten price reads into one upstream call', async () => {
  let calls=0; let saved: {data:number;updatedAt:number}|null=null;
  const cache=createPriceCache({read:async()=>saved,claim:async()=>true,write:async(_,v)=>{saved=v;},release:async()=>{}},async()=>{calls++;return 100;});
  await Promise.all(Array.from({length:10},()=>cache.getCachedPrices('GB','whatsapp')));
  expect(calls).toBe(1); await cache.getCachedPrices('GB','whatsapp'); expect(calls).toBe(1);
 });
});
