// start_checkout: atomic slot lock (pending_payment, 10 min) + Stripe Checkout with manual capture.
import { handler, HttpError, must, rateLimit, z } from '../_shared/http.ts';
import { getMarket } from '../_shared/booking.ts';
import { ensureCustomer, idem, stripe, webUrl } from '../_shared/stripe.ts';
import { holdAmount } from '../_shared/logic/pricing.ts';

const Place = z.object({ name: z.string().max(120), lat: z.number(), lng: z.number() });

const shape = {
  spot_id: z.uuid(),
  bags: z.number().int().min(1).max(20),
  drop_at: z.iso.datetime({ offset: true }),
  collect_by: z.iso.datetime({ offset: true }),
  relaxed: z.boolean().optional(),
  return_base: z.string().max(300),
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

/** Only deep links back into Halt (Expo Go or the installed app) or the web build. */
function safeReturn(base: string, web: string): string {
  if (/^(halt|exp|exps):\/\//.test(base) || base.startsWith(web) || base.startsWith('http://localhost')) return base;
  throw new HttpError(400, 'bad_return_url');
}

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

    const spot = must(await db.from('spots').select('id, name, market_code').eq('id', body.spot_id).maybeSingle()) as any;
    if (!spot) throw new HttpError(404, 'not_found');
    const m = await getMarket(db, spot.market_code);
    const hold = holdAmount(m, body.bags, drop, collect);
    const web = webUrl();
    const returnBase = safeReturn(body.return_base, web);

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

    const customer = await ensureCustomer(db, user.id, user.email);
    const ret = (extra: string) => `${web}/checkout-return?booking=${b.id}${extra}&app=${encodeURIComponent(returnBase)}`;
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
              product_data: { name: `Halt bag storage hold · ${spot.name}`, description: `${body.bags} bag(s). You pay only for the hours used.` },
            },
          },
        ],
        payment_intent_data: {
          capture_method: 'manual',
          setup_future_usage: 'off_session',
          metadata: { booking_id: b.id, kind: 'hold' },
          description: `Halt booking ${b.booking_code}`,
        },
        metadata: { booking_id: b.id, kind: 'hold' },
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
    return { booking_id: b.id, booking_code: b.booking_code, url: session.url, hold, currency: m.currency };
  }),
);
