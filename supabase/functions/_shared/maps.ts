// The one server-side `maps` module. Google Maps when GOOGLE_MAPS_KEY_SERVER is set, otherwise
// OpenStreetMap (Photon) for geocoding and straight-line distance × 1.4 for travel time.
import tzlookup from 'npm:@photostructure/tz-lookup@11.0.0';
import { getTimezone } from 'npm:countries-and-timezones@3.6.0';

import { fallbackTravelMin, type LatLng } from './logic/geo.ts';

export interface Place extends LatLng {
  name: string;
  source: 'gazetteer' | 'google' | 'photon';
}

/** Well-known demo landmarks with real coordinates, matched before calling a geocoder. */
const GAZETTEER: { re: RegExp; place: Place }[] = [
  { re: /(chennai|madras)?\s*(international\s*)?(airport|flughafen|aéroport|aeropuerto|हवाई|விமான)|\bmaa\b/i, place: { name: 'Chennai Airport', lat: 12.9941, lng: 80.1709, source: 'gazetteer' } },
  { re: /chennai central|central station|mgr central|சென்ட்ரல்/i, place: { name: 'Chennai Central', lat: 13.0827, lng: 80.2757, source: 'gazetteer' } },
  { re: /egmore|எழும்பூர்/i, place: { name: 'Egmore station', lat: 13.078, lng: 80.261, source: 'gazetteer' } },
  { re: /koyambedu|cmbt|கோயம்பேடு/i, place: { name: 'Koyambedu bus stand', lat: 13.0694, lng: 80.1948, source: 'gazetteer' } },
  { re: /marina|மெரினா|मरीना/i, place: { name: 'Marina beach', lat: 13.0544, lng: 80.2826, source: 'gazetteer' } },
  { re: /kapaleeshwar|kapalishvar|kapaleeswar|கபாலீஸ்வர|कपालेश्वर|mylapore temple/i, place: { name: 'Kapaleeshwarar Temple', lat: 13.0339, lng: 80.2696, source: 'gazetteer' } },
  { re: /mylapore|மயிலாப்பூர்|मायलापुर/i, place: { name: 'Mylapore', lat: 13.0339, lng: 80.2696, source: 'gazetteer' } },
  { re: /t\.?\s?nagar|pondy bazaar|தி\.?\s?நகர்/i, place: { name: 'T Nagar', lat: 13.0418, lng: 80.2341, source: 'gazetteer' } },
  { re: /santhome|san thome/i, place: { name: 'Santhome', lat: 13.0336, lng: 80.2775, source: 'gazetteer' } },
  { re: /king'?s cross|st\.? pancras/i, place: { name: "King's Cross", lat: 51.5308, lng: -0.1238, source: 'gazetteer' } },
  { re: /victoria (coach|station)|london victoria/i, place: { name: 'London Victoria', lat: 51.4952, lng: -0.1441, source: 'gazetteer' } },
  { re: /heathrow|\blhr\b/i, place: { name: 'Heathrow Airport', lat: 51.47, lng: -0.4543, source: 'gazetteer' } },
  { re: /british museum/i, place: { name: 'British Museum', lat: 51.5194, lng: -0.127, source: 'gazetteer' } },
];

export const MARKET_CENTRES: { code: string; tz: string; centre: LatLng }[] = [
  { code: 'IN', tz: 'Asia/Kolkata', centre: { lat: 13.06, lng: 80.25 } },
  { code: 'GB', tz: 'Europe/London', centre: { lat: 51.51, lng: -0.12 } },
];

const geoCache = new Map<string, Place | null>();

export async function geocode(text: string, bias?: LatLng): Promise<Place | null> {
  const q = text.trim();
  if (!q) return null;
  for (const g of GAZETTEER) if (g.re.test(q)) return g.place;
  const key = `${q.toLowerCase()}|${bias ? `${bias.lat.toFixed(1)},${bias.lng.toFixed(1)}` : ''}`;
  if (geoCache.has(key)) return geoCache.get(key)!;
  let out: Place | null = null;
  const gkey = Deno.env.get('GOOGLE_MAPS_KEY_SERVER');
  try {
    if (gkey) {
      const u = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      u.searchParams.set('address', q);
      u.searchParams.set('key', gkey);
      if (bias) u.searchParams.set('bounds', `${bias.lat - 0.5},${bias.lng - 0.5}|${bias.lat + 0.5},${bias.lng + 0.5}`);
      const r = await fetch(u, { signal: AbortSignal.timeout(3000) });
      const j = await r.json();
      const loc = j.results?.[0]?.geometry?.location;
      if (loc) out = { name: j.results[0].formatted_address ?? q, lat: loc.lat, lng: loc.lng, source: 'google' };
    }
    if (!out) {
      const u = new URL('https://photon.komoot.io/api/');
      u.searchParams.set('q', q);
      u.searchParams.set('limit', '1');
      if (bias) {
        u.searchParams.set('lat', String(bias.lat));
        u.searchParams.set('lon', String(bias.lng));
      }
      const r = await fetch(u, { headers: { 'User-Agent': 'Halt/1.0 (bag storage app)' }, signal: AbortSignal.timeout(3000) });
      const j = await r.json();
      const f = j.features?.[0];
      if (f) out = { name: f.properties?.name ?? q, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], source: 'photon' };
    }
  } catch (e) {
    console.warn('geocode failed', (e as Error).message);
  }
  geoCache.set(key, out);
  return out;
}

/**
 * The city a point is in, for grouping stores ("Spots in Chennai"). Google's reverse geocoding when
 * GOOGLE_MAPS_KEY_SERVER is set, otherwise Photon's reverse endpoint (OpenStreetMap). Null when
 * neither answers; the store still works, it just isn't offered in the city list until it has one.
 */
export async function reverseCity(p: LatLng): Promise<string | null> {
  const gkey = Deno.env.get('GOOGLE_MAPS_KEY_SERVER');
  try {
    if (gkey) {
      const u = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      u.searchParams.set('latlng', `${p.lat},${p.lng}`);
      u.searchParams.set('result_type', 'locality|administrative_area_level_2');
      u.searchParams.set('key', gkey);
      const j = await (await fetch(u, { signal: AbortSignal.timeout(3000) })).json();
      for (const r of j.results ?? []) {
        const c = (r.address_components ?? []).find((a: any) => a.types?.includes('locality') || a.types?.includes('administrative_area_level_2'));
        if (c?.long_name) return String(c.long_name).slice(0, 80);
      }
    }
    const u = new URL('https://photon.komoot.io/reverse');
    u.searchParams.set('lat', String(p.lat));
    u.searchParams.set('lon', String(p.lng));
    u.searchParams.set('limit', '1');
    const r = await fetch(u, { headers: { 'User-Agent': 'Halt/1.0 (bag storage app)' }, signal: AbortSignal.timeout(3000) });
    const props = (await r.json()).features?.[0]?.properties ?? {};
    const city = props.city ?? props.town ?? props.county ?? props.district ?? null;
    return city ? String(city).slice(0, 80) : null;
  } catch (e) {
    console.warn('reverse geocode failed', (e as Error).message);
    return null;
  }
}

/**
 * Countries with their own row in `markets` (local currency and prices). Any other country uses XX,
 * priced in US dollars. Keep in step with the markets migrations.
 */
export const MARKET_CODES = new Set([
  'IN', 'GB', 'US', 'CA', 'MX', 'BR', 'IE', 'FR', 'DE', 'ES', 'IT', 'NL', 'PT', 'AT', 'BE', 'GR', 'CH',
  'AE', 'SG', 'TH', 'MY', 'HK', 'AU', 'NZ', 'ZA', 'TR', 'LK', 'NP',
]);

/** The market (country) and time zone of any point on Earth, offline: time zone from the coordinates, country from the zone. */
export function marketFor(p: LatLng): { code: string; tz: string } {
  let tz = 'UTC';
  try {
    tz = tzlookup(p.lat, p.lng);
  } catch {
    /* open sea: UTC */
  }
  const country = getTimezone(tz)?.countries?.[0] ?? '';
  return { code: MARKET_CODES.has(country) ? country : 'XX', tz };
}

/**
 * Travel minutes from each origin to one destination. Uses Google Routes when a key exists,
 * otherwise straight-line × 1.4 at 20 km/h (driving) or 4 km/h (walking).
 */
export async function travelMinutes(origins: LatLng[], dest: LatLng, mode: 'driving' | 'walking' = 'driving'): Promise<number[]> {
  const fallback = origins.map((o) => fallbackTravelMin(o, dest, mode));
  const gkey = Deno.env.get('GOOGLE_MAPS_KEY_SERVER');
  if (!gkey || !origins.length) return fallback;
  try {
    const r = await fetch('https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': gkey,
        'X-Goog-FieldMask': 'originIndex,destinationIndex,duration,condition',
      },
      body: JSON.stringify({
        origins: origins.map((o) => ({ waypoint: { location: { latLng: { latitude: o.lat, longitude: o.lng } } } })),
        destinations: [{ waypoint: { location: { latLng: { latitude: dest.lat, longitude: dest.lng } } } }],
        travelMode: mode === 'driving' ? 'DRIVE' : 'WALK',
      }),
      signal: AbortSignal.timeout(3500),
    });
    if (!r.ok) return fallback;
    const rows = (await r.json()) as { originIndex: number; duration?: string; condition?: string }[];
    const out = [...fallback];
    for (const row of rows) {
      if (row.condition === 'ROUTE_EXISTS' && row.duration) out[row.originIndex] = Math.round(parseInt(row.duration, 10) / 60);
    }
    return out;
  } catch {
    return fallback;
  }
}

export function mapsProvider(): 'google' | 'openstreetmap' {
  return Deno.env.get('GOOGLE_MAPS_KEY_SERVER') ? 'google' : 'openstreetmap';
}
