-- Halt for Teams: a company abroad subscribes once (Stripe Checkout in subscription mode, metered
-- USD price on the bag-hours meter). Members store bags without paying each time; each released bag
-- sends a meter event to the team's Stripe Customer, and the company gets one monthly invoice.
-- All writes go through Edge Functions (service role). The app can only read what RLS allows.

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  admin_user_id uuid not null references auth.users(id) on delete cascade,
  stripe_customer_id text,
  stripe_subscription_id text unique,
  status text not null default 'pending' check (status in ('pending', 'active', 'past_due', 'canceled')),
  invite_code text not null unique check (invite_code ~ '^[A-Z2-9]{8}$'),
  monthly_cap_bag_hours integer not null default 200 check (monthly_cap_bag_hours > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
-- One team per person keeps "Bill my company" unambiguous.
create unique index if not exists team_members_one_team on public.team_members (user_id);

alter table public.bookings
  add column if not exists billed_to_team_id uuid references public.teams(id) on delete set null,
  add column if not exists team_bag_hours numeric; -- sent to the team's meter at release
create index if not exists bookings_team_idx on public.bookings (billed_to_team_id, released_at) where billed_to_team_id is not null;

-- ---------------------------------------------------------------- access
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
revoke all on table public.teams, public.team_members from anon, authenticated;
grant all on table public.teams, public.team_members to service_role;

-- Members (and the admin) see the team's name and status only. Stripe IDs and the invite code are
-- not granted; the admin gets them from the team_status function.
grant select (id, name, status, admin_user_id) on public.teams to authenticated;
grant select on public.team_members to authenticated;

create or replace function public.is_team_member(p_team uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.team_members where team_id = p_team and user_id = auth.uid());
$$;
revoke all on function public.is_team_member(uuid) from public, anon;
grant execute on function public.is_team_member(uuid) to authenticated;

drop policy if exists teams_read on public.teams;
create policy teams_read on public.teams for select to authenticated
  using (admin_user_id = auth.uid() or public.is_team_member(id));

drop policy if exists team_members_read on public.team_members;
create policy team_members_read on public.team_members for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.teams t where t.id = team_id and t.admin_user_id = auth.uid()));
