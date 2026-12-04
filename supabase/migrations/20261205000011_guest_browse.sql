-- Guests (not signed in) can browse: approved spots, their hours and reviews are readable by the
-- anon role. Column grants keep owner ids, capacity and review authors out of reach.
grant select (id, name, type, lat_approx, lng_approx, landmark, timezone, status, closed_today_date, full_today_date,
  offer_text, rating_avg, rating_count, ai_summary, is_featured, is_24h, market_code, storefront_photo)
  on public.spots to anon;
grant select (id, spot_id, weekday, opens, closes) on public.spot_hours to anon;
grant select (id, spot_id, stars, tags, comment, created_at) on public.reviews to anon;

create policy spots_read_guest on public.spots for select to anon using (status = 'approved');
create policy spot_hours_read_guest on public.spot_hours for select to anon
  using (exists (select 1 from public.spots s where s.id = spot_id and s.status = 'approved'));
create policy reviews_read_guest on public.reviews for select to anon
  using (exists (select 1 from public.spots s where s.id = spot_id and s.status = 'approved'));
