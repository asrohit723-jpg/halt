-- Fixes found in the pre-demo review. Idempotent.

-- 1. A signed-in account that is not the demo account could not read the spot of its OWN booking when that
--    spot is a demo listing (a guest sees demo spots, signs up, books one). The bookings -> spots join then
--    came back null and the booking screen broke. A traveller can always read spots they have booked at.
--    Security definer helper avoids policy recursion (bookings policies call is_spot_owner on spots).
create or replace function public.has_booking_at(p_spot uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bookings where spot_id = p_spot and traveller_id = auth.uid());
$$;
revoke all on function public.has_booking_at(uuid) from public, anon;
grant execute on function public.has_booking_at(uuid) to authenticated;

drop policy if exists spots_read on public.spots;
create policy spots_read on public.spots for select to authenticated
  using (
    (status = 'approved' and (not is_demo or public.sees_demo()))
    or owner_id = auth.uid()
    or public.has_booking_at(id)
  );

-- 2. Messages: nothing but select/insert for signed-in users, nothing for anon (RLS already blocks the rest;
--    this removes the default Supabase grants as well).
revoke all on public.messages from anon;
revoke update, delete, truncate, references, trigger on public.messages from authenticated;
grant select, insert on public.messages to authenticated;
