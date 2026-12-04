-- Halt Coins wallet.
-- Coins are reward points: travellers earn 5 % back in coins on what they pay by card, get 50 on sign-up,
-- and can buy more through Stripe. A traveller may choose to pay a booking with coins; paying by card
-- through Stripe stays the default. Coins live in credit_balances / credit_transactions under the
-- pseudo-currency 'HLC'. One coin is worth markets.coin_value minor units (₹1 in India, 1p in the UK).

alter table public.markets add column if not exists coin_value integer not null default 100 check (coin_value > 0);
update public.markets set coin_value = 1 where currency = 'GBP';
-- Coin packs, priced in the market currency: 100 / 500 (+5 % bonus) / 1000 (+10 % bonus) coins.
update public.markets set credit_packs = '{10000,50000,100000}' where currency = 'INR';
update public.markets set credit_packs = '{100,500,1000}' where currency = 'GBP';

alter table public.bookings
  add column if not exists use_coins boolean not null default false,  -- the traveller chose to pay with coins
  add column if not exists coins_held integer not null default 0 check (coins_held >= 0), -- taken at booking, settled at pickup
  add column if not exists coins_used integer not null default 0,
  add column if not exists coins_earned integer not null default 0;

-- One reward per booking.
create unique index if not exists credit_tx_reward_unique on public.credit_transactions (booking_id) where reason = 'reward';

-- Old money credits (INR / GBP) become coins at the market rate.
do $$
declare r record;
begin
  for r in
    select cb.user_id, cb.currency, cb.amount, m.coin_value
    from public.credit_balances cb
    join (select distinct on (currency) currency, coin_value from public.markets order by currency) m on m.currency = cb.currency
    where cb.amount > 0
  loop
    perform public.credit_add(r.user_id, r.currency, -r.amount, 'converted_to_coins', null, null);
    perform public.credit_add(r.user_id, 'HLC', r.amount / r.coin_value, 'converted_to_coins', null, null);
  end loop;
end $$;

-- ---------------------------------------------------------------- welcome coins
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, name, language, terms_accepted_at, is_demo)
  values (
    new.id,
    nullif(split_part(coalesce(new.raw_user_meta_data->>'name', ''), ' ', 1), ''),
    new.raw_user_meta_data->>'language',
    case when (new.raw_user_meta_data->>'terms_accepted')::boolean then now() end,
    coalesce((new.raw_app_meta_data->>'is_demo')::boolean, false)
  )
  on conflict (user_id) do nothing;
  if not coalesce((new.raw_app_meta_data->>'is_demo')::boolean, false) then
    perform public.credit_add(new.id, 'HLC', 50, 'welcome', null, null);
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- booking coins (atomic)
/** Takes p_coins from the traveller's wallet for a booking paid with coins. Safe to call twice. */
create or replace function public.hold_booking_coins(p_booking uuid, p_coins integer) returns integer
language plpgsql security definer set search_path = public as $$
declare
  b public.bookings;
  bal integer;
begin
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null then raise exception 'HALT:not_found' using errcode = 'P0001'; end if;
  if b.coins_held > 0 then return b.coins_held; end if;
  if p_coins <= 0 then raise exception 'HALT:bad_amount' using errcode = 'P0001'; end if;
  select amount into bal from public.credit_balances where user_id = b.traveller_id and currency = 'HLC' for update;
  if coalesce(bal, 0) < p_coins then raise exception 'HALT:not_enough_coins' using errcode = 'P0001'; end if;
  perform public.credit_add(b.traveller_id, 'HLC', -p_coins, 'booking_hold', p_booking, null);
  update public.bookings set coins_held = p_coins, use_coins = true where id = p_booking;
  return p_coins;
end $$;

/** Gives held coins back (cancel, reject, expiry, no-show). Safe to call twice. */
create or replace function public.refund_booking_coins(p_booking uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare b public.bookings;
begin
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null or b.coins_held = 0 then return 0; end if;
  perform public.credit_add(b.traveller_id, 'HLC', b.coins_held, 'hold_refund', p_booking, null);
  update public.bookings set coins_held = 0, use_coins = false where id = p_booking;
  return b.coins_held;
end $$;

/**
 * At pickup: pays up to p_need coins from the held coins plus the wallet, and returns the unused
 * part of the hold. Returns the coins used. Safe to call twice (the second call returns the same number).
 */
create or replace function public.settle_booking_coins(p_booking uuid, p_need integer) returns integer
language plpgsql security definer set search_path = public as $$
declare
  b public.bookings;
  bal integer;
  used integer;
begin
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null then raise exception 'HALT:not_found' using errcode = 'P0001'; end if;
  if not b.use_coins then return b.coins_used; end if;
  select amount into bal from public.credit_balances where user_id = b.traveller_id and currency = 'HLC' for update;
  used := least(b.coins_held + coalesce(bal, 0), greatest(0, p_need));
  if used < b.coins_held then
    perform public.credit_add(b.traveller_id, 'HLC', b.coins_held - used, 'hold_refund', p_booking, null);
  elsif used > b.coins_held then
    perform public.credit_add(b.traveller_id, 'HLC', b.coins_held - used, 'booking', p_booking, null);
  end if;
  update public.bookings set coins_held = 0, coins_used = used, use_coins = false where id = p_booking;
  return used;
end $$;

/** 5 % back in coins on the card part of a stay. One reward per booking. */
create or replace function public.reward_booking_coins(p_booking uuid, p_coins integer) returns integer
language plpgsql security definer set search_path = public as $$
declare b public.bookings;
begin
  if p_coins <= 0 then return 0; end if;
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null or b.traveller_id is null or b.coins_earned > 0 then return coalesce(b.coins_earned, 0); end if;
  perform public.credit_add(b.traveller_id, 'HLC', p_coins, 'reward', p_booking, null);
  update public.bookings set coins_earned = p_coins where id = p_booking;
  return p_coins;
end $$;

revoke execute on function public.hold_booking_coins(uuid, integer) from public, anon, authenticated;
revoke execute on function public.refund_booking_coins(uuid) from public, anon, authenticated;
revoke execute on function public.settle_booking_coins(uuid, integer) from public, anon, authenticated;
revoke execute on function public.reward_booking_coins(uuid, integer) from public, anon, authenticated;
grant execute on function public.hold_booking_coins(uuid, integer) to service_role;
grant execute on function public.refund_booking_coins(uuid) to service_role;
grant execute on function public.settle_booking_coins(uuid, integer) to service_role;
grant execute on function public.reward_booking_coins(uuid, integer) to service_role;
