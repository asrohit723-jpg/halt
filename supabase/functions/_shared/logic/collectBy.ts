// collect_by = departure − check-in buffer − travel(spot → departure) − safety margin

export type Transport = 'domestic_flight' | 'international_flight' | 'train' | 'bus' | 'other';

export const TRANSPORTS: Transport[] = ['domestic_flight', 'international_flight', 'train', 'bus', 'other'];

/** Defaults (minutes). Markets override them with markets.transport_buffers. */
export const DEFAULT_BUFFERS: Record<Transport, number> = {
  international_flight: 180,
  domestic_flight: 120,
  train: 45,
  bus: 30,
  other: 15,
};

export const DEFAULT_SAFETY_MARGIN_MIN = 15;

export interface CollectByBreakdown {
  departureAt: number;
  bufferMin: number;
  travelMin: number;
  marginMin: number;
  collectBy: number;
}

export function computeCollectBy(
  departureAt: number,
  transport: Transport,
  travelMin: number,
  buffers: Partial<Record<Transport, number>> = DEFAULT_BUFFERS,
  marginMin: number = DEFAULT_SAFETY_MARGIN_MIN,
): CollectByBreakdown {
  const bufferMin = buffers[transport] ?? DEFAULT_BUFFERS[transport] ?? 15;
  const t = Math.max(0, Math.round(travelMin));
  const collectBy = departureAt - (bufferMin + t + marginMin) * 60_000;
  return { departureAt, bufferMin, travelMin: t, marginMin, collectBy };
}

/** If the stated time is already past, assume tomorrow. */
export function rollForwardIfPast(t: number, now: number): { t: number; rolled: boolean } {
  if (t > now) return { t, rolled: false };
  let x = t;
  while (x <= now) x += 86_400_000;
  return { t: x, rolled: true };
}
