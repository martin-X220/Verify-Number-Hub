-- Make payment credits and admin earnings safe under concurrent duplicate provider/trigger calls.
-- Both functions run in the caller's transaction; advisory locks serialize work per reference.
CREATE OR REPLACE FUNCTION public.credit_deposit(_user_id uuid, _amount numeric, _reference text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE bal numeric; existing public.wallet_transactions;
BEGIN
  IF _amount IS NULL OR _amount <= 0 OR _reference IS NULL OR _reference = '' THEN
    RAISE EXCEPTION 'INVALID_DEPOSIT';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(_reference, 0));
  SELECT * INTO existing FROM public.wallet_transactions WHERE reference = _reference;
  IF FOUND THEN
    IF existing.user_id <> _user_id OR existing.type <> 'deposit' OR existing.amount <> _amount THEN
      RAISE EXCEPTION 'DEPOSIT_REFERENCE_CONFLICT';
    END IF;
    RETURN false;
  END IF;

  UPDATE public.profiles SET wallet_balance = wallet_balance + _amount
    WHERE id = _user_id RETURNING wallet_balance INTO bal;
  IF bal IS NULL THEN RAISE EXCEPTION 'NO_PROFILE'; END IF;
  INSERT INTO public.wallet_transactions (user_id, type, amount, balance_after, reference)
    VALUES (_user_id, 'deposit', _amount, bal, _reference);
  RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.credit_deposit(uuid, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_deposit(uuid, numeric, text) TO service_role;

CREATE OR REPLACE FUNCTION public._admin_ledger_post(_type text, _amount numeric, _reference text, _order uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE bal numeric;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(_reference, 0));
  IF EXISTS (SELECT 1 FROM public.admin_ledger WHERE reference = _reference) THEN RETURN; END IF;

  INSERT INTO public.platform_balances (key, amount) VALUES ('admin', _amount)
    ON CONFLICT (key) DO UPDATE SET amount = public.platform_balances.amount + EXCLUDED.amount
    RETURNING amount INTO bal;
  INSERT INTO public.admin_ledger (type, amount, balance_after, reference, order_id)
    VALUES (_type, _amount, bal, _reference, _order);
END $$;
REVOKE EXECUTE ON FUNCTION public._admin_ledger_post(text, numeric, text, uuid) FROM PUBLIC, anon, authenticated;
