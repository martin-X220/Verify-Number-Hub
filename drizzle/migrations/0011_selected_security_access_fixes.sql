ALTER POLICY "read pricing config" ON public.pricing_config TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
ALTER POLICY "read tiers" ON public.pricing_tiers TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
ALTER POLICY "Read price overrides" ON public.price_overrides TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));

CREATE OR REPLACE FUNCTION public.current_rules_version()
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public
AS $$ SELECT 1 $$;
REVOKE EXECUTE ON FUNCTION public.current_rules_version() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_rules_version() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.accept_rules(_version integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED'; END IF;
  IF _version IS DISTINCT FROM public.current_rules_version() THEN
    RAISE EXCEPTION 'INVALID_RULES_VERSION';
  END IF;
  UPDATE public.profiles SET has_accepted_rules = true,
    accepted_rules_version = public.current_rules_version(), rules_accepted_at = now()
  WHERE id = auth.uid();
END;
$$;
REVOKE EXECUTE ON FUNCTION public.accept_rules(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_rules(integer) TO authenticated, service_role;
UPDATE public.profiles SET has_accepted_rules = false, accepted_rules_version = NULL, rules_accepted_at = NULL
WHERE accepted_rules_version > public.current_rules_version();

CREATE OR REPLACE FUNCTION public.admin_balance_breakdown()
RETURNS json LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin')
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND suspended = false)
  THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  RETURN json_build_object(
    'sales', (select coalesce(sum(amount),0) from public.admin_ledger where type in ('sale','sale_refund')),
    'deposits', (select coalesce(sum(amount),0) from public.wallet_transactions where type='deposit'),
    'user_withdrawals', (select coalesce(sum(amount),0) from public.withdrawals where status='approved'),
    'admin_withdrawals', (select coalesce(-sum(amount),0) from public.admin_ledger where type in ('admin_withdrawal','admin_withdrawal_reversal')));
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_balance_breakdown() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_balance_breakdown() TO authenticated, service_role;