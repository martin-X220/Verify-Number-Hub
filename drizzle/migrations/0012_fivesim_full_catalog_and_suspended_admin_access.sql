ALTER TABLE public.user_roles ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles r JOIN public.profiles p ON p.id=r.user_id WHERE r.user_id=_user_id AND r.role=_role AND r.is_active AND NOT p.suspended) $$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid,public.app_role) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.has_role(uuid,public.app_role) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.admin_set_otp(_order_id uuid,_otp text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Not authorized'; END IF; UPDATE public.orders SET otp_code=_otp WHERE id=_order_id AND status='active'; END $$;
GRANT INSERT,DELETE ON public.pricing_config TO authenticated;
CREATE POLICY "active admins insert config" ON public.pricing_config FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()),'admin')));
CREATE POLICY "active admins delete config" ON public.pricing_config FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()),'admin')));
CREATE TABLE public.fivesim_services(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),service_code text UNIQUE NOT NULL,display_name text NOT NULL,icon_url text,category text,is_active boolean NOT NULL DEFAULT true,hidden boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.fivesim_services TO anon,authenticated; GRANT INSERT,UPDATE,DELETE ON public.fivesim_services TO authenticated; GRANT ALL ON public.fivesim_services TO service_role;
ALTER TABLE public.fivesim_services ENABLE ROW LEVEL SECURITY;
CREATE POLICY "public active services" ON public.fivesim_services FOR SELECT TO anon,authenticated USING (is_active AND NOT hidden);
CREATE POLICY "admins manage services" ON public.fivesim_services FOR ALL TO authenticated USING ((select public.has_role((select auth.uid()),'admin'))) WITH CHECK ((select public.has_role((select auth.uid()),'admin')));
CREATE TABLE public.fivesim_countries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),country_code text UNIQUE NOT NULL,display_name text NOT NULL,flag_emoji text,iso_code text,dial text,is_active boolean NOT NULL DEFAULT true,hidden boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.fivesim_countries TO anon,authenticated; GRANT INSERT,UPDATE,DELETE ON public.fivesim_countries TO authenticated; GRANT ALL ON public.fivesim_countries TO service_role;
ALTER TABLE public.fivesim_countries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "public active countries" ON public.fivesim_countries FOR SELECT TO anon,authenticated USING(is_active AND NOT hidden);
CREATE POLICY "admins manage countries" ON public.fivesim_countries FOR ALL TO authenticated USING((select public.has_role((select auth.uid()),'admin'))) WITH CHECK((select public.has_role((select auth.uid()),'admin')));
CREATE TABLE public.fivesim_prices(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),service_code text NOT NULL,country_code text NOT NULL,operator text NOT NULL,price_5sim numeric NOT NULL,price_naira numeric NOT NULL,stock_count integer,success_rate numeric,sms_count integer,is_available boolean NOT NULL DEFAULT false,price_override numeric,updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(service_code,country_code,operator));
GRANT ALL ON public.fivesim_prices TO service_role; GRANT SELECT,INSERT,UPDATE,DELETE ON public.fivesim_prices TO authenticated;
ALTER TABLE public.fivesim_prices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage supplier prices" ON public.fivesim_prices FOR ALL TO authenticated USING((select public.has_role((select auth.uid()),'admin'))) WITH CHECK((select public.has_role((select auth.uid()),'admin')));
CREATE INDEX ON public.fivesim_prices(service_code,country_code); CREATE INDEX ON public.fivesim_prices(country_code,service_code);
CREATE TABLE public.fivesim_sync_runs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),services_count integer NOT NULL,countries_count integer NOT NULL,prices_count integer NOT NULL,completed_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.fivesim_sync_runs TO authenticated; GRANT ALL ON public.fivesim_sync_runs TO service_role; ALTER TABLE public.fivesim_sync_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins read sync runs" ON public.fivesim_sync_runs FOR SELECT TO authenticated USING((select public.has_role((select auth.uid()),'admin')));
CREATE OR REPLACE FUNCTION public.import_fivesim_catalog(_catalog jsonb,_countries jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE stamp timestamptz:=clock_timestamp(); sc integer; cc integer; pc integer; BEGIN
IF jsonb_typeof(_catalog)<>'object' OR jsonb_object_length_safe(_catalog)=0 THEN RAISE EXCEPTION 'EMPTY_CATALOG'; END IF;
INSERT INTO public.fivesim_countries(country_code,display_name,iso_code,dial,flag_emoji,updated_at)
SELECT c.key,coalesce(_countries->c.key->>'text_en',initcap(replace(c.key,'_',' '))),upper((SELECT key FROM jsonb_each(coalesce(_countries->c.key->'iso','{}')) LIMIT 1)),(SELECT key FROM jsonb_each(coalesce(_countries->c.key->'prefix','{}')) LIMIT 1),null,stamp FROM jsonb_each(_catalog) c
ON CONFLICT(country_code) DO UPDATE SET display_name=excluded.display_name,iso_code=excluded.iso_code,dial=excluded.dial,is_active=true,updated_at=stamp;
GET DIAGNOSTICS cc=ROW_COUNT;
INSERT INTO public.fivesim_services(service_code,display_name,updated_at) SELECT DISTINCT p.key,CASE p.key WHEN 'whatsapp' THEN 'WhatsApp' WHEN 'google' THEN 'Gmail' WHEN 'tiktok' THEN 'TikTok' ELSE initcap(p.key) END,stamp FROM jsonb_each(_catalog)c CROSS JOIN LATERAL jsonb_each(c.value)p
ON CONFLICT(service_code) DO UPDATE SET display_name=excluded.display_name,is_active=true,updated_at=stamp;
GET DIAGNOSTICS sc=ROW_COUNT;
INSERT INTO public.fivesim_prices(service_code,country_code,operator,price_5sim,price_naira,stock_count,success_rate,sms_count,is_available,updated_at)
SELECT p.key,c.key,v.key,(v.value->>'cost')::numeric,public.price_for_cost((v.value->>'cost')::numeric*(SELECT exchange_rate FROM public.pricing_config WHERE id=1)),greatest(0,(v.value->>'count')::integer),nullif(v.value->>'rate','')::numeric,nullif(v.value->>'sms_count','')::integer,coalesce((v.value->>'count')::integer,0)>0,stamp FROM jsonb_each(_catalog)c CROSS JOIN LATERAL jsonb_each(c.value)p CROSS JOIN LATERAL jsonb_each(p.value)v WHERE v.value ? 'cost'
ON CONFLICT(service_code,country_code,operator) DO UPDATE SET price_5sim=excluded.price_5sim,price_naira=coalesce(fivesim_prices.price_override,excluded.price_naira),stock_count=excluded.stock_count,success_rate=excluded.success_rate,sms_count=excluded.sms_count,is_available=excluded.is_available,updated_at=stamp;
GET DIAGNOSTICS pc=ROW_COUNT;
UPDATE public.fivesim_services SET is_active=false WHERE updated_at<stamp;
UPDATE public.fivesim_countries SET is_active=false WHERE updated_at<stamp;
UPDATE public.fivesim_prices SET is_available=false,stock_count=0 WHERE updated_at<stamp;
INSERT INTO public.fivesim_sync_runs(services_count,countries_count,prices_count,completed_at) VALUES(sc,cc,pc,stamp);
INSERT INTO public.admin_ledger(type,amount,balance_after,reference) VALUES('supplier_sync',0,coalesce((SELECT amount FROM public.platform_balances WHERE key='admin'),0),'5sim sync: '||sc||' services, '||cc||' countries, '||pc||' prices updated at '||stamp);
RETURN jsonb_build_object('services',sc,'countries',cc,'prices',pc,'completedAt',stamp); END $$;
REVOKE ALL ON FUNCTION public.import_fivesim_catalog(jsonb,jsonb) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.import_fivesim_catalog(jsonb,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.get_public_price(service text,country text) RETURNS TABLE(price_naira numeric,is_available boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT coalesce(p.price_override,p.price_naira),p.is_available AND p.stock_count>0 FROM public.fivesim_prices p JOIN public.fivesim_services s ON s.service_code=p.service_code AND s.is_active AND NOT s.hidden JOIN public.fivesim_countries c ON c.country_code=p.country_code AND c.is_active AND NOT c.hidden WHERE p.service_code=service AND p.country_code=country ORDER BY CASE WHEN p.is_available AND p.success_rate>15 AND p.sms_count>1 THEN 0 WHEN p.is_available THEN 1 ELSE 2 END,p.price_5sim,p.operator LIMIT 1 $$;
GRANT EXECUTE ON FUNCTION public.get_public_price(text,text) TO anon,authenticated;
