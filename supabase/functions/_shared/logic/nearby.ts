// Home's nearby list: the pure rules behind the `nearby` Edge Function (radius widening, whether a
// store fits the traveller's bags and pick-up time and why not, the walk/drive estimate, sort order,
// nearest city). No I/O here, so the tests can cover every rule.

import { fallbackTravelMin, haversineKm, type LatLng } from './geo.ts';
import { closingTimeAfter, isOpenAt, nextOpening } from './hours.ts';
import { hardFilter, localDateString, type SpotForFilter } from './ranking.ts';
import { freeSlots } from './slots.ts';

/** Radius steps when too few stores come back: start at the asked radius, then 25 km, then 40 km. */
export const WIDEN_STEPS_KM = [10, 25, 40];
export const MAX_RADIUS_KM = 40;
/** Fewer than this and the search widens to the next step. */
export const MIN_RESULTS = 5;
/** At most this many stores go back to the app. */
export const MAX_RESULTS = 30;
/** Minutes a store must stay open after the pick-up time, as the booking itself allows (relaxed). */
export const PICKUP_SLACK_MIN = 30;

export function radiusSteps(startKm: number): number[] {
  const start = Math.min(Math.max(startKm, 1), MAX_RADIUS_KM);
  return [start, ...WIDEN_STEPS_KM.filter((r) => r > start)];
}

/** Runs `find` at each radius step until it returns at least MIN_RESULTS rows (or the last step). */
export async function searchWidening<T>(startKm: number, find: (km: number) => Promise<T[]>): Promise<{ rows: T[]; radiusKm: number }> {
  const steps = radiusSteps(startKm);
  let rows: T[] = [];
  for (const km of steps) {
    rows = await find(km);
    if (rows.length >= MIN_RESULTS) return { rows, radiusKm: km };
  }
  return { rows, radiusKm: steps[steps.length - 1] };
}

export type FitReason = 'closed' | 'closes_before_pickup' | 'full';

export interface Fit {
  /** null when the traveller set no bags or pick-up time: then only open/closed is shown. */
  fits: boolean | null;
  reason: FitReason | null;
  /** For closes_before_pickup: when it closes. For full: when room frees up (null = not today). For closed: when it opens. */
  at: number | null;
}

/** Open right now, counting "closed today" and "full today" set by the host. */
export function openNow(s: SpotForFilter, now: number): boolean {
  const today = localDateString(now, s.timezone);
  if (s.closed_today_date === today || s.full_today_date === today) return false;
  return isOpenAt(s.hours, s.timezone, now, s.is_24h);
}

/**
 * Earliest time room for `bags` frees up between `from` and `to`: the first pick-up time of a booking
 * after which the store has enough free slots for the rest of the window. Null if that never happens
 * (bags already stored count until they leave, so they never free up on their own).
 */
export function fullUntil(s: SpotForFilter, bags: number, from: number, to: number): number | null {
  const times = [...new Set(s.bookings.map((b) => b.collect_by).filter((t) => t > from && t < to))].sort((a, b) => a - b);
  for (const t of times) {
    if (freeSlots(s.capacity, s.held_outside_halt, s.bookings, t, to) >= bags) return t;
  }
  return null;
}

/**
 * Whether the store can take the traveller's bags from now until their pick-up time, using the same
 * hard filter as the planner and the booking. With neither bags nor a pick-up time set, `fits` is null
 * and only open/closed matters.
 */
export function fitFor(s: SpotForFilter, now: number, bags?: number | null, until?: number | null): Fit {
  if (!bags && !until) return { fits: null, reason: openNow(s, now) ? null : 'closed', at: openNow(s, now) ? null : nextOpening(s.hours, s.timezone, now, s.is_24h) };
  const pick = until && until > now ? until : now + 2 * 3_600_000; // no pick-up time set: check the next two hours
  const r = hardFilter(s, bags || 1, now, pick, until ? PICKUP_SLACK_MIN : 0);
  if (r.ok) return { fits: true, reason: null, at: null };
  switch (r.reason) {
    case 'closes_before_pickup':
      return { fits: false, reason: 'closes_before_pickup', at: r.closesAt ?? closingTimeAfter(s.hours, s.timezone, now, s.is_24h) };
    case 'no_slots':
    case 'full_today':
      return { fits: false, reason: 'full', at: r.reason === 'no_slots' ? fullUntil(s, bags || 1, now, pick) : null };
    default:
      return { fits: false, reason: 'closed', at: nextOpening(s.hours, s.timezone, now, s.is_24h) };
  }
}

/** "About 12 min walk" under 2 km in a straight line, otherwise "about 10 min drive": roads × 1.4. */
export function travelEstimate(from: LatLng, to: LatLng): { mode: 'walk' | 'drive'; minutes: number } {
  const walk = haversineKm(from, to) < 2;
  return { mode: walk ? 'walk' : 'drive', minutes: fallbackTravelMin(from, to, walk ? 'walking' : 'driving') };
}

export interface Sortable {
  open: boolean;
  fits: boolean | null;
  meters: number | null;
  featured: boolean;
  rating: number;
}

/** Open first, then stores that fit, then nearest, then featured, then best rated. */
export function sortNearby<T extends Sortable>(list: T[]): T[] {
  const fitRank = (f: boolean | null) => (f === false ? 1 : 0);
  return [...list].sort(
    (a, b) =>
      Number(b.open) - Number(a.open) ||
      fitRank(a.fits) - fitRank(b.fits) ||
      (a.meters ?? Infinity) - (b.meters ?? Infinity) ||
      Number(b.featured) - Number(a.featured) ||
      b.rating - a.rating,
  );
}

export interface City {
  city: string;
  market: string;
  spots: number;
  lat: number;
  lng: number;
}

/** The city with Halt stores nearest to a point, and how far its centre is (km, rounded). */
export function nearestCity(cities: City[], p: LatLng): { city: string; market: string; km: number } | null {
  let best: { city: string; market: string; km: number } | null = null;
  for (const c of cities) {
    const km = haversineKm(p, { lat: c.lat, lng: c.lng });
    if (!best || km < best.km) best = { city: c.city, market: c.market, km };
  }
  return best ? { ...best, km: Math.round(best.km) } : null;
}

/** A city by name (case and accents ignored), or null. */
export function findCity(cities: City[], name: string): City | null {
  const norm = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  return cities.find((c) => norm(c.city) === norm(name)) ?? null;
}
