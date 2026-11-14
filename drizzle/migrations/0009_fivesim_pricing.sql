CREATE TABLE public.pricing_config (id int PRIMARY KEY DEFAULT 1 CHECK (id = 1), exchange_rate numeric NOT NULL DEFAULT 18, markup_percent numeric NOT NULL DEFAULT 150, markup_fixed numeric NOT NULL DEFAULT 500, updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.pricing_config TO authenticated;
GRANT UPDATE ON public.pricing_config TO authenticated;
GRANT ALL ON public.pricing_config TO service_role;
ALTER TABLE public.pricing_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read pricing config" ON public.pricing_config FOR SELECT TO authenticated USING (true);
CREATE POLICY "admins update pricing config" ON public.pricing_config FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
INSERT INTO public.pricing_config(id) VALUES (1);

CREATE TABLE public.pricing_tiers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), min_cost numeric NOT NULL, max_cost numeric, sell_price numeric, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pricing_tiers TO authenticated;
GRANT ALL ON public.pricing_tiers TO service_role;
ALTER TABLE public.pricing_tiers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read tiers" ON public.pricing_tiers FOR SELECT TO authenticated USING (true);
CREATE POLICY "admins manage tiers" ON public.pricing_tiers FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
INSERT INTO public.pricing_tiers(min_cost,max_cost,sell_price) VALUES (0,500,1500),(500,1000,2500),(1000,1500,3500),(1500,NULL,NULL);

-- Selling price in naira for a supplier cost already converted to naira. Tier with NULL sell_price uses the formula.
CREATE OR REPLACE FUNCTION public.price_for_cost(_cost numeric) RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE t public.pricing_tiers; c public.pricing_config; BEGIN
SELECT * INTO c FROM public.pricing_config WHERE id=1;
SELECT * INTO t FROM public.pricing_tiers WHERE _cost >= min_cost AND (max_cost IS NULL OR _cost < max_cost) ORDER BY min_cost DESC LIMIT 1;
IF FOUND AND t.sell_price IS NOT NULL THEN RETURN t.sell_price; END IF;
RETURN ceil((_cost * (1 + c.markup_percent/100) + c.markup_fixed) / 100) * 100; END $$;

ALTER TABLE public.supplier_purchases ADD COLUMN supplier_cost numeric, ADD COLUMN product text, ADD COLUMN provider text NOT NULL DEFAULT '5sim';

DROP FUNCTION public.reserve_supplier_purchase(text, text);
CREATE OR REPLACE FUNCTION public.reserve_supplier_purchase(_user uuid, _country text, _service text, _product text, _cost_ngn numeric) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE price numeric; bal numeric; rid uuid; BEGIN
IF _service NOT IN ('WhatsApp','Telegram','Instagram','TikTok','Gmail') OR _country !~ '^[A-Z]{2}$' OR _cost_ngn < 0 THEN RAISE EXCEPTION 'INVALID_PRODUCT'; END IF;
price := public.price_for_cost(_cost_ngn);
UPDATE public.profiles SET wallet_balance=wallet_balance-price WHERE id=_user AND wallet_balance>=price RETURNING wallet_balance INTO bal;
IF bal IS NULL THEN RAISE EXCEPTION 'INSUFFICIENT_FUNDS'; END IF;
INSERT INTO public.supplier_purchases(user_id,country_code,service,price_naira,supplier_cost,product) VALUES(_user,_country,_service,price,_cost_ngn,_product) RETURNING id INTO rid;
INSERT INTO public.wallet_transactions(user_id,type,amount,balance_after,reference) VALUES(_user,'purchase',-price,bal,'FIVESIM_'||rid::text);
RETURN rid; END $$;
REVOKE ALL ON FUNCTION public.reserve_supplier_purchase(uuid,text,text,text,numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_supplier_purchase(uuid,text,text,text,numeric) TO service_role;

CREATE OR REPLACE FUNCTION public.refund_supplier_purchase(_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p public.supplier_purchases; bal numeric; BEGIN
SELECT * INTO p FROM public.supplier_purchases WHERE id=_id FOR UPDATE;
IF NOT FOUND OR p.status NOT IN ('pending','active') THEN RETURN false; END IF;
IF p.order_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.orders WHERE id=p.order_id AND otp_code IS NOT NULL) THEN RAISE EXCEPTION 'OTP_ALREADY_RECEIVED'; END IF;
UPDATE public.profiles SET wallet_balance=wallet_balance+p.price_naira WHERE id=p.user_id RETURNING wallet_balance INTO bal;
INSERT INTO public.wallet_transactions(user_id,type,amount,balance_after,reference) VALUES(p.user_id,'refund',p.price_naira,bal,'FIVESIM_REFUND_'||p.id::text);
UPDATE public.supplier_purchases SET status='refunded' WHERE id=_id;
IF p.order_id IS NOT NULL THEN UPDATE public.orders SET status='refunded' WHERE id=p.order_id; END IF;
RETURN true; END $$;
REVOKE ALL ON FUNCTION public.refund_supplier_purchase(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_supplier_purchase(uuid) TO service_role;