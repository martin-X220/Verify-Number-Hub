ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS sender_name text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS suspended boolean NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS notifications_enabled boolean NOT NULL DEFAULT true;

-- Users may only edit their own safe profile fields (never balance or suspension).
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (full_name, phone, notifications_enabled) ON public.profiles TO authenticated;

-- Deleting an inventory number keeps past orders.
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_number_inventory_id_fkey;
ALTER TABLE public.orders ADD CONSTRAINT orders_number_inventory_id_fkey FOREIGN KEY (number_inventory_id) REFERENCES public.numbers_inventory(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.fail_withdrawal_payout(_id uuid, _error text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare w public.withdrawals; bal numeric;
begin
  select * into w from public.withdrawals where id=_id and status='approved' and coalesce(payout_status,'') <> 'paid' for update;
  if w.id is null then return false; end if;
  update public.withdrawals set status='failed', payout_status='failed', payout_error=left(_error,500) where id=_id;
  update public.platform_balances set amount = amount - w.amount where key='admin';
  update public.profiles set wallet_balance = wallet_balance + w.amount where id=w.user_id returning wallet_balance into bal;
  insert into public.wallet_transactions (user_id, type, amount, balance_after, reference)
    values (w.user_id, 'refund', w.amount, bal, 'WDRFAIL_' || w.id::text) on conflict do nothing;
  return true;
end $$;
REVOKE EXECUTE ON FUNCTION public.fail_withdrawal_payout(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_withdrawal_payout(uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_list_users()
RETURNS TABLE(id uuid, email text, full_name text, phone text, wallet_balance numeric, created_at timestamptz, suspended boolean, numbers_owned bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'FORBIDDEN'; end if;
  return query select p.id, p.email, p.full_name, p.phone, p.wallet_balance, p.created_at, p.suspended,
    (select count(*) from public.orders o where o.user_id=p.id and o.status not in ('refunded','cancelled'))
  from public.profiles p order by p.created_at desc;
end $$;
REVOKE EXECUTE ON FUNCTION public.admin_list_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_support_inbox()
RETURNS TABLE(user_id uuid, name text, email text, last_message text, last_sender text, last_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'FORBIDDEN'; end if;
  return query select distinct on (c.user_id) c.user_id, p.full_name, p.email, c.message, c.sender, c.created_at
  from public.support_chats c left join public.profiles p on p.id=c.user_id
  order by c.user_id, c.created_at desc;
end $$;
REVOKE EXECUTE ON FUNCTION public.admin_support_inbox() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_support_inbox() TO authenticated;