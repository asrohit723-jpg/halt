-- Halt schema. All amounts are integers in minor units (paise, pence). All times are timestamptz (UTC).
-- The app has no direct write access to booking, bag, payment, ledger, custody, code, tag, credit, report
-- or request tables: every change goes through an Edge Function using the service role.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- markets
create table public.markets (
  code text primary key,
  currency text not null,
  first_block_price integer not null,
  first_block_hours integer not null default 2,
  hourly_price integer not null,
  daily_cap integer not null,
  host_min_per_bag integer not null,
  tax_rate numeric(5,4) not null,
  tax_label text not null default 'tax',
  languages text[] not null default '{en}',
  transport_buffers jsonb not null default '{"international_flight":180,"domestic_flight":120,"train":45,"bus":30,"other":15}',
  safety_margin_min integer not null default 15,
  photo_retention_days integer not null default 30,
  stripe_min_charge integer not null default 50,
  credit_packs integer[] not null default '{}',
  valuables_limit integer not null default 1000000,
  claim_limit integer not null default 500000,
  default_timezone text not null default 'UTC',
  id uuid not null default gen_random_uuid() unique,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  name text,
  phone text,
  language text,
  display_currency text,
  stripe_customer_id text,
  last_mode text not null default 'traveller' check (last_mode in ('traveller','host')),
  is_demo boolean not null default false,
  terms_accepted_at timestamptz,
  blocked_reason text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- spots
create table public.spots (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete set null,
  market_code text not null references public.markets(code),
  name text not null check (char_length(name) between 1 and 60),
  type text not null check (type in ('cafe','restaurant','hotel','shop','other')),
  lat_approx double precision not null,
  lng_approx double precision not null,
  landmark text check (landmark is null or char_length(landmark) <= 80),
  timezone text not null,
  capacity integer not null default 10 check (capacity between 1 and 500),
  status text not null default 'pending' check (status in ('pending','approved','suspended')),
  closed_today_date date,
  full_today_date date,
  held_outside_halt integer not null default 0 check (held_outside_halt >= 0),
  held_outside_date date,
  offer_text text check (offer_text is null or char_length(offer_text) <= 80),
  storefront_photo text,
  rating_avg numeric(3,2) not null default 0,
  rating_count integer not null default 0,
  ai_summary text check (ai_summary is null or char_length(ai_summary) <= 90),
  ai_summary_translations jsonb not null default '{}',
  is_featured boolean not null default false,
  is_24h boolean not null default false,
  created_at timestamptz not null default now()
);
create index spots_market_status on public.spots (market_code, status);
create index spots_geo on public.spots (lat_approx, lng_approx);
create index spots_owner on public.spots (owner_id);

create table public.spot_private (
  id uuid primary key default gen_random_uuid(),
  spot_id uuid not null unique references public.spots(id) on delete cascade,
  address text not null,
  lat double precision not null,
  lng double precision not null,
  phone text not null,
  storage_photo text,
  created_at timestamptz not null default now()
);

create table public.spot_hours (
  id uuid primary key default gen_random_uuid(),
  spot_id uuid not null references public.spots(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  opens time not null,
  closes time not null, -- closes <= opens means after midnight; 00:00-00:00 means all day
  created_at timestamptz not null default now()
);
create index spot_hours_spot on public.spot_hours (spot_id);

-- ---------------------------------------------------------------- bookings
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  traveller_id uuid references auth.users(id) on delete set null,
  traveller_first_name text, -- the only personal detail a host sees
  spot_id uuid not null references public.spots(id),
  market_code text not null references public.markets(code),
  booking_code text not null unique,
  bag_count integer not null check (bag_count between 1 and 20),
  drop_at timestamptz not null,
  drop_window_until timestamptz, -- extended by "running late", at most drop_at + 2 h
  collect_by timestamptz not null,
  departure_at timestamptz,
  transport_type text,
  closes_at_snapshot timestamptz,
  handover_until timestamptz,
  status text not null default 'pending_payment' check (status in (
    'pending_payment','reserved','confirmed','checked_in','partially_released','released',
    'overstay','rejected','cancelled','expired','payment_failed')),
  host_response text not null default 'none' check (host_response in ('none','accepted','rejected')),
  checked_in_at timestamptz,
  checkin_completed_at timestamptz,
  last_activity_at timestamptz,
  released_at timestamptz,
  hold_amount integer not null default 0,
  final_amount integer,
  currency text not null,
  credits_used integer not null default 0,
  collector_name text check (collector_name is null or char_length(collector_name) <= 60),
  late_eta timestamptz,
  host_wait_until timestamptz,
  host_wait_reply text check (host_wait_reply is null or host_wait_reply in ('wait','cant_wait')),
  pending_bag_count integer, -- host counted more bags; waits for traveller approval
  flagged boolean not null default false,
  flag_reason text,
  flag_clears_at timestamptz,
  manual_release boolean not null default false,
  release_verified_until timestamptz, -- set by a correct pickup code or a logged ID check
  moved_from_spot_id uuid references public.spots(id),
  expires_at timestamptz, -- pending_payment expiry
  reminders jsonb not null default '{}',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create index bookings_spot_window on public.bookings (spot_id, drop_at, collect_by);
create index bookings_traveller_status on public.bookings (traveller_id, status);
create index bookings_status on public.bookings (status);

-- Traveller-only booking data (the parsed plan). Hosts never read this table.
create table public.booking_private (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  traveller_id uuid references auth.users(id) on delete set null,
  plan_context jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^HT-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'),
  used_by_bag_id uuid,
  created_at timestamptz not null default now()
);

create table public.bags (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  position integer not null,
  tag_code text not null references public.tags(code),
  description text check (description is null or char_length(description) <= 60),
  checkin_photo text,
  checked_in_at timestamptz not null default now(),
  pickup_photo text,
  ai_check jsonb,
  released_at timestamptz,
  amount integer,
  created_at timestamptz not null default now(),
  unique (booking_id, position)
);
create index bags_booking on public.bags (booking_id);
alter table public.tags add constraint tags_bag_fk foreign key (used_by_bag_id) references public.bags(id) on delete set null;

create table public.custody_events (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  bag_id uuid references public.bags(id) on delete set null,
  type text not null,
  actor_id uuid,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index custody_booking on public.custody_events (booking_id, created_at);

create table public.pickup_codes (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  code_hash text not null,
  attempts integer not null default 0,
  invalidated_at timestamptz,
  used_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index pickup_codes_booking on public.pickup_codes (booking_id, created_at desc);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  stripe_checkout_session_id text unique,
  stripe_payment_intent_id text,
  kind text not null check (kind in ('hold','overage','credit_pack')),
  status text not null default 'created',
  held_amount integer not null default 0,
  captured_amount integer not null default 0,
  currency text not null,
  note text,
  created_at timestamptz not null default now()
);
create index payments_booking on public.payments (booking_id);
create index payments_pi on public.payments (stripe_payment_intent_id);

create table public.stripe_events (
  id uuid primary key default gen_random_uuid(),
  event_id text not null unique,
  type text not null,
  processed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.credit_balances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  currency text not null,
  amount integer not null default 0 check (amount >= 0),
  created_at timestamptz not null default now(),
  unique (user_id, currency)
);

create table public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  currency text not null,
  amount integer not null,
  reason text not null,
  booking_id uuid references public.bookings(id) on delete set null,
  stripe_payment_intent_id text,
  created_at timestamptz not null default now()
);
create unique index credit_tx_pi_unique on public.credit_transactions (stripe_payment_intent_id) where reason = 'top_up';

create table public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id) on delete set null,
  host_id uuid references auth.users(id) on delete set null,
  party text not null check (party in ('host','platform','stripe_fee')),
  amount integer not null,
  currency text not null,
  status text not null default 'on_hold' check (status in ('on_hold','available','paid')),
  available_at timestamptz,
  created_at timestamptz not null default now()
);
create index ledger_host on public.ledger_entries (host_id, created_at);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  spot_id uuid not null references public.spots(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  stars smallint not null check (stars between 1 and 5),
  tags text[] not null default '{}',
  comment text check (comment is null or char_length(comment) <= 1000),
  language text,
  stay_minutes integer,
  created_at timestamptz not null default now()
);
create index reviews_spot on public.reviews (spot_id, created_at desc);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  reporter_id uuid references auth.users(id) on delete set null,
  type text not null check (type in ('damaged','missing_item','wrong_bag','host_behaviour','other')),
  description text not null check (char_length(description) <= 2000),
  photos text[] not null default '{}',
  status text not null default 'open' check (status in ('open','resolved')),
  resolution text,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.request_log (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  user_id uuid,
  function text not null,
  response jsonb,
  status integer not null default 200,
  expires_at timestamptz not null default now() + interval '24 hours',
  created_at timestamptz not null default now()
);

create table public.ai_runs (
  id uuid primary key default gen_random_uuid(),
  function text not null,
  provider text,
  model text,
  latency_ms integer,
  outcome text not null check (outcome in ('ok','invalid','timeout','error','fallback_groq','fallback_code','cache')),
  input_hash text,
  created_at timestamptz not null default now()
);

create table public.plan_cache (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  user_id uuid,
  value jsonb not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.rate_events (
  id uuid primary key default gen_random_uuid(),
  bucket text not null,
  created_at timestamptz not null default now()
);
create index rate_events_bucket on public.rate_events (bucket, created_at);

create table public.translations_cache (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  value text not null,
  created_at timestamptz not null default now()
);
