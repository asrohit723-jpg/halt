-- Row Level Security on every table, no exceptions.
-- The app (anon / authenticated roles) gets SELECT only where a policy allows it, plus UPDATE on a few
-- profile columns. Everything else is written by Edge Functions with the service role.

do $$
declare t text;
begin
  foreach t in array array[
    'markets','profiles','spots','spot_private','spot_hours','bookings','booking_private','tags','bags',
    'custody_events','pickup_codes','payments','stripe_events','credit_balances','credit_transactions',
    'ledger_entries','reviews','reports','request_log','ai_runs','plan_cache','rate_events','translations_cache'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- read grants (policies decide which rows)
grant select on public.markets to anon, authenticated;
grant select on public.profiles, public.spots, public.spot_private, public.spot_hours, public.bookings,
  public.booking_private, public.bags, public.custody_events, public.payments, public.credit_balances,
  public.credit_transactions, public.ledger_entries, public.reviews, public.reports to authenticated;
grant update (name, phone, language, display_currency, last_mode) on public.profiles to authenticated;

-- service_role bypasses RLS only when the policy allows; give it a blanket policy on each table.
do $$
declare t text;
begin
  foreach t in array array[
    'markets','profiles','spots','spot_private','spot_hours','bookings','booking_private','tags','bags',
    'custody_events','pickup_codes','payments','stripe_events','credit_balances','credit_transactions',
    'ledger_entries','reviews','reports','request_log','ai_runs','plan_cache','rate_events','translations_cache'
  ] loop
    execute format('create policy service_all on public.%I for all to service_role using (true) with check (true)', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- markets: public reference data
create policy markets_read on public.markets for select to anon, authenticated using (true);

-- ---------------------------------------------------------------- profiles: own row only
create policy profiles_own_read on public.profiles for select to authenticated using (user_id = auth.uid());
create policy profiles_own_update on public.profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------- spots (public data): approved spots, or your own
create policy spots_read on public.spots for select to authenticated
  using (status = 'approved' or owner_id = auth.uid());
create policy spot_hours_read on public.spot_hours for select to authenticated
  using (exists (select 1 from public.spots s where s.id = spot_id and (s.status = 'approved' or s.owner_id = auth.uid())));

-- private spot data: owner, or a traveller with an active booking there
create policy spot_private_read on public.spot_private for select to authenticated
  using (public.is_spot_owner(spot_id) or public.has_active_booking_at(spot_id));

-- ---------------------------------------------------------------- bookings
-- Travellers read their own; hosts read bookings at spots they own. The host-visible personal data is
-- limited to traveller_first_name and collector_name (the plan lives in booking_private).
create policy bookings_traveller_read on public.bookings for select to authenticated using (traveller_id = auth.uid());
create policy bookings_host_read on public.bookings for select to authenticated using (public.is_spot_owner(spot_id));
create policy booking_private_read on public.booking_private for select to authenticated using (traveller_id = auth.uid());

create policy bags_read on public.bags for select to authenticated using (public.can_see_booking(booking_id));
create policy custody_read on public.custody_events for select to authenticated using (public.can_see_booking(booking_id));
-- No update or delete policy exists for custody_events; a trigger also blocks them for every role.

create policy payments_read on public.payments for select to authenticated using (user_id = auth.uid());
create policy credit_balances_read on public.credit_balances for select to authenticated using (user_id = auth.uid());
create policy credit_tx_read on public.credit_transactions for select to authenticated using (user_id = auth.uid());
create policy ledger_host_read on public.ledger_entries for select to authenticated using (host_id = auth.uid() and party = 'host');

-- reviews are public to signed-in users (author id is not exposed by the app)
create policy reviews_read on public.reviews for select to authenticated using (true);
create policy reports_read on public.reports for select to authenticated using (reporter_id = auth.uid());

-- pickup_codes, tags, stripe_events, request_log, ai_runs, plan_cache, rate_events, translations_cache:
-- no policy for anon/authenticated => no access.

-- ---------------------------------------------------------------- realtime (respects RLS)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.bookings, public.bags, public.custody_events, public.spots;
  end if;
end $$;
