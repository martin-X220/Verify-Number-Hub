
create type public.app_role as enum ('admin','user');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  wallet_balance numeric not null default 0 check (wallet_balance >= 0),
  created_at timestamptz not null default now()
);
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role app_role)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;

create policy "own roles" on public.user_roles for select to authenticated using (user_id = auth.uid());
create policy "own profile read" on public.profiles for select to authenticated using (id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "own profile update" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create table public.numbers_inventory (
  id uuid primary key default gen_random_uuid(),
  phone_number text unique not null,
  country_code text not null,
  platform text not null,
  price numeric not null check (price >= 0),
  status text not null default 'available' check (status in ('available','locked','sold','expired')),
  locked_by_user_id uuid,
  locked_at timestamptz,
  sold_to_user_id uuid,
  purchased_at timestamptz,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.numbers_inventory to authenticated;
grant all on public.numbers_inventory to service_role;
alter table public.numbers_inventory enable row level security;
create policy "admin all numbers" on public.numbers_inventory for all to authenticated
  using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "owner sees bought numbers" on public.numbers_inventory for select to authenticated
  using (sold_to_user_id = auth.uid());

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  number_inventory_id uuid references public.numbers_inventory(id),
  phone_number text not null,
  platform text not null,
  country_code text not null,
  amount_paid numeric not null,
  status text not null default 'active' check (status in ('active','completed','refunded','expired')),
  otp_code text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '20 minutes'
);
grant select on public.orders to authenticated;
grant all on public.orders to service_role;
alter table public.orders enable row level security;
create policy "own orders" on public.orders for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));
alter table public.orders replica identity full;
alter publication supabase_realtime add table public.orders;

create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  type text not null check (type in ('deposit','purchase','refund','withdrawal')),
  amount numeric not null,
  balance_after numeric not null,
  reference text unique not null,
  created_at timestamptz not null default now()
);
grant select on public.wallet_transactions to authenticated;
grant all on public.wallet_transactions to service_role;
alter table public.wallet_transactions enable row level security;
create policy "own txns" on public.wallet_transactions for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));

create table public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  amount numeric not null check (amount > 0),
  bank_name text not null,
  account_number text not null,
  account_name text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_at timestamptz not null default now()
);
grant select on public.withdrawals to authenticated;
grant all on public.withdrawals to service_role;
alter table public.withdrawals enable row level security;
create policy "own withdrawals" on public.withdrawals for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));

create table public.support_chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  message text not null check (length(message) between 1 and 2000),
  sender text not null check (sender in ('user','admin')),
  created_at timestamptz not null default now()
);
grant select, insert on public.support_chats to authenticated;
grant all on public.support_chats to service_role;
alter table public.support_chats enable row level security;
create policy "own chats read" on public.support_chats for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "user sends own" on public.support_chats for insert to authenticated
  with check (user_id = auth.uid() and sender = 'user');
create policy "admin replies" on public.support_chats for insert to authenticated
  with check (sender = 'admin' and public.has_role(auth.uid(),'admin'));
alter publication supabase_realtime add table public.support_chats;

-- signup trigger
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'));
  insert into public.user_roles (user_id, role) values (new.id, 'user');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- auto unlock
create or replace function public.release_stale_locks() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.numbers_inventory set status='available', locked_by_user_id=null, locked_at=null
   where status='locked' and locked_at < now() - interval '15 minutes';
  get diagnostics n = row_count;
  return n;
end $$;

-- public store listing (masked)
create or replace function public.list_available_numbers(_platform text default null, _country text default null)
returns table (id uuid, masked_number text, country_code text, platform text, price numeric)
language plpgsql security definer set search_path = public as $$
begin
  perform public.release_stale_locks();
  return query
  select n.id,
    case when length(n.phone_number) > 8
      then left(n.phone_number, 6) || '** *** ' || right(n.phone_number, 4)
      else '*** ' || right(n.phone_number, 2) end,
    n.country_code, n.platform, n.price
  from public.numbers_inventory n
  where n.status = 'available'
    and (_platform is null or n.platform = _platform)
    and (_country is null or n.country_code = _country)
  order by n.price asc, n.created_at desc;
end $$;

-- buy with anti double sale
create or replace function public.buy_number(_number_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); num public.numbers_inventory; bal numeric; oid uuid;
begin
  if uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  perform public.release_stale_locks();
  update public.numbers_inventory set status='locked', locked_by_user_id=uid, locked_at=now()
    where id=_number_id and status='available' returning * into num;
  if num.id is null then raise exception 'NUMBER_TAKEN'; end if;
  select wallet_balance into bal from public.profiles where id=uid for update;
  if bal is null or bal < num.price then raise exception 'INSUFFICIENT_FUNDS'; end if;
  update public.profiles set wallet_balance = wallet_balance - num.price where id=uid returning wallet_balance into bal;
  insert into public.orders (user_id, number_inventory_id, phone_number, platform, country_code, amount_paid, status)
    values (uid, num.id, num.phone_number, num.platform, num.country_code, num.price, 'active') returning id into oid;
  insert into public.wallet_transactions (user_id, type, amount, balance_after, reference)
    values (uid, 'purchase', num.price, bal, 'PUR_' || oid::text);
  update public.numbers_inventory set status='sold', sold_to_user_id=uid, purchased_at=now() where id=num.id;
  return oid;
end $$;

create or replace function public._refund_order(_order_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders; bal numeric;
begin
  select * into o from public.orders where id=_order_id for update;
  if o.id is null or o.status not in ('active','expired') then raise exception 'ORDER_NOT_REFUNDABLE'; end if;
  update public.orders set status='refunded' where id=o.id;
  update public.profiles set wallet_balance = wallet_balance + o.amount_paid where id=o.user_id returning wallet_balance into bal;
  insert into public.wallet_transactions (user_id, type, amount, balance_after, reference)
    values (o.user_id, 'refund', o.amount_paid, bal, 'REF_' || o.id::text);
  update public.numbers_inventory set status='expired' where id=o.number_inventory_id;
end $$;
revoke execute on function public._refund_order(uuid) from public, anon, authenticated;

create or replace function public.cancel_order(_order_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  select * into o from public.orders where id=_order_id;
  if o.id is null or o.user_id <> auth.uid() then raise exception 'NOT_FOUND'; end if;
  if o.otp_code is not null then raise exception 'OTP_ALREADY_RECEIVED'; end if;
  if o.created_at > now() - interval '10 minutes' then raise exception 'TOO_EARLY'; end if;
  perform public._refund_order(o.id);
end $$;

create or replace function public.complete_order(_order_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.orders set status='completed' where id=_order_id and user_id=auth.uid() and status='active';
  if not found then raise exception 'NOT_FOUND'; end if;
end $$;

create or replace function public.admin_refund_order(_order_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'FORBIDDEN'; end if;
  perform public._refund_order(_order_id);
end $$;

create or replace function public.admin_set_otp(_order_id uuid, _otp text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'FORBIDDEN'; end if;
  update public.orders set otp_code=_otp where id=_order_id and status='active';
end $$;

create or replace function public.request_withdrawal(_amount numeric, _bank text, _acct text, _name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); bal numeric; wid uuid;
begin
  if uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if _amount is null or _amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  if _acct !~ '^[0-9]{10}$' then raise exception 'INVALID_ACCOUNT'; end if;
  select wallet_balance into bal from public.profiles where id=uid for update;
  if bal < _amount then raise exception 'INSUFFICIENT_FUNDS'; end if;
  update public.profiles set wallet_balance = wallet_balance - _amount where id=uid returning wallet_balance into bal;
  insert into public.withdrawals (user_id, amount, bank_name, account_number, account_name)
    values (uid, _amount, trim(_bank), _acct, trim(_name)) returning id into wid;
  insert into public.wallet_transactions (user_id, type, amount, balance_after, reference)
    values (uid, 'withdrawal', _amount, bal, 'WDR_' || wid::text);
  return wid;
end $$;

create or replace function public.admin_review_withdrawal(_id uuid, _approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare w public.withdrawals; bal numeric;
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'FORBIDDEN'; end if;
  select * into w from public.withdrawals where id=_id and status='pending' for update;
  if w.id is null then raise exception 'NOT_PENDING'; end if;
  if _approve then
    update public.withdrawals set status='approved' where id=_id;
  else
    update public.withdrawals set status='rejected' where id=_id;
    update public.profiles set wallet_balance = wallet_balance + w.amount where id=w.user_id returning wallet_balance into bal;
    insert into public.wallet_transactions (user_id, type, amount, balance_after, reference)
      values (w.user_id, 'refund', w.amount, bal, 'WDRREF_' || w.id::text);
  end if;
end $$;

create or replace function public.admin_stats() returns json
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'FORBIDDEN'; end if;
  return json_build_object(
    'total_users', (select count(*) from public.profiles),
    'total_revenue', (select coalesce(sum(amount_paid),0) from public.orders where status in ('active','completed')),
    'available_numbers', (select count(*) from public.numbers_inventory where status='available'),
    'pending_withdrawals', (select count(*) from public.withdrawals where status='pending'));
end $$;

-- deposit credit: server (service role) only, idempotent on reference
create or replace function public.credit_deposit(_user_id uuid, _amount numeric, _reference text) returns boolean
language plpgsql security definer set search_path = public as $$
declare bal numeric;
begin
  if exists (select 1 from public.wallet_transactions where reference=_reference) then return false; end if;
  update public.profiles set wallet_balance = wallet_balance + _amount where id=_user_id returning wallet_balance into bal;
  if bal is null then raise exception 'NO_PROFILE'; end if;
  insert into public.wallet_transactions (user_id, type, amount, balance_after, reference)
    values (_user_id, 'deposit', _amount, bal, _reference);
  return true;
end $$;
revoke execute on function public.credit_deposit(uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.credit_deposit(uuid, numeric, text) to service_role;
revoke execute on function public.release_stale_locks() from anon;

insert into public.numbers_inventory (phone_number, country_code, platform, price) values
 ('+2348031234567','NG','WhatsApp',1500),('+2348059876543','NG','Telegram',1200),('+2347012345678','NG','Instagram',1000),
 ('+14155550123','US','WhatsApp',3500),('+14155550188','US','Gmail',2500),('+447700900123','GB','TikTok',2800),
 ('+447700900456','GB','Facebook',2200),('+919876543210','IN','Twitter',900),('+233241234567','GH','WhatsApp',1300),
 ('+254712345678','KE','Telegram',1100),('+2348091112233','NG','TikTok',1100),('+14155550999','US','Instagram',3000);
