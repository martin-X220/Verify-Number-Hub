CREATE OR REPLACE FUNCTION public.admin_ledger_withdrawal(_amount numeric, _reference text, _reverse boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare bal numeric;
begin
  if _amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  if not _reverse then
    select amount into bal from public.platform_balances where key='admin' for update;
    if coalesce(bal,0) < _amount then raise exception 'INSUFFICIENT_ADMIN_BALANCE'; end if;
    perform public._admin_ledger_post('admin_withdrawal', -_amount, _reference, null);
  else
    perform public._admin_ledger_post('admin_withdrawal_reversal', _amount, _reference || '_REV', null);
  end if;
end $$;
REVOKE EXECUTE ON FUNCTION public.admin_ledger_withdrawal(numeric, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_ledger_withdrawal(numeric, text, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_balance_breakdown()
RETURNS json LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'FORBIDDEN'; end if;
  return json_build_object(
    'sales', (select coalesce(sum(amount),0) from public.admin_ledger where type in ('sale','sale_refund')),
    'deposits', (select coalesce(sum(amount),0) from public.wallet_transactions where type='deposit'),
    'user_withdrawals', (select coalesce(sum(amount),0) from public.withdrawals where status='approved'),
    'admin_withdrawals', (select coalesce(-sum(amount),0) from public.admin_ledger where type in ('admin_withdrawal','admin_withdrawal_reversal')));
end $$;
REVOKE EXECUTE ON FUNCTION public.admin_balance_breakdown() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_balance_breakdown() TO authenticated;