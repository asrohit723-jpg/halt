// Domain helpers shared by the Edge Functions.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';

import { env, fromDbError, HttpError, must } from './http.ts';
import { cryptoProvider as _cp, idem, recordBagHours, stripe } from './stripe.ts';
import type { HoursRow } from './logic/hours.ts';
import { localDateString, type SpotForFilter } from './logic/ranking.ts';
import { normaliseBookingCode, signBookingQr, verifyBookingQr } from './logic/codes.ts';
import { captureAmount, coinMoney, coinsFor, priceForBag, revenueSplit, rewardCoins, spotPricing, type MarketPricing } from './logic/pricing.ts';
export { spotPricing };
import type { Transport } from './logic/collectBy.ts';
import { SLOT_HOLDING_STATUSES } from './logic/slots.ts';
void _cp;

export interface Market extends MarketPricing {
  code: string;
  transport_buffers: Record<Transport, number>;
  safety_margin_min: number;
  photo_retention_days: number;
  credit_packs: number[];
  coin_value: number;
  tax_label: string;
  default_timezone: string;
}

/** Market prices for a booking at a spot (the spot's own price, if its host set one). */
export async function getSpotMarket(db: SupabaseClient, code: string, spotId: string | null | undefined): Promise<Market> {
  const m = await getMarket(db, code);
  if (!spotId) return m;
  const { data } = await db.from('spots').select('price_first_block').eq('id', spotId).maybeSingle();
  return spotPricing(m, data);
}

const marketCache = new Map<string, { at: number; m: Market }>();

export async function getMarket(db: SupabaseClient, code: string): Promise<Market> {
  const c = marketCache.get(code);
  if (c && Date.now() - c.at < 60_000) return c.m;
  const m = must(await db.from('markets').select('*').eq('code', code).single()) as Market;
  m.tax_rate = Number(m.tax_rate);
  marketCache.set(code, { at: Date.now(), m });
  return m;
}

export async function addEvent(
  db: SupabaseClient,
  bookingId: string,
  type: string,
  actorId: string | null,
  detail: Record<string, unknown> = {},
  bagId: string | null = null,
) {
  const { error } = await db.from('custody_events').insert({ booking_id: bookingId, bag_id: bagId, type, actor_id: actorId, detail });
  if (error) console.error('custody event failed', error.message);
}

export async function transition(db: SupabaseClient, bookingId: string, to: string) {
  const { data, error } = await db.rpc('booking_transition', { p_booking: bookingId, p_to: to });
  if (error) throw fromDbError(error);
  return data;
}

/** Spots with their hours and slot-holding bookings, ready for the hard filters. */
export async function spotsForFilter(
  db: SupabaseClient,
  query: { ids?: string[]; bbox?: { minLat: number; maxLat: number; minLng: number; maxLng: number }; market?: string },
  from: number,
  to: number,
) {
  let q = db
    .from('spots')
    .select(
      'id, owner_id, market_code, name, type, lat_approx, lng_approx, landmark, timezone, capacity, status, closed_today_date, full_today_date, held_outside_halt, held_outside_date, offer_text, storefront_photo, rating_avg, rating_count, ai_summary, ai_summary_translations, is_featured, is_24h, price_first_block, is_demo, city, spot_hours(weekday, opens, closes)',
    )
    .eq('status', 'approved');
  if (query.ids) q = q.in('id', query.ids);
  if (query.market) q = q.eq('market_code', query.market);
  if (query.bbox)
    q = q
      .gte('lat_approx', query.bbox.minLat)
      .lte('lat_approx', query.bbox.maxLat)
      .gte('lng_approx', query.bbox.minLng)
      .lte('lng_approx', query.bbox.maxLng);
  const spots = must(await q.limit(200)) as any[];
  if (!spots.length) return [];
  const ids = spots.map((s) => s.id);
  const bookings = must(
    await db
      .from('bookings')
      .select('id, spot_id, status, bag_count, drop_at, collect_by, handover_until, bags(released_at)')
      .in('spot_id', ids)
      .in('status', SLOT_HOLDING_STATUSES as unknown as string[])
      .lt('drop_at', new Date(to).toISOString()),
  ) as any[];
  return spots.map((s) => {
    const own = bookings.filter((b) => b.spot_id === s.id);
    const today = localDateString(from, s.timezone);
    const f: SpotForFilter & { raw: any } = {
      id: s.id,
      status: s.status,
      timezone: s.timezone,
      is_24h: s.is_24h,
      capacity: s.capacity,
      held_outside_halt: s.held_outside_date === today ? s.held_outside_halt : 0,
      closed_today_date: s.closed_today_date,
      full_today_date: s.full_today_date,
      hours: (s.spot_hours ?? []).map((h: any) => ({ weekday: h.weekday, opens: h.opens, closes: h.closes })) as HoursRow[],
      bookings: own.map((b) => ({
        id: b.id,
        status: b.status,
        bag_count: b.bag_count - (b.bags ?? []).filter((g: any) => g.released_at).length,
        drop_at: Date.parse(b.drop_at),
        collect_by: Math.max(Date.parse(b.collect_by), b.handover_until ? Date.parse(b.handover_until) : 0),
      })),
      raw: s,
    };
    return f;
  });
}

export async function qrFor(bookingId: string) {
  return signBookingQr(bookingId, env('QR_SIGNING_SECRET'));
}

/** Resolves a scanned QR or a typed booking code to a booking the host owns. */
export async function bookingForHost(db: SupabaseClient, hostId: string, ref: { qr?: string; code?: string }) {
  let id: string | null = null;
  if (ref.qr) {
    id = await verifyBookingQr(ref.qr, env('QR_SIGNING_SECRET'));
    if (!id) throw new HttpError(400, 'bad_qr', 'This QR code is not a valid Halt booking.');
  }
  let q = db.from('bookings').select('*, spots!bookings_spot_id_fkey(id, owner_id, name, timezone, market_code)');
  if (id) q = q.eq('id', id);
  else if (ref.code) q = q.eq('booking_code', normaliseBookingCode(ref.code));
  else throw new HttpError(400, 'invalid_input');
  const b = must(await q.maybeSingle()) as any;
  if (!b) throw new HttpError(404, 'not_found', 'No booking with this code.');
  if (b.spots.owner_id !== hostId) throw new HttpError(403, 'not_your_spot', 'This booking is for another spot.');
  return b;
}

export async function bookingForTraveller(db: SupabaseClient, userId: string, bookingId: string) {
  const b = must(
    await db.from('bookings').select('*, spots!bookings_spot_id_fkey(id, owner_id, name, timezone, market_code)').eq('id', bookingId).maybeSingle(),
  ) as any;
  if (!b || b.traveller_id !== userId) throw new HttpError(404, 'not_found');
  return b;
}

export async function holdPayment(db: SupabaseClient, bookingId: string) {
  const { data } = await db
    .from('payments')
    .select('*')
    .eq('booking_id', bookingId)
    .eq('kind', 'hold')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as any;
}

/** Cancels the card hold for a booking (cancel, reject without move, no-show, expiry). */
export async function cancelHold(db: SupabaseClient, bookingId: string, reason: string) {
  // Coins taken at booking go back to the wallet (no-op when the booking used none).
  const refunded = await db.rpc('refund_booking_coins', { p_booking: bookingId });
  if (refunded.error) console.warn('refund coins', refunded.error.message);
  else if ((refunded.data as number) > 0) await addEvent(db, bookingId, 'coins_refunded', null, { coins: refunded.data });
  const p = await holdPayment(db, bookingId);
  if (!p?.stripe_payment_intent_id) {
    // No PaymentIntent yet (Checkout not completed): expire the Checkout Session instead.
    if (p?.stripe_checkout_session_id && p.status === 'created') {
      try {
        await stripe().checkout.sessions.expire(p.stripe_checkout_session_id);
      } catch {
        /* already expired or completed */
      }
      await db.from('payments').update({ status: 'expired' }).eq('id', p.id);
    }
    return;
  }
  if (['canceled', 'captured', 'succeeded'].includes(p.status)) return;
  try {
    await stripe().paymentIntents.cancel(
      p.stripe_payment_intent_id,
      { cancellation_reason: reason === 'abandoned' ? 'abandoned' : 'requested_by_customer' },
      { idempotencyKey: idem(bookingId, 'cancel') },
    );
  } catch (e) {
    console.warn('cancel hold', (e as Error).message);
  }
  await db.from('payments').update({ status: 'canceled' }).eq('id', p.id);
}

/**
 * A traveller who never came by their pick-up time. The booking is never cancelled for lateness; once
 * the pick-up time has passed without a check-in, Halt charges the first block per bag (the space was
 * kept for them), splits it with the host like any stay and releases the rest of the hold.
 * Company (Teams) and coin bookings are simply closed with nothing charged.
 */
export async function chargeNoShow(db: SupabaseClient, b: any) {
  const m = await getSpotMarket(db, b.market_code, b.spot_id);
  const hold = await holdPayment(db, b.id);
  const pi = hold?.stripe_payment_intent_id as string | undefined;
  let charged = 0;
  if (!b.billed_to_team_id && pi && !['canceled', 'captured', 'succeeded'].includes(hold.status)) {
    const fee = Math.min(captureAmount(m, m.first_block_price * b.bag_count).amount, hold.held_amount);
    try {
      const res = await stripe().paymentIntents.capture(pi, { amount_to_capture: fee }, { idempotencyKey: idem(b.id, 'no_show') });
      charged = res.amount_received ?? fee;
      await db.from('payments').update({ status: 'captured', captured_amount: charged, stripe_charge_id: (res.latest_charge as string) ?? null }).eq('id', hold.id);
    } catch (e) {
      console.warn('no-show capture', (e as Error).message);
    }
  }
  if (!charged) await cancelHold(db, b.id, 'abandoned');
  await transition(db, b.id, 'expired');
  await db.from('bookings').update({ final_amount: charged }).eq('id', b.id);
  if (charged) {
    const split = revenueSplit(m, charged, b.bag_count);
    const { data: spot } = await db.from('spots').select('owner_id').eq('id', b.spot_id).single();
    const availableAt = new Date(Date.now() + 24 * 3_600_000).toISOString();
    await db.from('ledger_entries').insert([
      { booking_id: b.id, host_id: spot?.owner_id, party: 'host', amount: split.host, currency: b.currency, status: 'on_hold', available_at: availableAt },
      { booking_id: b.id, party: 'platform', amount: split.platform, currency: b.currency, status: 'on_hold', available_at: availableAt },
    ]);
  }
  await addEvent(db, b.id, 'expired', null, { reason: 'no_show', charged });
  return charged;
}

/** Prices one bag from its own check-in to its release. */
/** When a bag's bill starts: the booked drop-off time if the traveller arrived late, else check-in. */
export function billingStart(checkedInAt: string, bookedDropAt?: string | null): string {
  if (!bookedDropAt) return checkedInAt;
  return Date.parse(bookedDropAt) < Date.parse(checkedInAt) ? bookedDropAt : checkedInAt;
}

export function bagPrice(m: MarketPricing, checkedInAt: string, releasedAt: number) {
  return priceForBag(m, releasedAt - Date.parse(checkedInAt));
}

/** Whole hours one bag was stored (any part of an hour counts, minimum 1): what the meter is sent. */
export function bagHoursOf(g: { checked_in_at: string; released_at?: string | null }): number {
  return Math.max(1, Math.ceil((Date.parse(g.released_at ?? new Date().toISOString()) - Date.parse(g.checked_in_at)) / 3_600_000));
}

/**
 * Sends one bag's meter event to the company's Stripe Customer (identifier = the bag ID, so retries
 * never count twice) and records meter_sent_at. Used at release and by the scheduler's retry job.
 */
export async function meterTeamBag(db: SupabaseClient, customerId: string | null, bag: { id: string; checked_in_at: string; released_at?: string | null }) {
  const r = await recordBagHours(customerId, bagHoursOf(bag), `halt:bag:${bag.id}`);
  if (r.ok) await db.from('bags').update({ meter_sent_at: new Date().toISOString() }).eq('id', bag.id);
  return r.ok;
}

/**
 * Halt for Teams: nothing is captured. Each released bag sends one meter event to the company's Stripe
 * Customer (value = that bag's hours, identifier = the bag ID). Bags whose event fails keep
 * meter_sent_at = null and the scheduler resends them. A cancelled team is not metered: the booking
 * is flagged 'team_canceled' (host share stays on hold) and a 'team_unbilled' event is written so the
 * Halt team can follow up. A 'past_due' team is still metered, because Stripe retries the invoice.
 * The host's share goes to the ledger as for any other booking.
 */
async function settleTeamBooking(
  db: SupabaseClient, b: any, m: Market, bags: any[], total: number, hoursOf: (g: any) => number, actorId: string | null,
) {
  const { data: team } = await db.from('teams').select('name, status, stripe_customer_id').eq('id', b.billed_to_team_id).maybeSingle();
  const canceled = !team || team.status === 'canceled';
  let teamBagHours = 0;
  let sent = 0;
  for (const g of bags) {
    teamBagHours += hoursOf(g);
    if (canceled || g.meter_sent_at) continue;
    if (await meterTeamBag(db, team?.stripe_customer_id ?? null, g)) sent++;
  }
  const split = revenueSplit(m, total, b.bag_count);
  const availableAt = b.flagged || canceled ? null : new Date(Date.now() + 24 * 3_600_000).toISOString();
  const { count } = await db.from('ledger_entries').select('id', { count: 'exact', head: true }).eq('booking_id', b.id);
  if (!count) {
    await db.from('ledger_entries').insert([
      { booking_id: b.id, host_id: b.spots.owner_id, party: 'host', amount: split.host, currency: b.currency, status: 'on_hold', available_at: availableAt },
      { booking_id: b.id, party: 'platform', amount: split.platform, currency: b.currency, status: 'on_hold', available_at: availableAt },
    ]);
  }
  const now = new Date().toISOString();
  if (b.status !== 'released') await transition(db, b.id, 'released');
  await db
    .from('bookings')
    .update({
      final_amount: total, credits_used: 0, released_at: now, team_bag_hours: teamBagHours,
      ...(canceled ? { flagged: true, flag_reason: 'team_canceled', flag_clears_at: null } : {}),
    })
    .eq('id', b.id);
  if (canceled) await addEvent(db, b.id, 'team_unbilled', actorId, { team: team?.name ?? null, bag_hours: teamBagHours, reason: 'team_canceled' });
  else await addEvent(db, b.id, 'team_billed', actorId, { team: team?.name ?? null, bag_hours: teamBagHours, meter_events: sent, pending: bags.length - sent });
  return {
    total, from_credits: 0, coins_used: 0, coins_earned: 0, from_card: 0, captured: 0, hold: 0,
    host_earned: split.host, tax: split.tax, tax_rate: m.tax_rate, tax_label: m.tax_label, currency: b.currency,
    raised_to_minimum: false, payment_failed: false, team: team?.name ?? null, team_bag_hours: teamBagHours,
    team_unbilled: canceled, meter_pending: canceled ? 0 : bags.length - sent,
  };
}

/**
 * Runs after the last bag is released: credits first, then capture the remainder on the hold,
 * charge anything above the hold off-session, write the ledger and the meter event.
 * Never throws for payment failures: the bags are already released.
 */
export async function settleBooking(db: SupabaseClient, bookingId: string, actorId: string | null) {
  const b = must(await db.from('bookings').select('*, spots!bookings_spot_id_fkey(owner_id)').eq('id', bookingId).single()) as any;
  const m = await getSpotMarket(db, b.market_code, b.spot_id);
  const bags = must(await db.from('bags').select('id, amount, checked_in_at, released_at, meter_sent_at').eq('booking_id', bookingId)) as any[];
  const total = bags.reduce((a, g) => a + (g.amount ?? 0), 0);
  const hoursOf = bagHoursOf;
  const bagHours = bags.reduce((a, g) => a + hoursOf(g), 0);

  if (b.billed_to_team_id) return settleTeamBooking(db, b, m, bags, total, hoursOf, actorId);

  // Halt Coins, only when the traveller chose to pay with them: held coins first, then the wallet.
  const cv = m.coin_value || 100;
  let coinsUsed = 0;
  let fromCredits = 0; // money value of the coins used
  if (b.traveller_id && (b.use_coins || b.coins_held > 0)) {
    const r = await db.rpc('settle_booking_coins', { p_booking: bookingId, p_need: coinsFor(total, cv) });
    if (r.error) console.warn('settle coins', r.error.message);
    else coinsUsed = r.data as number;
    fromCredits = coinMoney(coinsUsed, cv, total);
  }
  const hold = await holdPayment(db, bookingId);
  // A promo code entered at Checkout comes off what the traveller pays; Halt covers it, the host's share is unchanged.
  const discount = Math.min(hold?.discount_amount ?? 0, total - fromCredits);
  let fromCard = total - fromCredits - discount;
  const cap = captureAmount(m, fromCard);
  const raisedToMinimum = cap.raisedToMinimum;
  fromCard = fromCard > 0 ? cap.amount : 0;

  let captured = 0;
  let failed = false;
  let stripeFee = 0;
  const pi = hold?.stripe_payment_intent_id as string | undefined;
  try {
    if (fromCard === 0) {
      // Fully paid with coins: release the card hold if there is one.
      if (pi) {
        await stripe().paymentIntents.cancel(pi, {}, { idempotencyKey: idem(bookingId, 'cancel_covered') });
        await db.from('payments').update({ status: 'canceled' }).eq('id', hold.id);
      }
    } else if (!pi) {
      throw new Error('no payment intent');
    } else {
      const onHold = Math.min(fromCard, hold.held_amount);
      const res = await stripe().paymentIntents.capture(
        pi,
        { amount_to_capture: onHold, expand: ['latest_charge.balance_transaction'] },
        { idempotencyKey: idem(bookingId, 'capture') },
      );
      captured = res.amount_received ?? onHold;
      const charge = res.latest_charge as any;
      const bt = charge?.balance_transaction;
      if (bt && typeof bt === 'object') stripeFee += bt.fee ?? 0;
      await db
        .from('payments')
        .update({ status: 'captured', captured_amount: captured, stripe_charge_id: typeof charge === 'string' ? charge : (charge?.id ?? null) })
        .eq('id', hold.id);

      const above = fromCard - onHold;
      if (above > 0) {
        // Extension, overnight or overstay beyond the hold: charge the saved card off-session.
        const full = await stripe().paymentIntents.retrieve(pi);
        const over = await stripe().paymentIntents.create(
          {
            amount: above,
            currency: b.currency.toLowerCase(),
            customer: (full.customer as string) ?? undefined,
            payment_method: (full.payment_method as string) ?? undefined,
            off_session: true,
            confirm: true,
            metadata: { booking_id: bookingId, kind: 'overage' },
          },
          { idempotencyKey: idem(bookingId, 'overage') },
        );
        await db.from('payments').insert({
          booking_id: bookingId, user_id: b.traveller_id, stripe_payment_intent_id: over.id, kind: 'overage',
          status: over.status, held_amount: 0, captured_amount: over.status === 'succeeded' ? above : 0, currency: b.currency,
        });
        if (over.status !== 'succeeded') throw new Error(`overage ${over.status}`);
        captured += above;
      }
    }
  } catch (e) {
    console.warn('settle payment failed', (e as Error).message);
    failed = true;
  }

  // Ledger: split the full price (credits included). The host is paid regardless of card failure.
  const split = revenueSplit(m, total, b.bag_count);
  const availableAt = b.flagged ? null : new Date(Date.now() + 24 * 3_600_000).toISOString();
  const { count: ledgerRows } = await db.from('ledger_entries').select('id', { count: 'exact', head: true }).eq('booking_id', bookingId);
  if (!ledgerRows) await db.from('ledger_entries').insert([
    { booking_id: bookingId, host_id: b.spots.owner_id, party: 'host', amount: split.host, currency: b.currency, status: 'on_hold', available_at: availableAt },
    { booking_id: bookingId, party: 'platform', amount: split.platform - stripeFee - discount, currency: b.currency, status: 'on_hold', available_at: availableAt },
    ...(stripeFee ? [{ booking_id: bookingId, party: 'stripe_fee', amount: stripeFee, currency: b.currency, status: 'paid' }] : []),
  ]);

  const now = new Date().toISOString();
  if (failed) {
    if (b.status !== 'payment_failed') await transition(db, bookingId, 'payment_failed');
    await db.from('bookings').update({ final_amount: total, credits_used: fromCredits, released_at: now }).eq('id', bookingId);
    if (b.traveller_id) await db.from('profiles').update({ blocked_reason: 'payment_failed' }).eq('user_id', b.traveller_id);
    await addEvent(db, bookingId, 'payment_failed', actorId, { amount: fromCard });
  } else {
    await transition(db, bookingId, 'released');
    await db.from('bookings').update({ final_amount: total, credits_used: fromCredits, released_at: now }).eq('id', bookingId);
    await addEvent(db, bookingId, 'payment_captured', actorId, { amount: captured, credits: fromCredits, coins: coinsUsed, raised_to_minimum: raisedToMinimum });
  }

  // Reward: 5 % back in coins on what was paid by card.
  let coinsEarned = 0;
  if (!failed && b.traveller_id && captured > 0) {
    const r = await db.rpc('reward_booking_coins', { p_booking: bookingId, p_coins: rewardCoins(captured, cv) });
    if (r.error) console.warn('reward coins', r.error.message);
    else coinsEarned = r.data as number;
  }

  // Usage meter (bag-hours) tied to the Stripe Customer.
  if (b.traveller_id) {
    const { data: prof } = await db.from('profiles').select('stripe_customer_id').eq('user_id', b.traveller_id).maybeSingle();
    await recordBagHours(prof?.stripe_customer_id ?? null, bagHours, `halt:${bookingId}:bag_hours`);
  }

  return {
    total,
    from_credits: fromCredits,
    coins_used: coinsUsed,
    coins_earned: coinsEarned,
    from_card: failed ? 0 : fromCard,
    discount,
    captured,
    hold: b.hold_amount,
    host_earned: split.host,
    tax: split.tax,
    tax_rate: m.tax_rate,
    tax_label: m.tax_label,
    currency: b.currency,
    raised_to_minimum: raisedToMinimum,
    payment_failed: failed,
  };
}
