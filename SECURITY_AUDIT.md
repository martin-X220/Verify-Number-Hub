-- Security hardening for account data and balance mutations.
-- Direct client updates to wallet / orders / number inventory are blocked.
-- Only server-side service-role paths may mutate these tables.

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.numbers_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.withdrawals ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.sms_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  number_id uuid REFERENCES public.numbers_inventory(id) ON DELETE CASCADE,
  code text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.rules_accepted (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, version)
);

ALTER TABLE public.sms_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rules_accepted ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.sms_codes TO authenticated;
GRANT ALL ON public.sms_codes TO service_role;
GRANT SELECT ON public.rules_accepted TO authenticated;
GRANT ALL ON public.rules_accepted TO service_role;

DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (id = auth.uid());

DROP POLICY IF EXISTS "profiles_no_user_write" ON public.profiles;
CREATE POLICY "profiles_no_user_write" ON public.profiles
  FOR INSERT WITH CHECK (false);
CREATE POLICY "profiles_no_user_write_update" ON public.profiles
  FOR UPDATE USING (false) WITH CHECK (false);
CREATE POLICY "profiles_no_user_write_delete" ON public.profiles
  FOR DELETE USING (false);

DROP POLICY IF EXISTS "numbers_select_own" ON public.numbers_inventory;
CREATE POLICY "numbers_select_own" ON public.numbers_inventory
  FOR SELECT USING (sold_to_user_id = auth.uid() OR locked_by_user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "numbers_no_user_write" ON public.numbers_inventory;
CREATE POLICY "numbers_no_user_write" ON public.numbers_inventory
  FOR INSERT WITH CHECK (false);
CREATE POLICY "numbers_no_user_write_update" ON public.numbers_inventory
  FOR UPDATE USING (false) WITH CHECK (false);
CREATE POLICY "numbers_no_user_write_delete" ON public.numbers_inventory
  FOR DELETE USING (false);

DROP POLICY IF EXISTS "orders_select_own" ON public.orders;
CREATE POLICY "orders_select_own" ON public.orders
  FOR SELECT USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "orders_no_user_write" ON public.orders;
CREATE POLICY "orders_no_user_write" ON public.orders
  FOR INSERT WITH CHECK (false);
CREATE POLICY "orders_no_user_write_update" ON public.orders
  FOR UPDATE USING (false) WITH CHECK (false);
CREATE POLICY "orders_no_user_write_delete" ON public.orders
  FOR DELETE USING (false);

DROP POLICY IF EXISTS "wallet_transactions_select_own" ON public.wallet_transactions;
CREATE POLICY "wallet_transactions_select_own" ON public.wallet_transactions
  FOR SELECT USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "wallet_transactions_no_user_write" ON public.wallet_transactions;
CREATE POLICY "wallet_transactions_no_user_write" ON public.wallet_transactions
  FOR INSERT WITH CHECK (false);
CREATE POLICY "wallet_transactions_no_user_write_update" ON public.wallet_transactions
  FOR UPDATE USING (false) WITH CHECK (false);
CREATE POLICY "wallet_transactions_no_user_write_delete" ON public.wallet_transactions
  FOR DELETE USING (false);

DROP POLICY IF EXISTS "withdrawals_select_own" ON public.withdrawals;
CREATE POLICY "withdrawals_select_own" ON public.withdrawals
  FOR SELECT USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "withdrawals_no_user_write" ON public.withdrawals;
CREATE POLICY "withdrawals_no_user_write" ON public.withdrawals
  FOR INSERT WITH CHECK (false);
CREATE POLICY "withdrawals_no_user_write_update" ON public.withdrawals
  FOR UPDATE USING (false) WITH CHECK (false);
CREATE POLICY "withdrawals_no_user_write_delete" ON public.withdrawals
  FOR DELETE USING (false);

DROP POLICY IF EXISTS "sms_codes_select_own" ON public.sms_codes;
CREATE POLICY "sms_codes_select_own" ON public.sms_codes
  FOR SELECT USING (user_id = auth.uid());

DROP POLICY IF EXISTS "sms_codes_no_user_write" ON public.sms_codes;
CREATE POLICY "sms_codes_no_user_write" ON public.sms_codes
  FOR INSERT WITH CHECK (false);
CREATE POLICY "sms_codes_no_user_write_update" ON public.sms_codes
  FOR UPDATE USING (false) WITH CHECK (false);
CREATE POLICY "sms_codes_no_user_write_delete" ON public.sms_codes
  FOR DELETE USING (false);

DROP POLICY IF EXISTS "rules_accepted_select_own" ON public.rules_accepted;
CREATE POLICY "rules_accepted_select_own" ON public.rules_accepted
  FOR SELECT USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "rules_accepted_no_user_write" ON public.rules_accepted;
CREATE POLICY "rules_accepted_no_user_write" ON public.rules_accepted
  FOR INSERT WITH CHECK (false);
CREATE POLICY "rules_accepted_no_user_write_update" ON public.rules_accepted
  FOR UPDATE USING (false) WITH CHECK (false);
CREATE POLICY "rules_accepted_no_user_write_delete" ON public.rules_accepted
  FOR DELETE USING (false);

-- Keep alerting / server-side routines working through security-definer functions.
REVOKE ALL ON FUNCTION public.accept_rules(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_rules(integer) TO authenticated;
