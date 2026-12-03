create table public.pending_deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  reference text unique not null,
  amount numeric not null check (amount > 0),
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

grant select on public.pending_deposits to authenticated;
grant all on public.pending_deposits to service_role;
alter table public.pending_deposits enable row level security;

create policy "users read own pending deposits" on public.pending_deposits
  for select to authenticated using (user_id = auth.uid());
