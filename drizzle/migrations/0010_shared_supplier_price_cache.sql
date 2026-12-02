CREATE TABLE public.price_cache (cache_key text PRIMARY KEY, data jsonb, updated_at timestamptz, refresh_until timestamptz);
GRANT ALL ON public.price_cache TO service_role;
ALTER TABLE public.price_cache ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.price_overrides (offer_id text PRIMARY KEY, sell_price numeric NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.price_overrides TO authenticated;
GRANT ALL ON public.price_overrides TO service_role;
ALTER TABLE public.price_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read price overrides" ON public.price_overrides FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins insert overrides" ON public.price_overrides FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admins update overrides" ON public.price_overrides FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admins delete overrides" ON public.price_overrides FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
CREATE OR REPLACE FUNCTION public.claim_price_refresh(_key text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE claimed text;
BEGIN
 INSERT INTO public.price_cache(cache_key,refresh_until) VALUES(_key,now()+interval '90 seconds') ON CONFLICT(cache_key) DO UPDATE SET refresh_until=excluded.refresh_until WHERE price_cache.refresh_until IS NULL OR price_cache.refresh_until<now() RETURNING cache_key INTO claimed;
 RETURN claimed IS NOT NULL;
END $$;
REVOKE ALL ON FUNCTION public.claim_price_refresh(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_price_refresh(text) TO service_role;