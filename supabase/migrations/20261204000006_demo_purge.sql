-- Lets scripts/demo-data.mjs remove demo bookings (and their timeline) between rehearsals.
-- Custody events stay append-only for everything else: the exception is a transaction-local flag that
-- only purge_demo_bookings() sets, and that function is callable by the service role only and only
-- deletes bookings marked is_demo.
create or replace function public.custody_append_only() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' and current_setting('halt.purge_demo', true) = 'on' then
    return old;
  end if;
  raise exception 'HALT:custody_events_are_append_only' using errcode = 'P0001';
end $$;

create or replace function public.purge_demo_bookings(p_ids uuid[]) returns integer
language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  perform set_config('halt.purge_demo', 'on', true);
  delete from public.bookings where id = any(p_ids) and is_demo;
  get diagnostics n = row_count;
  perform set_config('halt.purge_demo', 'off', true);
  return n;
end $$;

revoke all on function public.purge_demo_bookings(uuid[]) from public, anon, authenticated;
grant execute on function public.purge_demo_bookings(uuid[]) to service_role;
