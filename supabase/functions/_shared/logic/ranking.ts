// Hard filters and code-only ranking. The AI may choose among candidates that pass these filters,
// but it never decides a fact, a price or whether a spot is allowed.

import { closingTimeAfter, isOpenAt, isOpenThroughout, localParts, type HoursRow } from './hours.ts';
import { freeSlots, type SlotBooking } from './slots.ts';

export type PlanMode = 'near_departure' | 'near_last_stop';

export const REASON_CODES = [
  'open_late',
  'open_24_7',
  'short_detour',
  'near_last_stop',
  'near_departure',
  'top_rated',
  'has_offer',
  'careful_reviews',
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

export const PENALTY_TAGS = ['closed_early', 'refused_bag', 'kept_waiting'] as const;
export const REVIEW_TAGS = [
  'friendly',
  'careful',
  'easy_to_find',
  'great_food',
  'closed_early',
  'refused_bag',
  'kept_waiting',
  'hard_to_find',
] as const;

export interface SpotForFilter {
  id: string;
  status: string;
  timezone: string;
  is_24h: boolean;
  capacity: number;
  held_outside_halt: number;
  closed_today_date: string | null; // YYYY-MM-DD in spot tz
  full_today_date: string | null;
  hours: HoursRow[];
  bookings: SlotBooking[];
}

export function localDateString(t: number, tz: string): string {
  const p = localParts(t, tz);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export interface FilterResult {
  ok: boolean;
  reason?: 'not_approved' | 'closed_today' | 'full_today' | 'closed_at_drop' | 'closes_before_pickup' | 'no_slots';
  freeSlots: number;
  closesAt: number | null;
  slackUsedMin: number;
}

/**
 * Section 8.1: approved, not closed/full today, open at drop-off, open until collect-by + slack,
 * enough free slots for the whole window.
 */
export function hardFilter(
  s: SpotForFilter,
  bags: number,
  dropAt: number,
  collectBy: number,
  slackMin = 60,
  excludeBookingId?: string,
): FilterResult {
  const closesAt = closingTimeAfter(s.hours, s.timezone, dropAt, s.is_24h);
  const fs = freeSlots(
    s.capacity,
    s.held_outside_halt,
    s.bookings.filter((b) => (b as { id?: string }).id !== excludeBookingId),
    dropAt,
    collectBy,
  );
  const base = { freeSlots: fs, closesAt, slackUsedMin: slackMin };
  if (s.status !== 'approved') return { ...base, ok: false, reason: 'not_approved' };
  const today = localDateString(dropAt, s.timezone);
  if (s.closed_today_date === today) return { ...base, ok: false, reason: 'closed_today' };
  if (s.full_today_date === today) return { ...base, ok: false, reason: 'full_today' };
  if (!isOpenAt(s.hours, s.timezone, dropAt, s.is_24h)) return { ...base, ok: false, reason: 'closed_at_drop' };
  if (!isOpenThroughout(s.hours, s.timezone, dropAt, collectBy + slackMin * 60_000, s.is_24h))
    return { ...base, ok: false, reason: 'closes_before_pickup' };
  if (fs < bags) return { ...base, ok: false, reason: 'no_slots' };
  return { ...base, ok: true };
}

export interface Candidate {
  id: string;
  rating_avg: number;
  rating_count: number;
  is_24h: boolean;
  is_featured: boolean;
  has_offer: boolean;
  penalty_rate: number; // share of reviews carrying a penalty tag (0..1)
  careful_rate: number; // share of reviews tagged `careful`
  price: number; // estimate, minor units
  free_slots: number;
  closes_at: number | null;
  to_departure_min: number; // travel spot → departure point
  from_last_stop_min: number; // travel last stop → spot
  detour_min: number; // extra minutes vs. going last stop → departure directly
  collect_by: number;
}

export interface RankContext {
  mode: PlanMode;
  departureAt: number;
  departureLocalHour: number; // hour of departure in the departure tz
}

/** Lower is better. */
export function score(c: Candidate, ctx: RankContext): number {
  const anchorMin = ctx.mode === 'near_last_stop' ? Math.max(c.detour_min, c.from_last_stop_min) : c.to_departure_min;
  let s = anchorMin;
  s += (5 - Math.min(5, c.rating_avg || 3.5)) * 6;
  s += c.penalty_rate * 40;
  s += c.price / 10_000; // tiny weight: ₹100 ≈ 1 point
  if (ctx.departureLocalHour >= 22 && c.is_24h) s -= 25;
  // Closing soon after collect-by leaves no room if the traveller is late.
  if (c.closes_at && c.closes_at - c.collect_by < 2 * 3_600_000) s += 10;
  return s;
}

export function rankCandidates<T extends Candidate>(cands: T[], ctx: RankContext): T[] {
  return [...cands].sort((a, b) => {
    const d = score(a, ctx) - score(b, ctx);
    if (Math.abs(d) > 0.5) return d;
    if (a.is_featured !== b.is_featured) return a.is_featured ? -1 : 1; // tie-breaker only
    return d;
  });
}

/** Code fallback for choosing the mode (section 8.2 step 6). */
export function chooseModeInCode(
  lastStopToDepartureMin: number | null,
  lastStopEndsAt: number | null,
  collectBy: number,
): PlanMode {
  if (lastStopToDepartureMin == null) return 'near_departure';
  const endsCloseToCollect = lastStopEndsAt == null || Math.abs(collectBy - lastStopEndsAt) <= 2 * 3_600_000;
  return lastStopToDepartureMin > 20 && endsCloseToCollect ? 'near_last_stop' : 'near_departure';
}

/** Reason codes chosen in code (used when AI is unavailable, and to validate AI choices). */
export function codeReasons(c: Candidate, ctx: RankContext, all: Candidate[]): ReasonCode[] {
  const out: ReasonCode[] = [];
  if (c.is_24h) out.push('open_24_7');
  else if (c.closes_at && new Date(c.closes_at).getTime() - c.collect_by > 4 * 3_600_000) out.push('open_late');
  if (ctx.mode === 'near_last_stop' && c.from_last_stop_min <= 10) out.push('near_last_stop');
  if (ctx.mode === 'near_departure' && c.to_departure_min <= 15) out.push('near_departure');
  const minDetour = Math.min(...all.map((x) => x.detour_min));
  if (c.detour_min <= minDetour + 2) out.push('short_detour');
  if (c.rating_avg >= 4.5 && c.rating_count >= 10) out.push('top_rated');
  if (c.careful_rate >= 0.3) out.push('careful_reviews');
  if (c.has_offer) out.push('has_offer');
  return out.slice(0, 2);
}

/** Keep only allowed codes the spot actually qualifies for. */
export function validateReasons(codes: string[], c: Candidate, ctx: RankContext, all: Candidate[]): ReasonCode[] {
  const allowed = new Set<ReasonCode>([...codeReasons(c, ctx, all), ...(qualifying(c, ctx) as ReasonCode[])]);
  const out = codes.filter((x): x is ReasonCode => (REASON_CODES as readonly string[]).includes(x) && allowed.has(x as ReasonCode));
  return (out.length ? out : codeReasons(c, ctx, all)).slice(0, 2);
}

function qualifying(c: Candidate, ctx: RankContext): string[] {
  const q: string[] = ['short_detour'];
  if (c.is_24h) q.push('open_24_7');
  if (c.closes_at && c.closes_at - c.collect_by > 3 * 3_600_000) q.push('open_late');
  if (c.from_last_stop_min <= 15) q.push('near_last_stop');
  if (c.to_departure_min <= 20) q.push('near_departure');
  if (c.rating_avg >= 4.3) q.push('top_rated');
  if (c.has_offer) q.push('has_offer');
  if (c.careful_rate >= 0.2) q.push('careful_reviews');
  void ctx;
  return q;
}

/** Reject an AI sentence that contains a number or time not present in the allowed inputs. */
export function sentenceIsGrounded(sentence: string, allowedNumbers: string[]): boolean {
  const nums = sentence.match(/\d+([:.,]\d+)?/g) ?? [];
  const allowed = new Set(allowedNumbers.map((n) => n.replace(/^0+(\d)/, '$1')));
  return nums.every((n) => allowed.has(n.replace(/^0+(\d)/, '$1')));
}
