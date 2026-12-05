// plan: one sentence (or the manual fields) -> departure, collect-by time and the best spots.
// The AI understands and chooses; code applies every hard rule. Never fails because the AI did.
import { handler, HttpError, rateLimit, z, cleanUserText } from '../_shared/http.ts';
import { geocode, marketFor, mapsProvider, MARKET_CENTRES } from '../_shared/maps.ts';
import {
  buildCandidates,
  decide,
  nowLocalString,
  resolveDeparture,
  understand,
  type Parsed,
} from '../_shared/planCore.ts';
import { computeCollectBy, type Transport } from '../_shared/logic/collectBy.ts';
import { localParts } from '../_shared/logic/hours.ts';
import { sha256Hex } from '../_shared/logic/codes.ts';
import { signedUrls } from '../_shared/photos.ts';

const PlaceIn = z.object({ name: z.string().max(120), lat: z.number().optional(), lng: z.number().optional() });

const shape = {
  sentence: z.string().max(500).optional(),
  fields: z
    .object({
      departure: PlaceIn.optional(),
      departure_at: z.iso.datetime({ offset: true }).optional(),
      transport: z.enum(['domestic_flight', 'international_flight', 'train', 'bus', 'other']).optional(),
      bags: z.number().int().min(1).max(20).optional(),
      stops: z.array(PlaceIn).max(6).optional(),
      collect_by: z.iso.datetime({ offset: true }).optional(),
      drop_at: z.iso.datetime({ offset: true }).optional(),
    })
    .strict()
    .optional(),
  language: z.string().max(5).optional(),
  device_tz: z.string().max(64).optional(),
  origin: z.object({ lat: z.number(), lng: z.number() }).optional(),
};

function validTz(tz: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

Deno.serve(
  // Guests can search too (they sign in to book); they are limited per address instead of per user.
  handler({ name: 'plan', shape, mutating: false, auth: 'optional' }, async ({ body, user, db, ip }) => {
    if (user) await rateLimit(db, `plan:${user.id}`, 10, 60);
    else await rateLimit(db, `plan:ip:${ip}`, 6, 60);
    const now = Date.now();
    const sentence = cleanUserText(body.sentence, 500);
    const f = body.fields ?? {};
    if (!sentence && !f.departure) throw new HttpError(400, 'invalid_input', 'Tell Halt about your day.');

    // The made-up demo listings are for guests and the demo account only; other accounts see real spots.
    const hideDemo = user ? !(await db.from('profiles').select('is_demo').eq('user_id', user.id).maybeSingle()).data?.is_demo : false;

    // Cache: normalised sentence + fields + current hour. The raw sentence itself is never stored.
    const cacheKey = await sha256Hex(
      JSON.stringify({ s: sentence.toLowerCase(), f, l: body.language, d: hideDemo, o: body.origin ? [body.origin.lat.toFixed(2), body.origin.lng.toFixed(2)] : null, h: Math.floor(now / 3_600_000) }),
    );
    const cached = await db.from('plan_cache').select('value').eq('key', cacheKey).gt('expires_at', new Date().toISOString()).maybeSingle();
    if (cached.data?.value) return { ...(cached.data.value as object), cached: true };

    // 1. Understand
    const guessTz =
      body.device_tz && validTz(body.device_tz)
        ? body.device_tz
        : body.origin
          ? marketFor(body.origin).tz
          : 'Asia/Kolkata';
    let parsed: Parsed = {
      departure_place: null, departure_time_local: null, departure_day: null, relative_minutes: null,
      transport: null, bags: null, stops: [], language: body.language ?? 'en', missing: [], question: null,
    };
    let understandOutcome = 'manual';
    if (sentence) {
      const u = await understand(db, sentence, nowLocalString(now, guessTz));
      parsed = u.parsed;
      understandOutcome = u.outcome;
    }
    // Manual corrections from the chips win over the sentence.
    if (f.departure) parsed.departure_place = f.departure.name;
    if (f.transport) parsed.transport = f.transport;
    if (f.bags) parsed.bags = f.bags;
    if (f.stops) parsed.stops = f.stops.map((s) => ({ name: s.name, time_local: null }));
    const language = (body.language || parsed.language || 'en').slice(0, 2);

    if (!parsed.departure_place || (!parsed.departure_time_local && !parsed.relative_minutes && !f.departure_at)) {
      return {
        status: 'question',
        question: parsed.question ?? null,
        missing: [!parsed.departure_place && 'departure_place', !parsed.departure_time_local && !f.departure_at && 'departure_time'].filter(Boolean),
        parsed: { bags: parsed.bags ?? 1, transport: parsed.transport, stops: parsed.stops, language },
      };
    }

    // 2. Locate
    const bias = body.origin ?? MARKET_CENTRES.find((m) => m.tz === guessTz)?.centre;
    const departure =
      f.departure?.lat != null && f.departure?.lng != null
        ? { name: f.departure.name, lat: f.departure.lat, lng: f.departure.lng, source: 'gazetteer' as const }
        : await geocode(parsed.departure_place, bias);
    if (!departure) {
      return { status: 'question', question: null, missing: ['departure_place'], parsed: { bags: parsed.bags ?? 1, transport: parsed.transport, stops: parsed.stops, language } };
    }
    const stopsIn = f.stops ?? parsed.stops.map((s) => ({ name: s.name, lat: undefined, lng: undefined }));
    const stops = (
      await Promise.all(
        stopsIn.map(async (s) => (s.lat != null && s.lng != null ? { name: s.name, lat: s.lat, lng: s.lng, source: 'gazetteer' as const } : await geocode(s.name, departure))),
      )
    ).filter((x): x is NonNullable<typeof x> => !!x);

    const market = marketFor(departure);
    const tz = market.tz;
    let departureAt: number;
    let rolled = false;
    if (f.departure_at) departureAt = Date.parse(f.departure_at);
    else {
      const r = resolveDeparture(parsed, tz, now);
      if (!r) return { status: 'question', question: parsed.question ?? null, missing: ['departure_time'], parsed: { language } };
      departureAt = r.at;
      rolled = r.rolled;
    }
    const transport = (parsed.transport ?? 'other') as Transport;
    const bags = parsed.bags ?? 1;
    const dropAt = f.drop_at ? Date.parse(f.drop_at) : Math.ceil(now / 60_000) * 60_000;
    const collectByOverride = f.collect_by ? Date.parse(f.collect_by) : null;

    // 3-4. Collect-by and candidates (hard filters in code)
    const { market: m, cards, nearby, lastStop, lastToDep, tooLate } = await buildCandidates(db, {
      departure, departureAt, rolledTomorrow: rolled, transport, bags, stops, dropAt, collectByOverride, language, hideDemo,
    });

    // 5. Decide (AI) with code fallback
    const depLocalHour = localParts(departureAt, tz).hour;
    const headlineTravel = lastStop ? (lastToDep ?? 0) : 0;
    const baseCb = computeCollectBy(departureAt, transport, headlineTravel, m.transport_buffers, m.safety_margin_min);
    const d = await decide(db, cards, {
      departureName: departure.name,
      lastStopName: lastStop?.name ?? null,
      lastToDep,
      departureAt,
      departureLocalHour: depLocalHour,
      collectBy: baseCb.collectBy,
      lastStopAt: null,
      language,
    });

    const top = d.results[d.mode][0];
    const breakdown = top
      ? { departure_at: departureAt, buffer_min: m.transport_buffers[transport], travel_min: top.to_departure_min, margin_min: m.safety_margin_min, collect_by: top.collect_by }
      : { departure_at: departureAt, buffer_min: baseCb.bufferMin, travel_min: baseCb.travelMin, margin_min: baseCb.marginMin, collect_by: baseCb.collectBy };
    if (collectByOverride && collectByOverride < breakdown.collect_by) breakdown.collect_by = collectByOverride;

    const show = [...d.results.near_departure.slice(0, 3), ...d.results.near_last_stop.slice(0, 3)];
    const urls = await signedUrls(db, show.map((c) => c.storefront_photo));
    const withUrl = <T extends { storefront_photo: string | null }>(c: T) => ({ ...c, storefront_url: c.storefront_photo ? urls[c.storefront_photo] ?? null : null });

    const result = {
      status: 'ok',
      parsed: {
        departure: { name: departure.name, lat: departure.lat, lng: departure.lng },
        departure_at: new Date(departureAt).toISOString(),
        rolled_tomorrow: rolled,
        transport,
        bags,
        stops: stops.map((s) => ({ name: s.name, lat: s.lat, lng: s.lng })),
        language,
        drop_at: new Date(dropAt).toISOString(),
      },
      market: {
        code: m.code, currency: m.currency, tax_rate: m.tax_rate, first_block_price: m.first_block_price,
        daily_cap: m.daily_cap, valuables_limit: (m as any).valuables_limit, timezone: tz,
      },
      breakdown: { ...breakdown, departure_at: new Date(breakdown.departure_at).toISOString(), collect_by: new Date(breakdown.collect_by).toISOString(), place: departure.name },
      mode: d.mode,
      explanation: d.explanation,
      last_stop: lastStop ? { name: lastStop.name } : null,
      relaxed: cards.some((c) => c.relaxed),
      // Why there are no results, so the app can say something more useful than "nothing found".
      empty_reason: cards.length ? null : tooLate ? 'too_late' : 'none',
      results: {
        near_departure: d.results.near_departure.slice(0, 3).map(withUrl),
        near_last_stop: d.results.near_last_stop.slice(0, 3).map(withUrl),
      },
      // "See all nearby": every spot open at drop-off with free slots, including ones that close too early (shown with a warning).
      all: nearby
        .map((c) => ({ ...c, reasons: [], storefront_url: null }))
        .sort((a, b) => (d.mode === 'near_last_stop' ? a.from_last_stop_min - b.from_last_stop_min : a.to_departure_min - b.to_departure_min)),
      ai: { understand: understandOutcome, decide: d.outcome, maps: mapsProvider() },
    };
    await db.from('plan_cache').upsert(
      { key: cacheKey, user_id: user?.id ?? null, value: result, expires_at: new Date(now + 10 * 60_000).toISOString() },
      { onConflict: 'key' },
    );
    return result;
  }),
);
