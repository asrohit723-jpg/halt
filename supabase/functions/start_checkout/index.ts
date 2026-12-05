// start_checkout: atomic slot lock (pending_payment, 10 min) + Stripe Checkout with manual capture.
// With use_coins: if the wallet covers the whole hold, the coins are taken now and no card is needed;
// otherwise the card hold works as usual and coins are used first at pickup.
import { handler, HttpError, must, rateLimit, z } from '../_shared/http.ts';
import { addEvent, getMarket, spotPricing, transition } from '../_shared/booking.ts';
import { ensureCustomer, idem, returnPageUrl, safeAppReturn, stripe } from '../_shared/stripe.ts';
import { coinsFor, holdAmount } from '../_shared/logic/pricing.ts';
import { assertTeamCanBill, estimateBagHours, memberTeam } from '../_shared/teams.ts';

const Place = z.object({ name: z.string().max(120), lat: z.number(), lng: z.number() });

const shape = {
  spot_id: z.uuid(),
  bags: z.number().int().min(1).max(20),
  drop_at: z.iso.datetime({ offset: true }),
  collect_by: z.iso.datetime({ offset: true }),
  relaxed: z.boolean().optional(),
  return_base: z.string().max(300),
  use_coins: z.boolean().optional(),
  bill_team: z.boolean().optional(), // Halt for Teams: the company's subscription is the payment guarantee
  plan: z
    .object({
      departure: Place.nullable().optional(),
      departure_at: z.iso.datetime({ offset: true }).nullable().optional(),
      transport: z.enum(['domestic_flight', 'international_flight', 'train', 'bus', 'other']).nullable().optional(),
      stops: z.array(Place).max(6).optional(),
      language: z.string().max(5).optional(),
    })
    .strict()
    .optional(),
};

Deno.serve(
  handler({ name: 'start_checkout', shape }, async ({ body, user, db, ip }) => {
    await rateLimit(db, `pay:${user.id}`, 3, 60);
    await rateLimit(db, `pay-ip:${ip}`, 10, 3600);
    const { data: prof } = await db.from('profiles').select('name, blocked_reason, is_demo').eq('user_id', user.id).single();
    if (prof?.blocked_reason) throw new HttpError(403, 'blocked', 'Settle your unpaid charge before booking again.');

    const drop = Date.parse(body.drop_at);
    const collect = Date.parse(body.collect_by);
    if (collect <= drop) throw new HttpError(400, 'bad_window');
    if (drop < Date.now() - 15 * 60_000) throw new HttpError(400, 'drop_in_past');

    const spot = must(await db.from('spots').select('id, name, market_code, price_first_block').eq('id', body.spot_id).maybeSingle()) as any;
    if (!spot) throw new HttpError(404, 'not_found');
    const m = spotPricing(await getMarket(db, spot.market_code), spot);
    const hold = holdAmount(m, body.bags, drop, collect);
    const returnBase = safeAppReturn(body.return_base);
    const page = returnPageUrl();

    // Team billing, coins and card are mutually exclusive. Check the team before reserving any slots.
    const team = body.bill_team ? await memberTeam(db, user.id) : null;
    if (body.bill_team) {
      if (!team) throw new HttpError(409, 'team_not_active', 'You are not in a company account. Pay by card instead.');
      await assertTeamCanBill(db, team, estimateBagHours(body.bags, drop, collect));
    }

    const { data: booking, error } = await db.rpc('reserve_booking', {
      p_traveller: user.id,
      p_spot: body.spot_id,
      p_bags: body.bags,
      p_drop: new Date(drop).toISOString(),
      p_collect: new Date(collect).toISOString(),
      p_slack_min: body.relaxed ? 30 : 60,
      p_departure: body.plan?.departure_at ?? null,
      p_transport: body.plan?.transport ?? null,
      p_hold: hold,
      p_plan: body.plan ?? {},
      p_first_name: (prof?.name ?? user.email?.split('@')[0] ?? 'Guest').split(' ')[0].slice(0, 30),
      p_is_demo: !!prof?.is_demo,
    });
    if (error) {
      const m2 = /HALT:([a-z_]+)/.exec(error.message);
      throw new HttpError(409, m2?.[1] ?? 'reserve_failed', 'This spot just filled up or changed. Please pick another.');
    }
    const b = booking as any;

    if (team) {
      // No card hold: confirm the slots now; the bags are billed to the company's meter at release.
      await db.from('bookings').update({ billed_to_team_id: team.id, expires_at: null }).eq('id', b.id);
      await transition(db, b.id, 'reserved');
      await addEvent(db, b.id, 'paid', user.id, { team: team.name });
      return { booking_id: b.id, booking_code: b.booking_code, url: null, paid_with: 'team', team: team.name, hold: 0, currency: m.currency };
    }

    if (body.use_coins) {
      const need = coinsFor(hold, m.coin_value || 100);
      const { data: bal } = await db.from('credit_balances').select('amount').eq('user_id', user.id).eq('currency', 'HLC').maybeSingle();
      if ((bal?.amount ?? 0) >= need) {
        const r = await db.rpc('hold_booking_coins', { p_booking: b.id, p_coins: need });
        if (!r.error) {
          await transition(db, b.id, 'reserved');
          await db.from('bookings').update({ expires_at: null }).eq('id', b.id);
          await addEvent(db, b.id, 'paid', user.id, { coins: need });
          return { booking_id: b.id, booking_code: b.booking_code, url: null, paid_with: 'coins', coins: need, hold, currency: m.currency };
        }
      }
      // Not enough coins for the whole hold: card hold now, coins first at pickup.
      await db.from('bookings').update({ use_coins: true }).eq('id', b.id);
    }

    const customer = await ensureCustomer(db, user.id, user.email);
    const ret = (extra: string) => `${page}?booking=${b.id}${extra}&app=${encodeURIComponent(returnBase)}`;
    const session = await stripe().checkout.sessions.create(
      {
        mode: 'payment',
        customer,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: m.currency.toLowerCase(),
              unit_amount: hold,
              product_data: { name: `HALT · Bag storage hold · ${spot.name}`, metadata: { app: 'halt' }, description: `${body.bags} bag(s). You pay only for the hours used.` },
            },
          },
        ],
        payment_intent_data: {
          capture_method: 'manual',
          setup_future_usage: 'off_session',
          metadata: { app: 'halt', booking_id: b.id, kind: 'hold' },
          description: `Halt booking ${b.booking_code}`,
        },
        metadata: { app: 'halt', booking_id: b.id, kind: 'hold' },
        // Promo codes (Stripe Coupons + Promotion codes, e.g. FIRSTBAG); Halt covers the discount.
        allow_promotion_codes: true,
        // Saved cards: the card from an earlier booking is offered again, so a repeat booking is one tap.
        saved_payment_method_options: { allow_redisplay_filters: ['always', 'limited', 'unspecified'] },
        client_reference_id: b.id,
        success_url: ret(''),
        cancel_url: ret('&cancelled=1'),
        expires_at: Math.floor(Date.now() / 1000) + 31 * 60, // Stripe minimum is 30 min; the booking itself expires after 10.
      },
      { idempotencyKey: idem(b.id, 'checkout') },
    );
    await db.from('payments').insert({
      booking_id: b.id, user_id: user.id, stripe_checkout_session_id: session.id, kind: 'hold', status: 'created',
      held_amount: hold, currency: m.currency,
    });
    return { booking_id: b.id, booking_code: b.booking_code, url: session.url, paid_with: 'card', hold, currency: m.currency };
  }),
);
