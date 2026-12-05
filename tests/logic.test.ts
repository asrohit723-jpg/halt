import { describe, expect, it } from 'vitest';
import {
  closingTimeAfter,
  isOpenAt,
  isOpenThroughout,
  zonedToUtc,
  type HoursRow,
} from '../supabase/functions/_shared/logic/hours.ts';
import {
  applyCredits,
  captureAmount,
  coinMoney,
  coinsFor,
  packCoins,
  rewardCoins,
  holdAmount,
  priceForBag,
  revenueSplit,
  taxPortion,
  type MarketPricing,
} from '../supabase/functions/_shared/logic/pricing.ts';
import { computeCollectBy, rollForwardIfPast } from '../supabase/functions/_shared/logic/collectBy.ts';
import { freeSlots } from '../supabase/functions/_shared/logic/slots.ts';
import {
  generateBookingCode,
  generatePickupCode,
  hashPickupCode,
  isTagCode,
  signBookingQr,
  verifyBookingQr,
} from '../supabase/functions/_shared/logic/codes.ts';
import { canTransition } from '../supabase/functions/_shared/logic/stateMachine.ts';
import { onHoldAuthorised } from '../supabase/functions/_shared/logic/webhook.ts';
import {
  chooseModeInCode,
  hardFilter,
  rankCandidates,
  sentenceIsGrounded,
  type Candidate,
} from '../supabase/functions/_shared/logic/ranking.ts';

const H = 3_600_000;
const IN: MarketPricing = {
  currency: 'INR',
  first_block_price: 4900,
  first_block_hours: 2,
  hourly_price: 2500,
  daily_cap: 19900,
  host_min_per_bag: 2500,
  tax_rate: 0.18,
  stripe_min_charge: 5000,
};
const TZ = 'Asia/Kolkata';
// Monday 2026-12-07 in Chennai
const local = (d: number, hh: number, mm = 0) => zonedToUtc(2026, 12, d, hh * 60 + mm, TZ);

describe('pricing', () => {
  it('matches the PRD examples for one bag in India', () => {
    expect(priceForBag(IN, 2 * H)).toBe(4900);
    expect(priceForBag(IN, 6 * H)).toBe(14900);
    expect(priceForBag(IN, 8 * H)).toBe(19900);
    expect(priceForBag(IN, 20 * H)).toBe(19900);
  });
  it('counts any part of an hour as a full hour', () => {
    expect(priceForBag(IN, 2 * H + 60_000)).toBe(4900 + 2500);
    expect(priceForBag(IN, 1)).toBe(4900);
  });
  it('caps per 24-hour block (overnight)', () => {
    expect(priceForBag(IN, 24 * H)).toBe(19900);
    expect(priceForBag(IN, 26 * H)).toBe(19900 + 4900);
    expect(priceForBag(IN, 48 * H)).toBe(2 * 19900);
  });
  it('demo: 2 bags for 6 hours = ₹298, host keeps 80 % of the price before tax', () => {
    const total = 2 * priceForBag(IN, 6 * H);
    expect(total).toBe(29800);
    const s = revenueSplit(IN, total, 2);
    expect(s.net + s.tax).toBe(total);
    expect(s.host + s.platform).toBe(s.net);
    expect(s.host).toBeGreaterThanOrEqual(2 * IN.host_min_per_bag);
    expect(s.host).toBe(Math.round(s.net * 0.8));
  });
  it('computes hold, tax, minimum and credits', () => {
    expect(holdAmount(IN, 2, 0, 6 * H)).toBe(39800);
    expect(holdAmount(IN, 1, 0, 30 * H)).toBe(2 * 19900);
    expect(holdAmount(IN, 1, 0, 200 * H)).toBe(3 * 19900);
    expect(taxPortion(11800, 0.18)).toBe(1800);
    expect(captureAmount(IN, 1000)).toEqual({ amount: 5000, raisedToMinimum: true });
    expect(applyCredits(29800, 50000)).toEqual({ fromCredits: 29800, fromCard: 0 });
    expect(applyCredits(29800, 20000)).toEqual({ fromCredits: 20000, fromCard: 9800 });
  });
  it('converts Halt Coins', () => {
    expect(coinsFor(19900, 100)).toBe(199); // ₹199 = 199 coins
    expect(coinsFor(19950, 100)).toBe(200); // part of a coin counts as a coin
    expect(coinsFor(900, 1)).toBe(900); // £9 = 900 coins
    expect(coinMoney(200, 100, 19950)).toBe(19950);
    expect(packCoins(10000, 100)).toBe(100);
    expect(packCoins(50000, 100)).toBe(525);
    expect(packCoins(100000, 100)).toBe(1100);
    expect(packCoins(500, 1)).toBe(525);
    expect(rewardCoins(19900, 100)).toBe(9); // 5 % of ₹199
    expect(rewardCoins(0, 100)).toBe(0);
  });
});

describe('collect-by', () => {
  it('computes the demo breakdown', () => {
    const dep = local(7, 21);
    const r = computeCollectBy(dep, 'domestic_flight', 50);
    expect(r.collectBy).toBe(local(7, 17, 55));
    expect(r.bufferMin).toBe(120);
  });
  it('rolls a past time to tomorrow', () => {
    const now = local(7, 22);
    const r = rollForwardIfPast(local(7, 21), now);
    expect(r.rolled).toBe(true);
    expect(r.t).toBe(local(8, 21));
  });
});

describe('hours with midnight spill', () => {
  // Monday 18:00–02:00 only
  const hours: HoursRow[] = [{ weekday: 1, opens: '18:00', closes: '02:00' }];
  it('is open Monday evening and Tuesday early morning', () => {
    expect(isOpenAt(hours, TZ, local(7, 19))).toBe(true);
    expect(isOpenAt(hours, TZ, local(8, 1, 30))).toBe(true);
    expect(isOpenAt(hours, TZ, local(8, 2, 0))).toBe(false);
    expect(isOpenAt(hours, TZ, local(7, 17))).toBe(false);
  });
  it('is open throughout across midnight and reports closing time', () => {
    expect(isOpenThroughout(hours, TZ, local(7, 20), local(8, 1))).toBe(true);
    expect(isOpenThroughout(hours, TZ, local(7, 20), local(8, 3))).toBe(false);
    expect(closingTimeAfter(hours, TZ, local(7, 20))).toBe(local(8, 2));
  });
  it('treats a Sunday spill into Monday correctly', () => {
    const sun: HoursRow[] = [{ weekday: 0, opens: '22:00', closes: '03:00' }];
    expect(isOpenAt(sun, TZ, local(7, 2))).toBe(true); // Monday 02:00 from Sunday
  });
  it('merges adjacent days', () => {
    const all: HoursRow[] = [0, 1, 2, 3, 4, 5, 6].map((w) => ({ weekday: w, opens: '00:00', closes: '24:00' }));
    expect(isOpenThroughout(all, TZ, local(7, 10), local(9, 10))).toBe(true);
  });
});

describe('slots', () => {
  it('subtracts outside holds and overlapping bookings only', () => {
    const b = [
      { status: 'reserved', bag_count: 2, drop_at: 10, collect_by: 20 },
      { status: 'reserved', bag_count: 5, drop_at: 30, collect_by: 40 },
      { status: 'cancelled', bag_count: 9, drop_at: 10, collect_by: 20 },
      { status: 'checked_in', bag_count: 1, drop_at: 0, collect_by: 5 }, // still inside
    ];
    expect(freeSlots(10, 1, b, 15, 25)).toBe(10 - 1 - 2 - 1);
  });
});

describe('codes', () => {
  it('signs and verifies the booking QR', async () => {
    const id = '7b0d5c56-8a59-4c1e-9d1a-3b3c1c1f9e10';
    const qr = await signBookingQr(id, 'secret-1');
    expect(await verifyBookingQr(qr, 'secret-1')).toBe(id);
    expect(await verifyBookingQr(qr, 'secret-2')).toBeNull();
    expect(await verifyBookingQr(qr.replace('7b0d', '7b0e'), 'secret-1')).toBeNull();
  });
  it('creates 6-digit pickup codes and stable hashes', async () => {
    const c = generatePickupCode();
    expect(c).toMatch(/^\d{6}$/);
    const h1 = await hashPickupCode(c, 'b1', 'pep');
    expect(await hashPickupCode(c, 'b1', 'pep')).toBe(h1);
    expect(await hashPickupCode(c, 'b2', 'pep')).not.toBe(h1);
  });
  it('validates tag and booking codes', () => {
    expect(isTagCode('HT-7K2M9Q')).toBe(true);
    expect(isTagCode('HT-7K2M9O')).toBe(false); // O is not in the alphabet
    expect(generateBookingCode()).toMatch(/^[A-Z2-9]{6}$/);
  });
});

describe('state machine', () => {
  it('allows only forward transitions', () => {
    expect(canTransition('pending_payment', 'reserved')).toBe(true);
    expect(canTransition('reserved', 'checked_in')).toBe(true);
    expect(canTransition('checked_in', 'released')).toBe(true);
    expect(canTransition('released', 'reserved')).toBe(false);
    expect(canTransition('checked_in', 'cancelled')).toBe(false);
    expect(canTransition('pending_payment', 'released')).toBe(false);
  });
});

describe('filters and ranking', () => {
  const base = {
    id: 's1',
    status: 'approved',
    timezone: TZ,
    is_24h: false,
    capacity: 3,
    held_outside_halt: 0,
    closed_today_date: null,
    full_today_date: null,
    hours: [1, 2].map((w) => ({ weekday: w, opens: '09:00', closes: '19:00' })),
    bookings: [],
  };
  it('drops a spot that closes too early or has too few slots', () => {
    expect(hardFilter(base, 2, local(7, 12), local(7, 18, 30)).reason).toBe('closes_before_pickup'); // 18:30 + 60 min > 19:00
    expect(hardFilter(base, 2, local(7, 12), local(7, 17, 40)).ok).toBe(true);
  });
  it('keeps spots that pass', () => {
    const r = hardFilter({ ...base, hours: [{ weekday: 1, opens: '09:00', closes: '24:00' }] }, 2, local(7, 12), local(7, 17, 40));
    expect(r.ok).toBe(true);
    expect(hardFilter({ ...base, capacity: 1 }, 2, local(7, 12), local(7, 13)).reason).toBe('no_slots');
    expect(hardFilter({ ...base, closed_today_date: '2026-12-07' }, 1, local(7, 12), local(7, 13)).reason).toBe(
      'closed_today',
    );
    expect(hardFilter(base, 1, local(7, 8), local(7, 13)).reason).toBe('closed_at_drop');
  });
  it('ranks by detour, rating and penalties, featured only as tie-breaker', () => {
    const mk = (id: string, o: Partial<Candidate>): Candidate => ({
      id,
      rating_avg: 4.5,
      rating_count: 20,
      is_24h: false,
      is_featured: false,
      has_offer: false,
      penalty_rate: 0,
      careful_rate: 0,
      price: 10000,
      free_slots: 5,
      closes_at: null,
      to_departure_min: 40,
      from_last_stop_min: 5,
      detour_min: 5,
      collect_by: 0,
      ...o,
    });
    const ctx = { mode: 'near_last_stop' as const, departureAt: 0, departureLocalHour: 21 };
    const r = rankCandidates(
      [mk('far', { detour_min: 25, from_last_stop_min: 25, is_featured: true }), mk('near', {}), mk('bad', { penalty_rate: 0.3 })],
      ctx,
    );
    expect(r.map((x) => x.id)).toEqual(['near', 'bad', 'far']);
  });
  it('chooses the mode in code', () => {
    expect(chooseModeInCode(45, null, 0)).toBe('near_last_stop');
    expect(chooseModeInCode(10, null, 0)).toBe('near_departure');
  });
  it('detects ungrounded numbers in AI sentences', () => {
    expect(sentenceIsGrounded('Drop near Marina beach, 6 min away', ['6'])).toBe(true);
    expect(sentenceIsGrounded('Leave at 7:30', ['6'])).toBe(false);
  });
});

describe('stripe webhook ordering', () => {
  it('confirms once, ignores duplicates and late events, cancels payments after expiry', () => {
    expect(onHoldAuthorised('pending_payment', 'requires_capture')).toBe('confirm');
    // the same event delivered twice: the booking is already reserved
    expect(onHoldAuthorised('reserved', 'requires_capture')).toBe('ignore');
    // out of order: authorisation arrives after the host accepted or after check-in
    expect(onHoldAuthorised('confirmed', 'requires_capture')).toBe('ignore');
    expect(onHoldAuthorised('checked_in', 'requires_capture')).toBe('ignore');
    expect(onHoldAuthorised('expired', 'requires_capture')).toBe('cancel_late_payment');
    expect(onHoldAuthorised('pending_payment', 'succeeded')).toBe('ignore');
  });
});

import { estimateBagHours, extensionExtraBagHours } from '../supabase/functions/_shared/logic/teams.ts';

describe('Halt for Teams: bag-hours of an extension', () => {
  const H = 3_600_000;
  const drop = Date.parse('2026-12-05T10:00:00Z');
  it('counts bags × whole hours, any part of an hour as an hour, at least 1', () => {
    expect(estimateBagHours(2, drop, drop + 6 * H)).toBe(12);
    expect(estimateBagHours(2, drop, drop + 6 * H + 60_000)).toBe(14);
    expect(estimateBagHours(3, drop, drop + 10 * 60_000)).toBe(3);
  });
  it('adds only the new hours for the bags still stored', () => {
    expect(extensionExtraBagHours(2, drop, drop + 6 * H, drop + 9 * H)).toBe(6); // 18 - 12
    expect(extensionExtraBagHours(1, drop, drop + 6 * H, drop + 6 * H + 30 * 60_000)).toBe(1); // 7 - 6
    expect(extensionExtraBagHours(2, drop, drop + 5.5 * H, drop + 6 * H)).toBe(0); // same whole hour
  });
  it('is never negative and is zero with no bags left', () => {
    expect(extensionExtraBagHours(2, drop, drop + 6 * H, drop + 4 * H)).toBe(0);
    expect(extensionExtraBagHours(0, drop, drop + 6 * H, drop + 12 * H)).toBe(0);
  });
});
