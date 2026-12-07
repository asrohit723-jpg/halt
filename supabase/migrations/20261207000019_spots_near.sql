-- Nearby search on the server (7 Dec 2026). Home used to load every approved store (up to 300) and
-- filter on the phone; now the `nearby` Edge Function asks PostGIS for the stores within a radius,
-- nearest first, and the app gets only what it shows.

create extension if not exists postgis with schema extensions;

-- 1. Each store's (approximate, public) location as a geography point, kept in step with
--    lat_approx/lng_approx by Postgres itself, with a GiST index for radius and nearest-first queries.
alter table public.spots
  add column if not exists geog extensions.geography(Point, 4326)
  generated always as (extensions.st_setsrid(extensions.st_makepoint(lng_approx, lat_approx), 4326)::extensions.geography) stored;
create index if not exists spots_geog_idx on public.spots using gist (geog);

-- 2. The city a store is in, from reverse-geocoding its location when it is listed (spot_upsert).
--    Travellers without location pick a city; Halt never guesses one for them.
alter table public.spots add column if not exists city text check (city is null or char_length(city) <= 80);
grant select (city) on public.spots to anon;

-- The demo stores are all in Chennai or London.
update public.spots set city = 'Chennai'
  where city is null and lat_approx between 12.7 and 13.4 and lng_approx between 79.9 and 80.5;
update public.spots set city = 'London'
  where city is null and lat_approx between 51.2 and 51.8 and lng_approx between -0.6 and 0.4;

-- 3. Approved stores within p_km of a point, nearest first (KNN on the GiST index), with the distance
--    in metres. Demo stores are left out when p_include_demo is false (signed-in non-demo accounts).
create or replace function public.spots_near(
  p_lat double precision,
  p_lng double precision,
  p_km double precision,
  p_limit integer default 60,
  p_include_demo boolean default true
) returns table (spot_id uuid, meters double precision)
language sql stable security definer set search_path = public, extensions as $$
  with here as (select extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography as g)
  select s.id, extensions.st_distance(s.geog, here.g)
  from public.spots s, here
  where s.status = 'approved'
    and (p_include_demo or not s.is_demo)
    and extensions.st_dwithin(s.geog, here.g, least(greatest(p_km, 0.1), 100) * 1000)
  order by s.geog <-> here.g
  limit least(greatest(coalesce(p_limit, 60), 1), 200);
$$;
revoke all on function public.spots_near(double precision, double precision, double precision, integer, boolean) from public, anon, authenticated;
grant execute on function public.spots_near(double precision, double precision, double precision, integer, boolean) to service_role;

-- 4. Cities with approved stores: name, market, how many stores and their centre, biggest first.
create or replace function public.spot_cities(p_include_demo boolean default true)
returns table (city text, market_code text, spots integer, lat double precision, lng double precision)
language sql stable security definer set search_path = public as $$
  select s.city, s.market_code, count(*)::integer, avg(s.lat_approx), avg(s.lng_approx)
  from public.spots s
  where s.status = 'approved' and s.city is not null and (p_include_demo or not s.is_demo)
  group by s.city, s.market_code
  order by count(*) desc, s.city;
$$;
revoke all on function public.spot_cities(boolean) from public, anon, authenticated;
grant execute on function public.spot_cities(boolean) to service_role;
