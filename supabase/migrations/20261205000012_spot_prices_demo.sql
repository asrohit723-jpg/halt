-- 1. Hosts set their own price. A spot's price for the first block (per bag) replaces the market's;
--    the extra-hour rate, the daily cap and the host minimum scale with it. Null = the market price.
--    spot_upsert keeps it between half and three times the market price.
alter table public.spots add column if not exists price_first_block integer check (price_first_block is null or price_first_block > 0);

-- 2. Demo listings. The made-up spots used for the demo are visible to guests (not signed in) and to the
--    demo account (profiles.is_demo, set by scripts/demo-data.mjs), but not to any other signed-in account,
--    so a new account sees only real listings.
alter table public.spots add column if not exists is_demo boolean not null default false;

update public.spots set is_demo = true
where name in (
  'Marina Café', 'Sea View Hotel', 'Beach Corner Store', 'Airport Transit Inn', 'Central Station Tiffin',
  'Egmore Book & Bag', 'Bus Stand Café', 'Mylapore Filter Coffee House', 'Pondy Bazaar Silk Lounge',
  'Night Owl Kitchen', 'Airport Road Dosa Point', 'Santhome Guest House', 'Platform Coffee',
  'Granary Corner Shop', 'Victoria Rest Hotel'
);

create or replace function public.sees_demo() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is null or exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.is_demo);
$$;
grant execute on function public.sees_demo() to anon, authenticated;

drop policy if exists spots_read on public.spots;
create policy spots_read on public.spots for select to authenticated
  using ((status = 'approved' and (not is_demo or public.sees_demo())) or owner_id = auth.uid());

grant select (price_first_block, is_demo) on public.spots to anon;
