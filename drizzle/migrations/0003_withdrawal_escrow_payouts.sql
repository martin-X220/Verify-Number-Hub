CREATE TABLE public.bank_accounts (
  user_id uuid PRIMARY KEY,
  bank_name text NOT NULL,
  bank_code text NOT NULL,
  account_number text NOT NULL,
  account_name text NOT NULL,
  verified_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.bank_accounts TO authenticated;
GRANT ALL ON public.bank_accounts TO service_role;
ALTER TABLE public.bank_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own bank account" ON public.bank_accounts FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));

CREATE TABLE public.platform_balances (
  key text PRIMARY KEY,
  amount numeric NOT NULL DEFAULT 0
);
GRANT SELECT ON public.platform_balances TO authenticated;
GRANT ALL ON public.platform_balances TO service_role;
ALTER TABLE public.platform_balances ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin reads platform balances" ON public.platform_balances FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
INSERT INTO public.platform_balances (key, amount) VALUES ('held', 0), ('admin', 0) ON CONFLICT DO NOTHING;

ALTER TABLE public.withdrawals
  ADD COLUMN bank_code text,
  ADD COLUMN payout_status text,
  ADD COLUMN transfer_reference text,
  ADD COLUMN payout_error text;

CREATE OR REPLACE FUNCTION public.request_verified_withdrawal(_amount numeric)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare uid uuid := auth.uid(); bal numeric; wid uuid; b public.bank_accounts;
begin
  if uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if _amount is null or _amount < 100 then raise exception 'MIN_WITHDRAWAL'; end if;
  if _amount > 1000000 then raise exception 'MAX_WITHDRAWAL'; end if;
  select * into b from public.bank_accounts where user_id = uid;
  if b.user_id is null then raise exception 'BANK_NOT_VERIFIED'; end if;
  select wallet_balance into bal from public.profiles where id=uid for update;
  if bal < _amount then raise exception 'INSUFFICIENT_FUNDS'; end if;
  update public.profiles set wallet_balance = wallet_balance - _amount where id=uid returning wallet_balance into bal;
  insert into public.withdrawals (user_id, amount, bank_name, bank_code, account_number, account_name)
    values (uid, _amount, b.bank_name, b.bank_code, b.account_number, b.account_name) returning id into wid;
  insert into public.wallet_transactions (user_id, type, amount, balance_after, reference)
    values (uid, 'withdrawal', _amount, bal, 'WDR_' || wid::text);
  insert into public.platform_balances (key, amount) values ('held', _amount)
    on conflict (key) do update set amount = platform_balances.amount + excluded.amount;
  return wid;
end $$;
REVOKE EXECUTE ON FUNCTION public.request_verified_withdrawal(numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_verified_withdrawal(numeric) TO authenticated;

-- Unverified withdrawals are retired; only verified bank accounts may withdraw.
REVOKE EXECUTE ON FUNCTION public.request_withdrawal(numeric, text, text, text) FROM PUBLIC, anon, authenticated;
COMMENT ON FUNCTION public.request_withdrawal(numeric, text, text, text) IS 'DEPRECATED: replaced by request_verified_withdrawal';

CREATE OR REPLACE FUNCTION public.admin_review_withdrawal(_id uuid, _approve boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare w public.withdrawals; bal numeric;
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'FORBIDDEN'; end if;
  select * into w from public.withdrawals where id=_id and status='pending' for update;
  if w.id is null then raise exception 'NOT_PENDING'; end if;
  update public.platform_balances set amount = amount - w.amount where key='held';
  if _approve then
    update public.withdrawals set status='approved', payout_status='processing' where id=_id;
    insert into public.platform_balances (key, amount) values ('admin', w.amount)
      on conflict (key) do update set amount = platform_balances.amount + excluded.amount;
  else
    update public.withdrawals set status='rejected' where id=_id;
    update public.profiles set wallet_balance = wallet_balance + w.amount where id=w.user_id returning wallet_balance into bal;
    insert into public.wallet_transactions (user_id, type, amount, balance_after, reference)
      values (w.user_id, 'refund', w.amount, bal, 'WDRREF_' || w.id::text);
  end if;
end $$;