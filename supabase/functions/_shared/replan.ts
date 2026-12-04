// AI re-planning for an existing booking (host rejects/closes/full, running late, extend).
// Uses the stored parsed plan only; the same fallbacks as `plan` apply.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';

import { buildCandidates, decide } from './planCore.ts';
import { localParts } from './logic/hours.ts';
import type { Transport } from './logic/collectBy.ts';

export interface Suggestion {
  spot_id: string;
  name: string;
  collect_by: string;
  closes_at: string | null;
  is_24h: boolean;
  to_departure_min: number;
  from_last_stop_min: number;
  reasons: string[];
  price: number;
  explanation: string | null;
  reason: string;
  created_at: string;
}

export async function computeReplan(db: SupabaseClient, bookingId: string, reason: string): Promise<Suggestion | null> {
  const { data: b } = await db.from('bookings').select('*').eq('id', bookingId).single();
  const { data: priv } = await db.from('booking_private').select('plan_context').eq('booking_id', bookingId).maybeSingle();
  if (!b || !priv) return null;
  const pc = (priv.plan_context ?? {}) as any;
  const departure = pc.departure ?? null;
  const departureAt = pc.departure_at ? Date.parse(pc.departure_at) : b.departure_at ? Date.parse(b.departure_at) : null;
  if (!departure || !departureAt) return null;
  const transport = (pc.transport ?? b.transport_type ?? 'other') as Transport;
  const stops = (pc.stops ?? []) as { name: string; lat: number; lng: number }[];
  const dropAt = Math.max(Date.now(), Date.parse(b.drop_at));
  const language = pc.language ?? 'en';
  const { cards, lastStop, lastToDep } = await buildCandidates(db, {
    departure: { ...departure, source: 'gazetteer' },
    departureAt,
    rolledTomorrow: false,
    transport,
    bags: b.bag_count,
    stops: stops.map((s) => ({ ...s, source: 'gazetteer' as const })),
    dropAt,
    excludeSpotIds: [b.spot_id, ...(b.moved_from_spot_id ? [b.moved_from_spot_id] : [])],
    excludeBookingId: b.id,
    language,
    hideDemo: !b.is_demo,
  });
  if (!cards.length) return null;
  const tz = cards[0].timezone;
  const d = await decide(db, cards, {
    departureName: departure.name,
    lastStopName: lastStop?.name ?? null,
    lastToDep,
    departureAt,
    departureLocalHour: localParts(departureAt, tz).hour,
    collectBy: Date.parse(b.collect_by),
    lastStopAt: null,
    language,
  });
  const top = d.results[d.mode][0];
  if (!top) return null;
  const s: Suggestion = {
    spot_id: top.id,
    name: top.name,
    collect_by: new Date(top.collect_by).toISOString(),
    closes_at: top.closes_at ? new Date(top.closes_at).toISOString() : null,
    is_24h: top.is_24h,
    to_departure_min: top.to_departure_min,
    from_last_stop_min: top.from_last_stop_min,
    reasons: top.reasons,
    price: top.price,
    explanation: d.explanation,
    reason,
    created_at: new Date().toISOString(),
  };
  await db.from('booking_private').update({ plan_context: { ...pc, suggestion: s } }).eq('booking_id', bookingId);
  return s;
}
