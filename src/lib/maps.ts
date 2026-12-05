// The one app-side `maps` module. Google Places autocomplete when EXPO_PUBLIC_GOOGLE_MAPS_KEY_APP is set,
// otherwise OpenStreetMap (Photon). Map display is in components/Map.

import { Linking, Platform } from 'react-native';
export interface PlaceHit {
  name: string;
  detail: string;
  lat: number;
  lng: number;
}

const GOOGLE_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_KEY_APP ?? '';

export const MAPS_PROVIDER = GOOGLE_KEY ? 'google' : 'openstreetmap';

export async function autocomplete(q: string, bias?: { lat: number; lng: number }): Promise<PlaceHit[]> {
  const text = q.trim();
  if (text.length < 2) return [];
  try {
    if (GOOGLE_KEY) {
      const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': GOOGLE_KEY,
          'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.location',
        },
        body: JSON.stringify({
          textQuery: text,
          pageSize: 5,
          ...(bias ? { locationBias: { circle: { center: { latitude: bias.lat, longitude: bias.lng }, radius: 30000 } } } : {}),
        }),
      });
      const j = await r.json();
      return (j.places ?? []).map((p: any) => ({
        name: p.displayName?.text ?? text,
        detail: p.formattedAddress ?? '',
        lat: p.location.latitude,
        lng: p.location.longitude,
      }));
    }
    const u = new URL('https://photon.komoot.io/api/');
    u.searchParams.set('q', text);
    u.searchParams.set('limit', '5');
    if (bias) {
      u.searchParams.set('lat', String(bias.lat));
      u.searchParams.set('lon', String(bias.lng));
    }
    // Photon refuses Android's default client name (okhttp) with 403, so name the app.
    const r = await fetch(u.toString(), { headers: { 'User-Agent': 'Halt/1.0 (bag storage app)' } });
    const j = await r.json();
    return (j.features ?? []).map((f: any) => ({
      name: f.properties?.name ?? text,
      detail: [f.properties?.street, f.properties?.city, f.properties?.country].filter(Boolean).join(', '),
      lat: f.geometry.coordinates[1],
      lng: f.geometry.coordinates[0],
    }));
  } catch {
    return [];
  }
}

export function directionsUrl(lat: number, lng: number, label?: string) {
  const q = encodeURIComponent(label ?? `${lat},${lng}`);
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&destination_place_id=&query=${q}`;
}

/**
 * Opens turn-by-turn directions in the phone's own maps app: Apple Maps on iPhone, the default maps app
 * (usually Google Maps) on Android. Falls back to Google Maps on the web.
 */
export async function openDirections(lat: number, lng: number, label?: string) {
  const name = encodeURIComponent(label ?? '');
  const web = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  const url = Platform.OS === 'ios' ? `maps://?daddr=${lat},${lng}&q=${name}` : Platform.OS === 'android' ? `geo:${lat},${lng}?q=${lat},${lng}(${name})` : web;
  try {
    await Linking.openURL(url);
  } catch {
    await Linking.openURL(web);
  }
}
