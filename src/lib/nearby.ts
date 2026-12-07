// Spots to browse on Home before any plan. The `nearby` Edge Function finds them on the server
// (PostGIS, nearest first, widening 10 → 25 → 40 km) around the traveller, or in a city they picked.
// When location is off and no city was ever picked, Home asks; it never guesses a city.
// With bags or a pick-up time set, each store says whether it fits and, if not, why.
import { useEffect, useMemo, useState } from 'react';
import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { closingTimeAfter, isOpenAt, nextOpening, type HoursRow } from '@shared/hours.ts';
import { haversineKm, type LatLng } from '@shared/geo.ts';
import { findCity, fitFor, MAX_RADIUS_KM, nearestCity, openNow, sortNearby, travelEstimate, type City, type FitReason } from '@shared/nearby.ts';
import { localDateString } from '@shared/ranking.ts';
import { callFn } from './api';
import { isPreview, PREVIEW_NEARBY } from './preview';
import { useApp } from './store';
import { supabase } from './supabase';
import { useNow } from './useNow';

export type SpotType = 'cafe' | 'restaurant' | 'hotel' | 'shop' | 'other';
export type { City, FitReason };

export interface NearbySpot {
  id: string;
  name: string;
  type: SpotType;
  lat: number;
  lng: number;
  landmark: string | null;
  rating: number;
  reviews: number;
  is24h: boolean;
  featured: boolean;
  offer: string | null;
  summary: string | null;
  timezone: string;
  market: string;
  city: string | null;
  /** The host's own first-block price per bag, or null for the city standard. */
  price: number | null;
  hours: HoursRow[];
  /** Straight-line distance from the traveller (km). For sorting only: show `travel`, never this. */
  km: number | null;
  /** "About 12 min walk" / "about 10 min drive": an estimate (roads × 1.4), only from the traveller's own position. */
  travel: { mode: 'walk' | 'drive'; minutes: number } | null;
  open: boolean;
  /** When it closes (open now, not 24/7) or opens next (closed now). */
  closesAt: number | null;
  opensAt: number | null;
  /** Null without filters. With bags or a pick-up time: whether the store can take them, and why not. */
  fits: boolean | null;
  reason: FitReason | null;
  /** closes_before_pickup: closing time; full: when room frees up; closed: when it opens. */
  reasonAt: number | null;
}

/** What `nearby` returns (and preview mode imitates). */
interface NearbyResponse {
  spots: any[];
  cities: City[];
  center: { lat: number; lng: number; city: string | null } | null;
  radius_km: number | null;
  nearest_city: { city: string; market: string; km: number } | null;
  unknown_city?: boolean;
}

const COLUMNS =
  'id, name, type, lat_approx, lng_approx, landmark, rating_avg, rating_count, is_24h, is_featured, offer_text, ai_summary, timezone, market_code, city, closed_today_date, full_today_date, price_first_block, spot_hours(weekday, opens, closes)';

// The last position found, so a second screen (the full map, the planner) starts with it.
let lastKnown: LatLng | null = null;

/** The traveller's position if they allow location (asks once, never blocks), and whether we have an answer yet. */
function useLocated() {
  const [origin, setOrigin] = useState<LatLng | null>(lastKnown);
  const [settled, setSettled] = useState(!!lastKnown);
  useEffect(() => {
    let live = true;
    // A permission prompt left open (common on web) must not leave Home loading forever.
    const giveUp = setTimeout(() => live && setSettled(true), 8000);
    (async () => {
      try {
        let perm = await Location.getForegroundPermissionsAsync();
        if (!perm.granted && perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
        if (!perm.granted) return;
        const last = Platform.OS !== 'web' ? await Location.getLastKnownPositionAsync() : null;
        const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        lastKnown = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (live) setOrigin(lastKnown);
      } catch {
        /* no location: browse by city */
      } finally {
        if (live) setSettled(true);
      }
    })();
    return () => {
      live = false;
      clearTimeout(giveUp);
    };
  }, []);
  return { origin, settled };
}

/** The traveller's position if they allow location. */
export function useOrigin() {
  return useLocated().origin;
}

const normHours = (rows: any[] | null | undefined): HoursRow[] =>
  (rows ?? []).map((h: any) => ({ weekday: h.weekday, opens: String(h.opens).slice(0, 5), closes: String(h.closes).slice(0, 5) }));

/** A store row (from `nearby`, the spots table or preview data) as the app shows it, open/closed as of `now`. */
export function toNearby(r: any, now: number): NearbySpot {
  const hours = normHours(r.spot_hours);
  const tz = r.timezone;
  const today = localDateString(now, tz);
  const shutToday = r.closed_today_date === today || r.full_today_date === today;
  const open = !shutToday && isOpenAt(hours, tz, now, r.is_24h);
  return {
    id: r.id,
    name: r.name,
    type: r.type,
    lat: r.lat_approx,
    lng: r.lng_approx,
    landmark: r.landmark,
    rating: Number(r.rating_avg) || 0,
    reviews: r.rating_count ?? 0,
    is24h: !!r.is_24h,
    featured: !!r.is_featured,
    offer: r.offer_text,
    summary: r.ai_summary,
    timezone: tz,
    market: r.market_code,
    city: r.city ?? null,
    price: r.price_first_block ?? null,
    hours,
    km: r.meters != null ? r.meters / 1000 : null,
    travel: r.travel ?? null,
    open,
    closesAt: open ? closingTimeAfter(hours, tz, now, r.is_24h) : null,
    opensAt: open || shutToday ? null : nextOpening(hours, tz, now, r.is_24h), // shut for the day: shown as "Closed today"
    fits: r.fits ?? null,
    reason: r.reason ?? null,
    reasonAt: r.reason_at ? Date.parse(r.reason_at) : null,
  };
}

/** One store by id, for the browse page (not the whole list). */
export function useBrowseSpot(id: string) {
  const now = useNow();
  const q = useQuery({
    queryKey: ['browse-spot', id],
    staleTime: 60_000,
    queryFn: async () => {
      if (isPreview()) return (PREVIEW_NEARBY as any[]).find((r) => r.id === id) ?? null;
      const { data, error } = await supabase.from('spots').select(COLUMNS).eq('id', id).eq('status', 'approved').maybeSingle();
      if (error) throw error;
      return data as any;
    },
  });
  return { spot: q.data ? toNearby(q.data, now) : null, isLoading: q.isLoading };
}

type Req = { lat: number; lng: number } | { city: string } | Record<string, never>;

/** Preview mode: the same rules as the `nearby` function, run on the sample stores. */
function previewNearby(req: Req, bags: number | null, until: number | null): NearbyResponse {
  const now = Date.now();
  const rows = PREVIEW_NEARBY as any[];
  const avg = (f: (r: any) => number) => rows.reduce((a, r) => a + f(r), 0) / rows.length;
  const cities: City[] = [{ city: 'Chennai', market: 'IN', spots: rows.length, lat: avg((r) => r.lat_approx), lng: avg((r) => r.lng_approx) }];
  const here = 'lat' in req ? { lat: req.lat, lng: req.lng } : null;
  const picked = !here && 'city' in req ? findCity(cities, req.city) : null;
  if (!here && !picked) return { spots: [], cities, center: null, radius_km: null, nearest_city: null, unknown_city: 'city' in req };
  const center = here ?? { lat: picked!.lat, lng: picked!.lng };
  const inRange = rows.filter((r) => haversineKm(center, { lat: r.lat_approx, lng: r.lng_approx }) <= MAX_RADIUS_KM);
  const list = inRange.map((r) => {
    const f = { ...r, status: 'approved', capacity: 10, held_outside_halt: 0, hours: normHours(r.spot_hours), bookings: [] };
    const fit = fitFor(f, now, bags, until);
    const point = { lat: r.lat_approx, lng: r.lng_approx };
    return {
      ...r,
      open: openNow(f, now),
      fits: fit.fits,
      reason: fit.reason,
      reason_at: fit.at ? new Date(fit.at).toISOString() : null,
      meters: here ? haversineKm(here, point) * 1000 : null,
      travel: here ? travelEstimate(here, point) : null,
      featured: !!r.is_featured,
      rating: Number(r.rating_avg) || 0,
    };
  });
  return {
    spots: sortNearby(list),
    cities,
    center: { ...center, city: picked?.city ?? null },
    radius_km: MAX_RADIUS_KM,
    nearest_city: here && !list.length ? nearestCity(cities, here) : null,
  };
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

const round3 = (x: number) => Math.round(x * 1000) / 1000; // ~100 m: plenty for a store list, and a stable cache key

/**
 * Nearby stores from the `nearby` function: around the traveller, or in the city they picked.
 * Shared by Home, the full map, the planner and the browse page (same cache).
 */
export function useNearbySpots() {
  const { origin: here, settled } = useLocated();
  const now = useNow();
  const { browseCity, cityMode, chooseCity, nearbyBags, nearbyUntil, setNearbyFilters } = useApp();
  const bags = useDebounced(nearbyBags, 400);
  // A pick-up time that has passed (or is about to) no longer filters anything.
  const until = nearbyUntil && nearbyUntil > now + 10 * 60_000 ? nearbyUntil : null;

  const nearMe = !!here && !(cityMode && browseCity);
  const req: Req | null = nearMe ? { lat: round3(here!.lat), lng: round3(here!.lng) } : browseCity ? { city: browseCity } : settled ? {} : null;

  const q = useQuery({
    queryKey: ['nearby', req, bags, until],
    enabled: req !== null,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: () =>
      isPreview()
        ? previewNearby(req!, bags, until)
        : callFn<NearbyResponse>('nearby', { ...req, bags: bags ?? undefined, until: until ? new Date(until).toISOString() : undefined }, { mutating: false }),
  });
  const data = q.data;
  const spots = useMemo(() => (data?.spots ?? []).map((r) => toNearby(r, now)), [data, now]);

  return {
    spots,
    // origin: only when the list is around the traveller (so the map stays framed on them); here: where they are, for the blue dot.
    origin: nearMe && spots.length ? here : null,
    here,
    isLoading: req === null || q.isLoading,
    error: q.error,
    refetch: q.refetch,
    /** Cities with Halt stores (for the city chips). */
    cities: data?.cities ?? [],
    /** The city being browsed, or null when the list is around the traveller. */
    city: data?.center?.city ?? null,
    /** Location on, but no store within 40 km: the nearest Halt city and how far. */
    nearestCity: data?.nearest_city ?? null,
    /** Location off (or unknown) and no city picked yet: ask, never guess. */
    needsCity: !!data && !data.center,
    located: !!here,
    radiusKm: data?.radius_km ?? null,
    chooseCity,
    bags: nearbyBags,
    until: nearbyUntil,
    setFilters: setNearbyFilters,
    filtered: !!(bags || until),
  };
}
