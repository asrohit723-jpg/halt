// Home's nearby list: radius widening, sort order, whether a store fits and why not, city fallback.
import { describe, expect, it } from 'vitest';
import {
  findCity,
  fitFor,
  fullUntil,
  MAX_RESULTS,
  nearestCity,
  radiusSteps,
  searchWidening,
  sortNearby,
  travelEstimate,
  type City,
  type Sortable,
} from '../supabase/functions/_shared/logic/nearby.ts';
import type { SpotForFilter } from '../supabase/functions/_shared/logic/ranking.ts';

// 2026-12-07 is a Monday. Chennai = UTC+5:30.
const ist = (hhmm: string, day = 7) => Date.parse(`2026-12-${String(day).padStart(2, '0')}T${hhmm}:00+05:30`);

const spot = (over: Partial<SpotForFilter> = {}): SpotForFilter => ({
  id: 's1',
  status: 'approved',
  timezone: 'Asia/Kolkata',
  is_24h: false,
  capacity: 4,
  held_outside_halt: 0,
  closed_today_date: null,
  full_today_date: null,
  hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: '10:00', closes: '20:00' })),
  bookings: [],
  ...over,
});

describe('nearby: radius widening', () => {
  it('steps 10 → 25 → 40 km', () => {
    expect(radiusSteps(10)).toEqual([10, 25, 40]);
    expect(radiusSteps(5)).toEqual([5, 10, 25, 40]);
    expect(radiusSteps(30)).toEqual([30, 40]);
    expect(radiusSteps(40)).toEqual([40]);
    expect(radiusSteps(400)).toEqual([40]); // never past 40 km
  });
  it('stops as soon as 5 stores come back', async () => {
    const counts: Record<number, number> = { 10: 2, 25: 6, 40: 9 };
    const asked: number[] = [];
    const r = await searchWidening(10, async (km) => {
      asked.push(km);
      return Array.from({ length: counts[km] }, (_, i) => i);
    });
    expect(asked).toEqual([10, 25]);
    expect(r.radiusKm).toBe(25);
    expect(r.rows).toHaveLength(6);
  });
  it('does not widen when the first radius has enough', async () => {
    const asked: number[] = [];
    const r = await searchWidening(10, async (km) => (asked.push(km), [1, 2, 3, 4, 5]));
    expect(asked).toEqual([10]);
    expect(r.radiusKm).toBe(10);
  });
  it('returns what 40 km found when even that is fewer than 5', async () => {
    const r = await searchWidening(10, async (km) => (km === 40 ? [1, 2] : []));
    expect(r).toEqual({ rows: [1, 2], radiusKm: 40 });
  });
});

describe('nearby: sort order', () => {
  const s = (id: string, o: Partial<Sortable>): Sortable & { id: string } => ({ id, open: true, fits: null, meters: 1000, featured: false, rating: 0, ...o });
  it('open, then fits, then distance, then featured, then rating', () => {
    const list = [
      s('closed-near', { open: false, meters: 10 }),
      s('nofit-near', { fits: false, meters: 50 }),
      s('fit-far', { fits: true, meters: 5000 }),
      s('fit-near', { fits: true, meters: 300 }),
      s('fit-near-featured', { fits: true, meters: 300, featured: true }),
      s('fit-near-featured-rated', { fits: true, meters: 300, featured: true, rating: 4.8 }),
    ];
    expect(sortNearby(list).map((x) => x.id)).toEqual([
      'fit-near-featured-rated',
      'fit-near-featured',
      'fit-near',
      'fit-far',
      'nofit-near',
      'closed-near',
    ]);
  });
  it('without filters (fits null) sorts by distance among open stores', () => {
    const list = [s('b', { meters: 900 }), s('a', { meters: 100 }), s('c', { meters: null })];
    expect(sortNearby(list).map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });
  it('does not change the input array', () => {
    const list = [s('b', { meters: 2 }), s('a', { meters: 1 })];
    sortNearby(list);
    expect(list.map((x) => x.id)).toEqual(['b', 'a']);
    expect(MAX_RESULTS).toBe(30);
  });
});

describe('nearby: fits and reason', () => {
  const now = ist('12:00');
  it('no filters: only open/closed', () => {
    expect(fitFor(spot(), now)).toEqual({ fits: null, reason: null, at: null });
    const closed = fitFor(spot(), ist('21:00'));
    expect(closed.fits).toBeNull();
    expect(closed.reason).toBe('closed');
    expect(closed.at).toBe(ist('10:00', 8)); // opens tomorrow at 10
  });
  it('fits when open until the pick-up time with room for the bags', () => {
    expect(fitFor(spot(), now, 2, ist('18:00'))).toEqual({ fits: true, reason: null, at: null });
  });
  it('closes_before_pickup with the closing time', () => {
    const f = fitFor(spot(), now, 1, ist('19:45')); // needs 30 min after pick-up: 20:15 > 20:00
    expect(f).toEqual({ fits: false, reason: 'closes_before_pickup', at: ist('20:00') });
  });
  it('full, with when room frees up', () => {
    const s = spot({ capacity: 2, bookings: [{ id: 'b1', status: 'confirmed', bag_count: 2, drop_at: ist('11:00'), collect_by: ist('15:00') }] });
    expect(fitFor(s, now, 1, ist('18:00'))).toEqual({ fits: false, reason: 'full', at: ist('15:00') });
    expect(fullUntil(s, 1, now, ist('18:00'))).toBe(ist('15:00'));
  });
  it('full with no time when the bags inside never leave on their own', () => {
    const s = spot({ capacity: 2, bookings: [{ id: 'b1', status: 'checked_in', bag_count: 2, drop_at: ist('11:00'), collect_by: ist('15:00') }] });
    expect(fitFor(s, now, 1, ist('18:00'))).toEqual({ fits: false, reason: 'full', at: null });
  });
  it('full today set by the host', () => {
    expect(fitFor(spot({ full_today_date: '2026-12-07' }), now, 1)).toMatchObject({ fits: false, reason: 'full', at: null });
  });
  it('closed now or closed today', () => {
    expect(fitFor(spot(), ist('08:00'), 1, ist('12:00'))).toMatchObject({ fits: false, reason: 'closed', at: ist('10:00') });
    expect(fitFor(spot({ closed_today_date: '2026-12-07' }), now, 1)).toMatchObject({ fits: false, reason: 'closed' });
  });
  it('bags only (no pick-up time) checks the next two hours, without slack', () => {
    expect(fitFor(spot(), ist('17:30'), 1).fits).toBe(true); // 19:30 < 20:00
    expect(fitFor(spot(), ist('18:30'), 1)).toMatchObject({ fits: false, reason: 'closes_before_pickup' });
  });
  it('24-hour stores always fit on hours', () => {
    expect(fitFor(spot({ is_24h: true, hours: [] }), ist('03:00'), 3, ist('23:00')).fits).toBe(true);
  });
});

describe('nearby: walk/drive estimate', () => {
  const a = { lat: 13.05, lng: 80.28 };
  it('walks under 2 km, with the road factor', () => {
    const t = travelEstimate(a, { lat: 13.059, lng: 80.28 }); // ~1 km straight, ~1.4 km by road
    expect(t.mode).toBe('walk');
    expect(t.minutes).toBe(21);
  });
  it('drives from 2 km', () => {
    const t = travelEstimate(a, { lat: 13.14, lng: 80.28 }); // ~10 km straight, ~14 km by road
    expect(t.mode).toBe('drive');
    expect(t.minutes).toBe(42);
  });
});

describe('nearby: city fallback', () => {
  const cities: City[] = [
    { city: 'Chennai', market: 'IN', spots: 12, lat: 13.06, lng: 80.26 },
    { city: 'London', market: 'GB', spots: 4, lat: 51.51, lng: -0.12 },
    { city: 'Zürich', market: 'CH', spots: 1, lat: 47.37, lng: 8.54 },
  ];
  it('nearest Halt city from Bengaluru is Chennai, about 290 km', () => {
    const n = nearestCity(cities, { lat: 12.97, lng: 77.59 });
    expect(n?.city).toBe('Chennai');
    expect(n?.market).toBe('IN');
    expect(n!.km).toBeGreaterThan(280);
    expect(n!.km).toBeLessThan(300);
    expect(Number.isInteger(n!.km)).toBe(true);
  });
  it('nearest from Paris is London', () => {
    expect(nearestCity(cities, { lat: 48.86, lng: 2.35 })?.city).toBe('London');
  });
  it('no cities: no fallback', () => {
    expect(nearestCity([], { lat: 0, lng: 0 })).toBeNull();
  });
  it('finds a city by name, ignoring case and accents', () => {
    expect(findCity(cities, ' chennai ')?.market).toBe('IN');
    expect(findCity(cities, 'zurich')?.city).toBe('Zürich');
    expect(findCity(cities, 'Paris')).toBeNull();
  });
});
