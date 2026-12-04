// buy_credits: Stripe Checkout for a Halt Coins pack. Coins are an in-app wallet funded through Stripe.
import { handler, HttpError, rateLimit, z } from '../_shared/http.ts';
import { getMarket } from '../_shared/booking.ts';
import { packCoins } from '../_shared/logic/pricing.ts';
import { ensureCustomer, returnPageUrl, safeAppReturn, stripe } from '../_shared/stripe.ts';

const shape = { market: z.enum(['IN', 'GB']), amount: z.number().int().positive(), return_base: z.string().max(300) };

Deno.serve(
  handler({ name: 'buy_credits', shape }, async ({ body, user, db, ip }) => {
    await rateLimit(db, `pay:${user.id}`, 3, 60);
    await rateLimit(db, `pay-ip:${ip}`, 10, 3600);
    const m = await getMarket(db, body.market);
    if (!m.credit_packs.includes(body.amount)) throw new HttpError(400, 'invalid_pack');
    const returnBase = safeAppReturn(body.return_base);
    const page = returnPageUrl();
    const coins = packCoins(body.amount, m.coin_value || 100);
    const customer = await ensureCustomer(db, user.id, user.email);
    const back = (extra: string) => `${page}?credits=1${extra}&app=${encodeURIComponent(returnBase)}`;
    const session = await stripe().checkout.sessions.create({
      mode: 'payment',
      customer,
      line_items: [
        {
          quantity: 1,
          price_data: { currency: m.currency.toLowerCase(), unit_amount: body.amount, product_data: { name: `HALT · Halt Coins · ${coins} coins`, metadata: { app: 'halt' } } },
        },
      ],
      payment_intent_data: { metadata: { app: 'halt', kind: 'credit_pack', user_id: user.id } },
      metadata: { app: 'halt', kind: 'credit_pack', user_id: user.id, currency: m.currency, amount: String(body.amount), coins: String(coins) },
      success_url: back(''),
      cancel_url: back('&cancelled=1'),
    });
    await db.from('payments').insert({
      user_id: user.id, stripe_checkout_session_id: session.id, kind: 'credit_pack', status: 'created', held_amount: 0, currency: m.currency,
    });
    return { url: session.url, coins };
  }),
);
