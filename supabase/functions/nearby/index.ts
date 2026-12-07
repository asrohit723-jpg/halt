// nearby: the stores Home shows. Given the traveller's position (or a city they picked), PostGIS finds
// the approved stores within the radius, nearest first (spots_near), widening 10 → 25 → 40 km when fewer
// than 5 come back. If the traveller set bags or a pick-up time, each store is checked with the same
// hard filter as the planner and booking, and gets fits: true/false with the reason. Works for guests;
// returns only what guests may already see (guest_browse), never owners, capacity or bookings.
import { handler, HttpError, rateLimit, z } from '../_shared/http.ts';
import { spotsForFilter } from '../_shared/booking.ts';
import {
  type City,
  findCity,
  fitFor,
  MAX_RADIUS_KM,
  MAX_RESULTS,
  nearestCity,
  openNow,
  searchWidening,
  sortNearby,
  travelEstimate,
} from '../_shared/logic/nearby.ts';

const shape = {
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  city: z.string().max(80).optional(),
  radius_km: z.number().min(1).max(MAX_RADIUS_KM).optional(),
  bags: z.number().int().min(1).max(20).optional(),
  until: z.iso.datetime({ offset: true }).optional(),
};

/** The store fields a guest may read (guest_browse + spot_prices_demo grants), and nothing else. */
function publicFields(raw: any) {
  return {
    id: raw.id,
    name: raw.name,
    type: raw.type,
    lat_approx: raw.lat_approx,
    lng_approx: raw.lng_approx,
    landmark: raw.landmark,
    timezone: raw.timezone,
    closed_today_date: raw.closed_today_date,
    full_today_date: raw.full_today_date,
    offer_text: raw.offer_text,
    rating_avg: raw.rating_avg,
    rating_count: raw.rating_count,
    ai_summary: raw.ai_summary,
    is_featured: raw.is_featured,
    is_24h: raw.is_24h,
    market_code: raw.market_code,
    price_first_block: raw.price_first_block,
    city: raw.city,
    spot_hours: (raw.spot_hours ?? []).map((h: any) => ({ weekday: h.weekday, opens: h.opens, closes: h.closes })),
  };
}

Deno.serve(
  handler({ name: 'nearby', shape, mutating: false, auth: 'optional' }, async ({ body, user, db, ip }) => {
    if (user) await rateLimit(db, `nearby:${user.id}`, 30, 60);
    else await rateLimit(db, `nearby:ip:${ip}`, 20, 60);

    // Made-up demo stores: shown to guests and demo accounts only (as the spots_read policy does).
    const includeDemo = user ? !!(await db.from('profiles').select('is_demo').eq('user_id', user.id).maybeSingle()).data?.is_demo : true;
    const { data: cityRows, error: cityErr } = await db.rpc('spot_cities', { p_include_demo: includeDemo });
    if (cityErr) throw new HttpError(500, 'db_error', cityErr.message);
    const cities: City[] = (cityRows ?? []).map((c: any) => ({ city: c.city, market: c.market_code, spots: c.spots, lat: c.lat, lng: c.lng }));

    const here = body.lat != null && body.lng != null ? { lat: body.lat, lng: body.lng } : null;
    const picked = !here && body.city ? findCity(cities, body.city) : null;
    // Neither a position nor a known city (none picked yet, or the remembered one has no stores any more):
    // the app asks the traveller to pick one of these cities. It never picks one for them.
    if (!here && !picked) return { spots: [], cities, center: null, radius_km: null, nearest_city: null, unknown_city: !!body.city };

    const center = here ?? { lat: picked!.lat, lng: picked!.lng };
    const now = Date.now();
    const until = body.until ? Date.parse(body.until) : null;
    if (until != null && until <= now) throw new HttpError(400, 'invalid_input', 'The pick-up time is in the past.');

    // A city's stores are spread around its centre: search the whole city (up to 40 km), not 10 km.
    const startKm = picked ? MAX_RADIUS_KM : (body.radius_km ?? 10);
    const { rows, radiusKm } = await searchWidening(startKm, async (km) => {
      const { data, error } = await db.rpc('spots_near', { p_lat: center.lat, p_lng: center.lng, p_km: km, p_limit: 60, p_include_demo: includeDemo });
      if (error) throw new HttpError(500, 'db_error', error.message);
      return (data ?? []) as { spot_id: string; meters: number }[];
    });

    const meters = new Map(rows.map((r) => [r.spot_id, r.meters]));
    const spots = rows.length ? await spotsForFilter(db, { ids: rows.map((r) => r.spot_id) }, now, until ?? now + 2 * 3_600_000) : [];
    const list = spots.map((f) => {
      const fit = fitFor(f, now, body.bags ?? null, until);
      const point = { lat: f.raw.lat_approx, lng: f.raw.lng_approx };
      return {
        ...publicFields(f.raw),
        open: openNow(f, now),
        fits: fit.fits,
        reason: fit.reason,
        reason_at: fit.at ? new Date(fit.at).toISOString() : null,
        // Only from the traveller's own position: a distance from a city centre means nothing to them.
        meters: here ? Math.round(meters.get(f.id) ?? 0) : null,
        travel: here ? travelEstimate(here, point) : null,
        featured: !!f.raw.is_featured,
        rating: Number(f.raw.rating_avg) || 0,
      };
    });
    const sorted = sortNearby(list).slice(0, MAX_RESULTS).map(({ featured: _f, rating: _r, ...s }) => s);

    return {
      spots: sorted,
      cities,
      center: { ...center, city: picked?.city ?? null },
      radius_km: radiusKm,
      // Location on but no store within 40 km: the app offers the nearest Halt city instead.
      nearest_city: here && !sorted.length ? nearestCity(cities, here) : null,
    };
  }),
);
