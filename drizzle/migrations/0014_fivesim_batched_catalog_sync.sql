CREATE UNIQUE INDEX IF NOT EXISTS fivesim_prices_country_service_key ON public.fivesim_prices (country_code, service_code);

CREATE TABLE IF NOT EXISTS public.fivesim_sync_state (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  cursor integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  catalog_synced_at timestamptz,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.fivesim_sync_state TO authenticated;
GRANT ALL ON public.fivesim_sync_state TO service_role;
ALTER TABLE public.fivesim_sync_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins read sync state" ON public.fivesim_sync_state FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
INSERT INTO public.fivesim_sync_state (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.fivesim_sync_claim() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s public.fivesim_sync_state;
BEGIN
  INSERT INTO public.fivesim_sync_state (id) VALUES (1) ON CONFLICT DO NOTHING;
  UPDATE public.fivesim_sync_state SET locked_until = now() + interval '4 minutes', updated_at = now()
    WHERE id = 1 AND (locked_until IS NULL OR locked_until < now()) RETURNING * INTO s;
  IF NOT FOUND THEN RETURN jsonb_build_object('claimed', false); END IF;
  RETURN jsonb_build_object('claimed', true, 'cursor', s.cursor,
    'catalogDue', s.catalog_synced_at IS NULL OR s.catalog_synced_at < now() - interval '1 hour');
END $$;

CREATE OR REPLACE FUNCTION public.fivesim_sync_countries(_rows jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n integer;
BEGIN
  IF jsonb_typeof(_rows) <> 'array' OR jsonb_array_length(_rows) < 20 THEN RAISE EXCEPTION 'EMPTY_COUNTRIES'; END IF;
  INSERT INTO public.fivesim_countries AS c (country_code, display_name, iso_code, dial, is_active, updated_at)
  SELECT r->>'code', r->>'name', nullif(r->>'iso', ''), nullif(r->>'dial', ''), true, now()
  FROM jsonb_array_elements(_rows) r
  ON CONFLICT (country_code) DO UPDATE SET display_name = excluded.display_name, iso_code = excluded.iso_code,
    dial = excluded.dial, is_active = true, updated_at = now()
  WHERE (c.display_name, c.iso_code, c.dial, c.is_active) IS DISTINCT FROM (excluded.display_name, excluded.iso_code, excluded.dial, true);
  UPDATE public.fivesim_countries SET is_active = false, updated_at = now()
    WHERE is_active AND country_code NOT IN (SELECT r->>'code' FROM jsonb_array_elements(_rows) r);
  SELECT count(*) INTO n FROM public.fivesim_countries WHERE is_active;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.fivesim_sync_services(_rows jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n integer;
BEGIN
  INSERT INTO public.fivesim_services AS s (service_code, display_name, category, is_active, updated_at)
  SELECT r->>'code', r->>'name', nullif(r->>'category', ''), true, now()
  FROM jsonb_array_elements(_rows) r
  ON CONFLICT (service_code) DO UPDATE SET display_name = excluded.display_name, category = excluded.category,
    is_active = true, updated_at = now()
  WHERE (s.display_name, s.category, s.is_active) IS DISTINCT FROM (excluded.display_name, excluded.category, true);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.fivesim_sync_prices(_country text, _rows jsonb, _all_services text[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE rate numeric; n integer;
BEGIN
  SELECT exchange_rate INTO rate FROM public.pricing_config WHERE id = 1;
  IF rate IS NULL THEN RAISE EXCEPTION 'PRICING_CONFIG_MISSING'; END IF;
  INSERT INTO public.fivesim_services (service_code, display_name)
  SELECT DISTINCT r->>'s', initcap(replace(r->>'s', '_', ' ')) FROM jsonb_array_elements(_rows) r
  ON CONFLICT (service_code) DO NOTHING;
  INSERT INTO public.fivesim_prices AS p (service_code, country_code, operator, price_5sim, price_naira, stock_count, success_rate, is_available, updated_at)
  SELECT r->>'s', _country, r->>'o', (r->>'c')::numeric, public.price_for_cost((r->>'c')::numeric * rate),
    greatest(0, (r->>'n')::integer), (r->>'r')::numeric, (r->>'n')::integer > 0, now()
  FROM jsonb_array_elements(_rows) r
  ON CONFLICT (country_code, service_code) DO UPDATE SET operator = excluded.operator, price_5sim = excluded.price_5sim,
    price_naira = excluded.price_naira, stock_count = excluded.stock_count, success_rate = excluded.success_rate,
    is_available = excluded.is_available, updated_at = now()
  WHERE (p.operator, p.price_5sim, p.price_naira, p.stock_count, p.success_rate, p.is_available)
    IS DISTINCT FROM (excluded.operator, excluded.price_5sim, excluded.price_naira, excluded.stock_count, excluded.success_rate, excluded.is_available);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF _all_services IS NOT NULL THEN
    UPDATE public.fivesim_prices SET is_available = false, stock_count = 0, updated_at = now()
      WHERE country_code = _country AND (is_available OR stock_count IS DISTINCT FROM 0) AND service_code <> ALL (_all_services);
  END IF;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.fivesim_sync_progress(_cursor integer, _done boolean, _catalog_done boolean, _error text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  UPDATE public.fivesim_sync_state SET cursor = CASE WHEN _done THEN 0 ELSE greatest(_cursor, 0) END,
    locked_until = CASE WHEN _done OR _error IS NOT NULL THEN NULL ELSE locked_until END,
    catalog_synced_at = CASE WHEN _catalog_done THEN now() ELSE catalog_synced_at END,
    last_error = _error, updated_at = now() WHERE id = 1;
  IF _done THEN
    INSERT INTO public.fivesim_sync_runs (services_count, countries_count, prices_count, completed_at)
    VALUES ((SELECT count(*) FROM public.fivesim_services WHERE is_active),
            (SELECT count(*) FROM public.fivesim_countries WHERE is_active),
            (SELECT count(*) FROM public.fivesim_prices WHERE stock_count IS NOT NULL), now());
    DELETE FROM public.fivesim_sync_runs WHERE completed_at < now() - interval '3 days';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fivesim_match_countries(_q text) RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE qs text := regexp_replace(lower(coalesce(_q, '')), '[^a-z0-9]', '', 'g'); target text; codes text[];
BEGIN
  IF qs = '' THEN RETURN NULL; END IF;
  target := CASE WHEN qs IN ('uk', 'gb', 'unitedkingdom', 'greatbritain', 'britain') THEN 'england'
                 WHEN qs IN ('us', 'unitedstates', 'unitedstatesofamerica', 'america') THEN 'usa' ELSE qs END;
  SELECT array_agg(c.country_code) INTO codes FROM public.fivesim_countries c
    WHERE c.is_active AND NOT c.hidden AND (c.country_code = target OR lower(c.iso_code) = qs
      OR regexp_replace(lower(c.display_name), '[^a-z0-9]', '', 'g') = qs);
  IF codes IS NOT NULL THEN RETURN codes; END IF;
  SELECT array_agg(c.country_code) INTO codes FROM public.fivesim_countries c
    WHERE c.is_active AND NOT c.hidden AND (c.country_code LIKE qs || '%'
      OR regexp_replace(lower(c.display_name), '[^a-z0-9]', '', 'g') LIKE qs || '%');
  IF codes IS NOT NULL THEN RETURN codes; END IF;
  IF length(qs) < 3 THEN RETURN NULL; END IF;
  SELECT array_agg(c.country_code) INTO codes FROM public.fivesim_countries c
    WHERE c.is_active AND NOT c.hidden AND (c.country_code LIKE '%' || qs || '%'
      OR regexp_replace(lower(c.display_name), '[^a-z0-9]', '', 'g') LIKE '%' || qs || '%');
  RETURN codes;
END $$;

CREATE OR REPLACE FUNCTION public.store_catalog(_search text DEFAULT NULL, _service text DEFAULT NULL, _country text DEFAULT NULL, _limit integer DEFAULT 30, _offset integer DEFAULT 0)
RETURNS TABLE(country_code text, country_name text, iso_code text, dial text, service_code text, service_name text, price numeric, stock_count integer, success_rate numeric, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE q text := lower(btrim(coalesce(_search, ''))); codes text[]; svc text; words text[]; digits text;
BEGIN
  IF q <> '' THEN
    IF left(q, 1) = '+' THEN
      digits := regexp_replace(q, '[^0-9]', '', 'g');
      SELECT coalesce(array_agg(c.country_code), '{}') INTO codes FROM public.fivesim_countries c
        WHERE c.is_active AND NOT c.hidden AND c.dial LIKE '+' || digits || '%';
    ELSE
      codes := public.fivesim_match_countries(q);
      IF codes IS NULL THEN
        words := regexp_split_to_array(q, '\s+');
        IF array_length(words, 1) > 1 THEN
          codes := public.fivesim_match_countries(words[1]);
          IF codes IS NOT NULL THEN svc := array_to_string(words[2:], '');
          ELSE
            codes := public.fivesim_match_countries(words[array_length(words, 1)]);
            IF codes IS NOT NULL THEN svc := array_to_string(words[1:array_length(words, 1) - 1], ''); END IF;
          END IF;
        END IF;
        IF codes IS NULL THEN svc := q; END IF;
        svc := '%' || regexp_replace(svc, '[^a-z0-9]', '', 'g') || '%';
      END IF;
    END IF;
  END IF;
  RETURN QUERY
  SELECT c.country_code, c.display_name, c.iso_code, c.dial, s.service_code, s.display_name,
    coalesce(p.price_override, p.price_naira), p.stock_count, p.success_rate, count(*) OVER ()
  FROM public.fivesim_prices p
  JOIN public.fivesim_countries c ON c.country_code = p.country_code AND c.is_active AND NOT c.hidden
  JOIN public.fivesim_services s ON s.service_code = p.service_code AND s.is_active AND NOT s.hidden
  WHERE p.stock_count IS NOT NULL
    AND (coalesce(_service, '') = '' OR p.service_code = _service)
    AND (coalesce(_country, '') = '' OR p.country_code = _country)
    AND (codes IS NULL OR p.country_code = ANY (codes))
    AND (svc IS NULL OR s.service_code LIKE svc OR regexp_replace(lower(s.display_name), '[^a-z0-9]', '', 'g') LIKE svc)
  ORDER BY (p.is_available AND p.stock_count > 0) DESC,
    CASE s.service_code WHEN 'whatsapp' THEN 0 WHEN 'telegram' THEN 1 WHEN 'google' THEN 2 WHEN 'tiktok' THEN 3 WHEN 'instagram' THEN 4 WHEN 'facebook' THEN 5 ELSE 6 END,
    c.display_name, s.display_name
  LIMIT least(greatest(coalesce(_limit, 30), 1), 60) OFFSET greatest(coalesce(_offset, 0), 0);
END $$;

CREATE OR REPLACE FUNCTION public.store_filters() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object(
    'countries', coalesce((SELECT jsonb_agg(jsonb_build_object('code', c.country_code, 'name', c.display_name, 'dial', c.dial) ORDER BY c.display_name)
      FROM public.fivesim_countries c WHERE c.is_active AND NOT c.hidden
        AND EXISTS (SELECT 1 FROM public.fivesim_prices p WHERE p.country_code = c.country_code AND p.stock_count IS NOT NULL)), '[]'::jsonb),
    'services', coalesce((SELECT jsonb_agg(jsonb_build_object('code', s.service_code, 'name', s.display_name)
        ORDER BY CASE s.service_code WHEN 'whatsapp' THEN 0 WHEN 'telegram' THEN 1 WHEN 'google' THEN 2 WHEN 'tiktok' THEN 3 WHEN 'instagram' THEN 4 WHEN 'facebook' THEN 5 ELSE 6 END, s.display_name)
      FROM public.fivesim_services s WHERE s.is_active AND NOT s.hidden
        AND EXISTS (SELECT 1 FROM public.fivesim_prices p WHERE p.service_code = s.service_code AND p.stock_count IS NOT NULL)), '[]'::jsonb),
    'lastSync', (SELECT max(completed_at) FROM public.fivesim_sync_runs))
$$;

CREATE OR REPLACE FUNCTION public.reserve_catalog_purchase(_user uuid, _country text, _service text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p public.fivesim_prices; iso text; sname text; rate numeric; price numeric; cost numeric; bal numeric; rid uuid;
BEGIN
  SELECT * INTO p FROM public.fivesim_prices WHERE country_code = _country AND service_code = _service;
  IF NOT FOUND OR NOT p.is_available OR coalesce(p.stock_count, 0) <= 0 THEN RAISE EXCEPTION 'OUT_OF_STOCK'; END IF;
  SELECT coalesce(upper(c.iso_code), c.country_code) INTO iso FROM public.fivesim_countries c WHERE c.country_code = _country AND c.is_active AND NOT c.hidden;
  IF NOT FOUND THEN RAISE EXCEPTION 'OUT_OF_STOCK'; END IF;
  SELECT s.display_name INTO sname FROM public.fivesim_services s WHERE s.service_code = _service AND s.is_active AND NOT s.hidden;
  IF NOT FOUND THEN RAISE EXCEPTION 'OUT_OF_STOCK'; END IF;
  SELECT exchange_rate INTO rate FROM public.pricing_config WHERE id = 1;
  price := coalesce(p.price_override, p.price_naira);
  IF rate IS NULL OR price IS NULL OR price <= 0 THEN RAISE EXCEPTION 'INVALID_PRODUCT'; END IF;
  cost := round(p.price_5sim * rate, 2);
  UPDATE public.profiles SET wallet_balance = wallet_balance - price WHERE id = _user AND wallet_balance >= price RETURNING wallet_balance INTO bal;
  IF bal IS NULL THEN RAISE EXCEPTION 'INSUFFICIENT_FUNDS'; END IF;
  INSERT INTO public.supplier_purchases (user_id, country_code, service, price_naira, supplier_cost, product)
    VALUES (_user, iso, sname, price, cost, _service) RETURNING id INTO rid;
  INSERT INTO public.wallet_transactions (user_id, type, amount, balance_after, reference)
    VALUES (_user, 'purchase', -price, bal, 'FIVESIM_' || rid::text);
  RETURN jsonb_build_object('id', rid, 'operator', p.operator, 'price', price);
END $$;

REVOKE EXECUTE ON FUNCTION public.fivesim_sync_claim() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fivesim_sync_countries(jsonb) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fivesim_sync_services(jsonb) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fivesim_sync_prices(text, jsonb, text[]) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fivesim_sync_progress(integer, boolean, boolean, text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reserve_catalog_purchase(uuid, text, text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fivesim_match_countries(text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.store_catalog(text, text, text, integer, integer) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.store_filters() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.fivesim_sync_claim() TO service_role;
GRANT EXECUTE ON FUNCTION public.fivesim_sync_countries(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.fivesim_sync_services(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.fivesim_sync_prices(text, jsonb, text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.fivesim_sync_progress(integer, boolean, boolean, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.reserve_catalog_purchase(uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.fivesim_match_countries(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.store_catalog(text, text, text, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.store_filters() TO authenticated, service_role;