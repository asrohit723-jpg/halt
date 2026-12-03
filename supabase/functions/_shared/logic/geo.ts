// Distances and fallback travel times (straight line × 1.4).

export interface LatLng {
  lat: number;
  lng: number;
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Road-distance approximation: straight line × 1.4. */
export function roadKm(a: LatLng, b: LatLng): number {
  return haversineKm(a, b) * 1.4;
}

/** Fallback travel minutes: 20 km/h driving, 4 km/h walking. */
export function fallbackTravelMin(a: LatLng, b: LatLng, mode: 'driving' | 'walking' = 'driving'): number {
  const speed = mode === 'driving' ? 20 : 4;
  return Math.max(1, Math.round((roadKm(a, b) / speed) * 60));
}

/** Approximate coordinates (~100 m) shown before booking. Deterministic per spot. */
export function approximate(p: LatLng, seed = 0): LatLng {
  const jitter = ((seed % 7) - 3) * 0.0002;
  return {
    lat: Math.round((p.lat + jitter) * 1000) / 1000,
    lng: Math.round((p.lng - jitter) * 1000) / 1000,
  };
}

/** Bounding box of radiusKm around a point, for geo queries. */
export function bbox(p: LatLng, radiusKm: number) {
  const dLat = radiusKm / 111;
  const dLng = radiusKm / (111 * Math.max(0.1, Math.cos((p.lat * Math.PI) / 180)));
  return { minLat: p.lat - dLat, maxLat: p.lat + dLat, minLng: p.lng - dLng, maxLng: p.lng + dLng };
}
