-- Core database functions: profile creation, state machine, append-only custody,
-- opening hours (with midnight spill), slot counting and the atomic reservation.

-- ---------------------------------------------------------------- new user -> profile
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
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- booking state machine
create or replace function public.booking_transition_allowed(f text, t text) returns boolean
language sql immutable as $$
  select (f, t) in (
    ('pending_payment','reserved'), ('pending_payment','cancelled'), ('pending_payment','expired'),
    ('reserved','confirmed'), ('reserved','checked_in'), ('reserved','rejected'), ('reserved','cancelled'), ('reserved','expired'),
    ('confirmed','checked_in'), ('confirmed','cancelled'), ('confirmed','expired'), ('confirmed','rejected'),
    ('checked_in','partially_released'), ('checked_in','released'), ('checked_in','overstay'), ('checked_in','payment_failed'),
    ('partially_released','released'), ('partially_released','overstay'), ('partially_released','payment_failed'),
    ('overstay','released'), ('overstay','payment_failed'),
    ('payment_failed','released')
  );
$$;

create or replace function public.enforce_booking_transition() returns trigger
language plpgsql as $$
begin
  if new.status is distinct from old.status
     and not public.booking_transition_allowed(old.status, new.status)
     and not (old.status = 'rejected' and new.status = 'reserved' and current_setting('halt.allow_move', true) = 'on') then
    raise exception 'HALT:invalid_transition % -> %', old.status, new.status using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger bookings_state_machine before update of status on public.bookings
  for each row execute function public.enforce_booking_transition();

/** Moves a booking to a new status; any transition not in the table is rejected. */
create or replace function public.booking_transition(p_booking uuid, p_to text) returns public.bookings
language plpgsql security definer set search_path = public as $$
declare b public.bookings;
begin
  update public.bookings set status = p_to where id = p_booking returning * into b;
  if b.id is null then raise exception 'HALT:not_found' using errcode = 'P0001'; end if;
  return b;
end $$;

-- ---------------------------------------------------------------- custody events are append-only
create or replace function public.custody_append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'HALT:custody_events_are_append_only' using errcode = 'P0001';
end $$;

create trigger custody_no_update before update or delete on public.custody_events
  for each row execute function public.custody_append_only();

-- ---------------------------------------------------------------- opening hours
/**
 * True if the spot is open continuously for the whole of [p_from, p_to].
 * Hours are per weekday in the spot's time zone; closes <= opens spills past midnight.
 */
create or replace function public.spot_open_throughout(p_spot uuid, p_from timestamptz, p_to timestamptz)
returns boolean language plpgsql stable set search_path = public as $$
declare
  s public.spots;
  r record;
  cur timestamptz := p_from;
begin
  select * into s from public.spots where id = p_spot;
  if s.id is null then return false; end if;
  if s.is_24h then return true; end if;
  for r in
    with days as (
      select generate_series(
        (p_from at time zone s.timezone)::date - 1,
        (p_to at time zone s.timezone)::date + 1,
        interval '1 day')::date as d
    )
    select ((d + h.opens) at time zone s.timezone) as st,
           ((case when h.closes <= h.opens then (d + 1) + h.closes else d + h.closes end) at time zone s.timezone) as en
    from days join public.spot_hours h on h.spot_id = p_spot and h.weekday = extract(dow from d)::int
    order by 1
  loop
    if r.st <= cur and r.en > cur then cur := r.en; end if;
    if cur >= p_to and cur > p_from then return true; end if;
  end loop;
  return false;
end $$;

/** End of the open interval containing p_at, or null (closed, or 24/7). */
create or replace function public.spot_closing_after(p_spot uuid, p_at timestamptz)
returns timestamptz language plpgsql stable set search_path = public as $$
declare
  s public.spots;
  r record;
  cur timestamptz := null;
begin
  select * into s from public.spots where id = p_spot;
  if s.id is null or s.is_24h then return null; end if;
  for r in
    with days as (
      select generate_series((p_at at time zone s.timezone)::date - 1, (p_at at time zone s.timezone)::date + 7, interval '1 day')::date as d
    )
    select ((d + h.opens) at time zone s.timezone) as st,
           ((case when h.closes <= h.opens then (d + 1) + h.closes else d + h.closes end) at time zone s.timezone) as en
    from days join public.spot_hours h on h.spot_id = p_spot and h.weekday = extract(dow from d)::int
    order by 1
  loop
    if cur is null then
      if r.st <= p_at and r.en > p_at then cur := r.en; end if;
    elsif r.st <= cur and r.en > cur then
      cur := r.en;
    end if;
  end loop;
  return cur;
end $$;

-- ---------------------------------------------------------------- slots
create or replace function public.spot_free_slots(p_spot uuid, p_from timestamptz, p_to timestamptz, p_exclude uuid default null)
returns integer language sql stable set search_path = public as $$
  select greatest(0,
    s.capacity
    - case when s.held_outside_date = (p_from at time zone s.timezone)::date then s.held_outside_halt else 0 end
    - coalesce((
        select sum(b.bag_count - coalesce((select count(*) from public.bags g where g.booking_id = b.id and g.released_at is not null), 0))
        from public.bookings b
        where b.spot_id = s.id
          and (p_exclude is null or b.id <> p_exclude)
          and b.status in ('pending_payment','reserved','confirmed','checked_in','partially_released','overstay')
          and b.drop_at < p_to
          and (case when b.status in ('checked_in','partially_released','overstay') then 'infinity'::timestamptz
                    else greatest(b.collect_by, coalesce(b.handover_until, b.collect_by)) end) > p_from
      ), 0)
  )::int
  from public.spots s where s.id = p_spot;
$$;

-- ---------------------------------------------------------------- booking codes
create or replace function public.new_booking_code() returns text
language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
  bytes bytea;
begin
  loop
    bytes := gen_random_bytes(6);
    code := '';
    for i in 0..5 loop
      code := code || substr(alphabet, (get_byte(bytes, i) % 31) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.bookings where booking_code = code);
  end loop;
  return code;
end $$;

-- ---------------------------------------------------------------- atomic reservation
/**
 * Locks the spot row, re-checks the hard filters and inserts a pending_payment booking.
 * Two travellers can never take the same last slots.
 */
create or replace function public.reserve_booking(
  p_traveller uuid,
  p_spot uuid,
  p_bags integer,
  p_drop timestamptz,
  p_collect timestamptz,
  p_slack_min integer,
  p_departure timestamptz,
  p_transport text,
  p_hold integer,
  p_plan jsonb,
  p_first_name text,
  p_is_demo boolean default false
) returns public.bookings
language plpgsql security definer set search_path = public as $$
declare
  s public.spots;
  b public.bookings;
  local_day date;
begin
  select * into s from public.spots where id = p_spot for update;
  if s.id is null or s.status <> 'approved' then raise exception 'HALT:spot_unavailable' using errcode = 'P0001'; end if;
  if p_collect <= p_drop then raise exception 'HALT:bad_window' using errcode = 'P0001'; end if;
  local_day := (p_drop at time zone s.timezone)::date;
  if s.closed_today_date = local_day then raise exception 'HALT:closed_today' using errcode = 'P0001'; end if;
  if s.full_today_date = local_day then raise exception 'HALT:full_today' using errcode = 'P0001'; end if;
  if not public.spot_open_throughout(p_spot, p_drop, p_collect + make_interval(mins => p_slack_min)) then
    raise exception 'HALT:closes_before_pickup' using errcode = 'P0001';
  end if;
  if public.spot_free_slots(p_spot, p_drop, p_collect) < p_bags then
    raise exception 'HALT:no_slots' using errcode = 'P0001';
  end if;
  if (select count(*) from public.bookings where traveller_id = p_traveller and status = 'pending_payment' and expires_at > now()) >= 3 then
    raise exception 'HALT:too_many_pending' using errcode = 'P0001';
  end if;
  insert into public.bookings (
    traveller_id, traveller_first_name, spot_id, market_code, booking_code, bag_count, drop_at, collect_by,
    departure_at, transport_type, closes_at_snapshot, status, hold_amount, currency, expires_at, is_demo
  ) values (
    p_traveller, p_first_name, p_spot, s.market_code, public.new_booking_code(), p_bags, p_drop, p_collect,
    p_departure, p_transport, public.spot_closing_after(p_spot, p_drop), 'pending_payment', p_hold,
    (select currency from public.markets where code = s.market_code), now() + interval '10 minutes', p_is_demo
  ) returning * into b;
  insert into public.booking_private (booking_id, traveller_id, plan_context) values (b.id, p_traveller, coalesce(p_plan, '{}'));
  insert into public.custody_events (booking_id, type, actor_id, detail) values (b.id, 'booked', p_traveller, jsonb_build_object('bags', p_bags));
  return b;
end $$;

/** Moves a not-yet-checked-in booking to another spot, keeping the same hold. */
create or replace function public.move_booking_to(p_booking uuid, p_spot uuid, p_collect timestamptz, p_slack_min integer)
returns public.bookings
language plpgsql security definer set search_path = public as $$
declare
  b public.bookings;
  s public.spots;
begin
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null then raise exception 'HALT:not_found' using errcode = 'P0001'; end if;
  if b.status not in ('reserved','confirmed','rejected') then raise exception 'HALT:not_movable' using errcode = 'P0001'; end if;
  select * into s from public.spots where id = p_spot for update;
  if s.id is null or s.status <> 'approved' or s.market_code <> b.market_code then raise exception 'HALT:spot_unavailable' using errcode = 'P0001'; end if;
  if s.closed_today_date = (b.drop_at at time zone s.timezone)::date or s.full_today_date = (b.drop_at at time zone s.timezone)::date then
    raise exception 'HALT:spot_unavailable' using errcode = 'P0001';
  end if;
  if not public.spot_open_throughout(p_spot, b.drop_at, p_collect + make_interval(mins => p_slack_min)) then
    raise exception 'HALT:closes_before_pickup' using errcode = 'P0001';
  end if;
  if public.spot_free_slots(p_spot, b.drop_at, p_collect, b.id) < b.bag_count then
    raise exception 'HALT:no_slots' using errcode = 'P0001';
  end if;
  -- A rejected booking is revived as reserved at the new spot. This bypasses the forward-only rule on purpose,
  -- in one place, because a move is a new reservation that reuses the same hold.
  perform set_config('halt.allow_move', 'on', true);
  update public.bookings set
    moved_from_spot_id = spot_id, spot_id = p_spot, collect_by = p_collect, status = 'reserved', host_response = 'none',
    closes_at_snapshot = public.spot_closing_after(p_spot, b.drop_at), handover_until = null
  where id = p_booking returning * into b;
  perform set_config('halt.allow_move', 'off', true);
  insert into public.custody_events (booking_id, type, actor_id, detail)
    values (b.id, 'moved', b.traveller_id, jsonb_build_object('to_spot', p_spot));
  return b;
end $$;

-- ---------------------------------------------------------------- RLS helpers (security definer avoids policy recursion)
create or replace function public.is_spot_owner(p_spot uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.spots where id = p_spot and owner_id = auth.uid());
$$;

create or replace function public.can_see_booking(p_booking uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.bookings b join public.spots s on s.id = b.spot_id
    where b.id = p_booking and (b.traveller_id = auth.uid() or s.owner_id = auth.uid())
  );
$$;

create or replace function public.has_active_booking_at(p_spot uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.bookings
    where spot_id = p_spot and traveller_id = auth.uid()
      and status in ('reserved','confirmed','checked_in','partially_released','overstay','payment_failed')
  );
$$;

-- ---------------------------------------------------------------- credits (atomic)
create or replace function public.credit_add(p_user uuid, p_currency text, p_amount integer, p_reason text, p_booking uuid, p_pi text)
returns integer language plpgsql security definer set search_path = public as $$
declare bal integer;
begin
  insert into public.credit_transactions (user_id, currency, amount, reason, booking_id, stripe_payment_intent_id)
    values (p_user, p_currency, p_amount, p_reason, p_booking, p_pi);
  insert into public.credit_balances (user_id, currency, amount) values (p_user, p_currency, greatest(0, p_amount))
  on conflict (user_id, currency) do update set amount = public.credit_balances.amount + p_amount
  returning amount into bal;
  return bal;
end $$;

-- ---------------------------------------------------------------- rate limiting
/** Records a hit and returns true if the bucket is still under its limit in the window. */
create or replace function public.rate_hit(p_bucket text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  select count(*) into n from public.rate_events where bucket = p_bucket and created_at > now() - make_interval(secs => p_window_seconds);
  if n >= p_limit then return false; end if;
  insert into public.rate_events (bucket) values (p_bucket);
  return true;
end $$;

-- ---------------------------------------------------------------- review aggregates and Featured badge
/**
 * Featured: rating above 4.5, at least 20 reviews from released bookings of at least 1 hour,
 * and fewer than 10% of reviews carry closed_early or refused_bag.
 */
create or replace function public.refresh_spot_rating(p_spot uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  avg_ numeric; cnt integer; qualifying integer; bad integer;
begin
  select coalesce(avg(stars), 0), count(*),
         count(*) filter (where coalesce(stay_minutes, 0) >= 60),
         count(*) filter (where tags && array['closed_early','refused_bag'])
    into avg_, cnt, qualifying, bad
  from public.reviews where spot_id = p_spot;
  update public.spots set
    rating_avg = round(avg_, 2),
    rating_count = cnt,
    is_featured = (avg_ > 4.5 and qualifying >= 20 and cnt > 0 and bad::numeric / cnt < 0.10)
  where id = p_spot;
end $$;

-- Only the service role (Edge Functions) may run the privileged functions.
revoke execute on function public.booking_transition(uuid, text) from public, anon, authenticated;
revoke execute on function public.reserve_booking(uuid, uuid, integer, timestamptz, timestamptz, integer, timestamptz, text, integer, jsonb, text, boolean) from public, anon, authenticated;
revoke execute on function public.move_booking_to(uuid, uuid, timestamptz, integer) from public, anon, authenticated;
revoke execute on function public.credit_add(uuid, text, integer, text, uuid, text) from public, anon, authenticated;
revoke execute on function public.rate_hit(text, integer, integer) from public, anon, authenticated;
revoke execute on function public.refresh_spot_rating(uuid) from public, anon, authenticated;
revoke execute on function public.new_booking_code() from public, anon, authenticated;

grant execute on function public.booking_transition(uuid, text) to service_role;
grant execute on function public.reserve_booking(uuid, uuid, integer, timestamptz, timestamptz, integer, timestamptz, text, integer, jsonb, text, boolean) to service_role;
grant execute on function public.move_booking_to(uuid, uuid, timestamptz, integer) to service_role;
grant execute on function public.credit_add(uuid, text, integer, text, uuid, text) to service_role;
grant execute on function public.rate_hit(text, integer, integer) to service_role;
grant execute on function public.refresh_spot_rating(uuid) to service_role;
grant execute on function public.new_booking_code() to service_role;
