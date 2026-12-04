// Spots to browse on Home before any plan: approved spots near the traveller (or, when we don't
// know where they are, in the city with the most spots), with distance and whether they're open now.
import { useEffect, useMemo, useState } from 'react';
import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { useQuery } from '@tanstack/react-query';

import { closingTimeAfter, isOpenAt, nextOpening, type HoursRow } from '@shared/hours.ts';
import { haversineKm, type LatLng } from '@shared/geo.ts';
import { localDateString } from '@shared/ranking.ts';
import { isPreview, PREVIEW_NEARBY } from './preview';
import { supabase } from './supabase';
import { useNow } from './useNow';

export type SpotType = 'cafe' | 'restaurant' | 'hotel' | 'shop' | 'other';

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
  /** The host's own first-block price per bag, or null for the city standard. */
  price: number | null;
  hours: HoursRow[];
  /** Straight-line distance from the traveller, when we know where they are and they're nearby. */
  km: number | null;
  open: boolean;
  /** When it closes (open now, not 24/7) or opens next (closed now). */
  closesAt: number | null;
  opensAt: number | null;
}

const NEAR_KM = 40; // farther than this, the traveller is in another city: show that city's spots without distances
const COLUMNS =
  'id, name, type, lat_approx, lng_approx, landmark, rating_avg, rating_count, is_24h, is_featured, offer_text, ai_summary, timezone, market_code, closed_today_date, full_today_date, price_first_block, spot_hours(weekday, opens, closes)';

/** The traveller's position if they allow location; asks once, never blocks. */
export function useOrigin() {
  const [origin, setOrigin] = useState<LatLng | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        let perm = await Location.getForegroundPermissionsAsync();
        if (!perm.granted && perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
        if (!perm.granted) return;
        const last = Platform.OS !== 'web' ? await Location.getLastKnownPositionAsync() : null;
        const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        if (live) setOrigin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      } catch {
        /* no location: browse by city */
      }
    })();
    return () => {
      live = false;
    };
  }, []);
  return origin;
}

export function useSpotRows() {
  return useQuery({
    queryKey: ['nearby-spots'],
    staleTime: 60_000,
    queryFn: async () => {
      if (isPreview()) return PREVIEW_NEARBY as any[];
      const { data, error } = await supabase.from('spots').select(COLUMNS).eq('status', 'approved').limit(300);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
}

export function toNearby(r: any, now: number, origin: LatLng | null): NearbySpot {
  const hours: HoursRow[] = (r.spot_hours ?? []).map((h: any) => ({ weekday: h.weekday, opens: String(h.opens).slice(0, 5), closes: String(h.closes).slice(0, 5) }));
  const tz = r.timezone;
  const today = localDateString(now, tz);
  const shutToday = r.closed_today_date === today || r.full_today_date === today;
  const open = !shutToday && isOpenAt(hours, tz, now, r.is_24h);
  const km = origin ? haversineKm(origin, { lat: r.lat_approx, lng: r.lng_approx }) : null;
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
    price: r.price_first_block ?? null,
    hours,
    km: km != null && km <= NEAR_KM ? km : null,
    open,
    closesAt: open ? closingTimeAfter(hours, tz, now, r.is_24h) : null,
    opensAt: open || shutToday ? null : nextOpening(hours, tz, now, r.is_24h), // shut for the day: shown as "Closed today"
  };
}

/** Nearby spots, open ones first, then by distance (or rating when we don't know the distance). */
export function useNearbySpots() {
  const origin = useOrigin();
  const rows = useSpotRows();
  const now = useNow();
  const spots = useMemo(() => {
    const all = (rows.data ?? []).map((r) => toNearby(r, now, origin));
    const near = all.filter((s) => s.km != null);
    let pool = near;
    if (!pool.length) {
      // Not near any spot (or no location): show the city with the most spots.
      const count: Record<string, number> = {};
      for (const s of all) count[s.market] = (count[s.market] ?? 0) + 1;
      const top = Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0];
      pool = all.filter((s) => s.market === top);
    }
    return pool.sort((a, b) => Number(b.open) - Number(a.open) || (a.km != null && b.km != null ? a.km - b.km : 0) || Number(b.featured) - Number(a.featured) || b.rating - a.rating);
  }, [rows.data, now, origin]);
  const nearMe = spots.some((s) => s.km != null);
  // origin: only when spots are near (so the map stays framed on them); here: where the traveller is, for the blue dot.
  return { spots, origin: nearMe ? origin : null, here: origin, isLoading: rows.isLoading, error: rows.error, refetch: rows.refetch };
}
