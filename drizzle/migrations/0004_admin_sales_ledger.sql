CREATE TABLE public.admin_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  amount numeric NOT NULL,
  balance_after numeric NOT NULL,
  reference text NOT NULL UNIQUE,
  order_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.admin_ledger TO authenticated;
GRANT ALL ON public.admin_ledger TO service_role;
ALTER TABLE public.admin_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin reads ledger" ON public.admin_ledger FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public._admin_ledger_post(_type text, _amount numeric, _reference text, _order uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare bal numeric;
begin
  if exists (select 1 from public.admin_ledger where reference=_reference) then return; end if;
  insert into public.platform_balances (key, amount) values ('admin', _amount)
    on conflict (key) do update set amount = platform_balances.amount + excluded.amount
    returning amount into bal;
  insert into public.admin_ledger (type, amount, balance_after, reference, order_id) values (_type, _amount, bal, _reference, _order);
end $$;
REVOKE EXECUTE ON FUNCTION public._admin_ledger_post(text, numeric, text, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.orders_admin_credit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if tg_op = 'INSERT' then
    perform public._admin_ledger_post('sale', new.amount_paid, 'SALE_' || new.id::text, new.id);
  elsif new.status in ('refunded','cancelled') and old.status not in ('refunded','cancelled')
        and exists (select 1 from public.admin_ledger where reference = 'SALE_' || new.id::text) then
    perform public._admin_ledger_post('sale_refund', -new.amount_paid, 'SALEREV_' || new.id::text, new.id);
  end if;
  return new;
end $$;
CREATE TRIGGER orders_admin_credit AFTER INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_admin_credit();

-- Backfill: credit every past sale that was not refunded (completed and still active).
SELECT public._admin_ledger_post('sale', o.amount_paid, 'SALE_' || o.id::text, o.id)
  FROM public.orders o WHERE o.status NOT IN ('refunded','cancelled') ORDER BY o.created_at;

CREATE OR REPLACE FUNCTION public.admin_stats()
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'FORBIDDEN'; end if;
  return json_build_object(
    'total_users', (select count(*) from public.profiles),
    'total_revenue', (select coalesce(sum(amount),0) from public.admin_ledger where type in ('sale','sale_refund')),
    'admin_balance', (select coalesce(amount,0) from public.platform_balances where key='admin'),
    'available_numbers', (select count(*) from public.numbers_inventory where status='available'),
    'pending_withdrawals', (select count(*) from public.withdrawals where status='pending'));
end $$;