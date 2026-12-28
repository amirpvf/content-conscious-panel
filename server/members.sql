-- Who may open the panel. Signing in is not enough: without a row here, nothing is shown.
create table public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'viewer')),
  created_at timestamptz not null default now()
);

alter table public.members enable row level security;
revoke all on public.members from anon, authenticated;
grant select on public.members to authenticated;

create policy "members read their own row" on public.members
  for select to authenticated
  using ((select auth.uid()) = user_id);
