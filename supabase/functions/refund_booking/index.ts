// refund_booking: the host gives a traveller money back after pickup (a damaged bag, a bad experience,
// a mistake). Stripe refunds the card; the host's share of the refund comes back too: taken off the
// payout if it hasn't been sent yet, or pulled back from the host's Stripe account (transfer reversal)
// if it has. Halt covers the rest. Partial refunds are allowed, up to what was charged.
import { handler, HttpError, must, z } from '../_shared/http.ts';
import { addEvent } from '../_shared/booking.ts';
import { stripe } from '../_shared/stripe.ts';

const shape = {
  booking_id: z.uuid(),
  amount: z.number().int().positive().optional(), // minor units; default = everything not yet refunded
  reason: z.enum(['damaged', 'service', 'mistake', 'other']),
};

Deno.serve(
  handler({ name: 'refund_booking', shape }, async ({ body, user, db }) => {
    const b = must(await db.from('bookings').select('id, currency, spot_id, spots!bookings_spot_id_fkey(owner_id)').eq('id', body.booking_id).maybeSingle()) as any;
    if (!b || b.spots.owner_id !== user.id) throw new HttpError(404, 'not_found');
    const pay = (await db.from('payments').select('*').eq('booking_id', b.id).eq('kind', 'hold').gt('captured_amount', 0).maybeSingle()).data as any;
    if (!pay?.stripe_payment_intent_id) throw new HttpError(409, 'nothing_charged', 'Nothing was charged to a card for this booking.');
    const left = pay.captured_amount - pay.refunded_amount;
    const amount = Math.min(body.amount ?? left, left);
    if (amount <= 0) throw new HttpError(409, 'already_refunded', 'This booking has already been refunded in full.');

    const refund = await stripe().refunds.create(
      { payment_intent: pay.stripe_payment_intent_id, amount, reason: 'requested_by_customer', metadata: { app: 'halt', booking_id: b.id, reason: body.reason } },
      { idempotencyKey: `halt:${b.id}:refund:${pay.refunded_amount}:${amount}` },
    );

    // The host's part of the refund, in proportion to what was charged.
    const { data: hostLines } = await db.from('ledger_entries').select('*').eq('booking_id', b.id).eq('party', 'host').gt('amount', 0);
    const hostLine = hostLines?.[0];
    const hostBack = hostLine ? Math.min(hostLine.amount, Math.round((hostLine.amount * amount) / pay.captured_amount)) : 0;
    let reversal: string | null = null;
    if (hostLine && hostBack > 0) {
      if (hostLine.stripe_transfer_id) {
        const t = await stripe().transfers.retrieve(hostLine.stripe_transfer_id);
        const r = await stripe().transfers.createReversal(
          t.id,
          { amount: Math.min(t.amount - t.amount_reversed, Math.round((t.amount * hostBack) / hostLine.amount)), metadata: { app: 'halt', booking_id: b.id } },
          { idempotencyKey: `halt:${b.id}:reversal:${refund.id}` },
        );
        reversal = r.id;
        await db.from('ledger_entries').insert({
          booking_id: b.id, host_id: user.id, party: 'host', amount: -hostBack, currency: hostLine.currency, status: 'paid', stripe_transfer_id: r.id, paid_at: new Date().toISOString(),
        });
      } else {
        await db.from('ledger_entries').update({ amount: hostLine.amount - hostBack }).eq('id', hostLine.id);
      }
    }
    await db.from('ledger_entries').insert({ booking_id: b.id, party: 'refund', amount: -(amount - hostBack), currency: b.currency, status: 'paid' });
    await db.from('payments').update({ refunded_amount: pay.refunded_amount + amount }).eq('id', pay.id);
    await db.from('payments').insert({
      booking_id: b.id, user_id: pay.user_id, stripe_payment_intent_id: pay.stripe_payment_intent_id, kind: 'refund', status: refund.status ?? 'pending',
      held_amount: 0, captured_amount: amount, currency: b.currency, note: refund.id,
    });
    await addEvent(db, b.id, 'refunded', user.id, { amount, reason: body.reason, host_share: hostBack, reversal });
    return { refunded: amount, currency: b.currency, host_share: hostBack, refund_id: refund.id, left: left - amount };
  }),
);
