// stripe_webhook: confirms bookings and reconciles payments. Signature verified with the async method.
// Events may arrive twice or out of order: processed IDs are stored and bookings only move forward.
import { corsHeaders } from '../_shared/http.ts';
import { serviceClient } from '../_shared/db.ts';
import { addEvent, cancelHold, transition } from '../_shared/booking.ts';
import { cryptoProvider, stripe, type Stripe } from '../_shared/stripe.ts';
import { onHoldAuthorised } from '../_shared/logic/webhook.ts';

const db = serviceClient();

async function authorised(bookingId: string, pi: Stripe.PaymentIntent) {
  if (pi.status !== 'requires_capture') return;
  await db
    .from('payments')
    .update({ stripe_payment_intent_id: pi.id, status: 'authorized', held_amount: pi.amount_capturable || pi.amount })
    .eq('booking_id', bookingId)
    .eq('kind', 'hold');
  const { data: b } = await db.from('bookings').select('id, status, traveller_id').eq('id', bookingId).maybeSingle();
  if (!b) return;
  const action = onHoldAuthorised(b.status, pi.status);
  if (action === 'confirm') {
    await transition(db, b.id, 'reserved');
    await db.from('bookings').update({ expires_at: null }).eq('id', b.id);
    await addEvent(db, b.id, 'paid', b.traveller_id, { held: pi.amount_capturable || pi.amount });
  } else if (action === 'cancel_late_payment') {
    // Paid after the 10-minute window: release the hold.
    await stripe().paymentIntents.cancel(pi.id, { cancellation_reason: 'abandoned' }, { idempotencyKey: `halt:${b.id}:cancel_late` }).catch(() => {});
    await db.from('payments').update({ status: 'canceled' }).eq('stripe_payment_intent_id', pi.id);
    await addEvent(db, b.id, 'expired', null, { late_payment_cancelled: true });
  }
}

/** Stripe subscription status → team status. A cancelled team never comes back (events can arrive out of order). */
function teamStatus(sub: string): 'active' | 'past_due' | 'canceled' | null {
  if (sub === 'active' || sub === 'trialing') return 'active';
  if (sub === 'past_due' || sub === 'unpaid' || sub === 'incomplete') return 'past_due';
  if (sub === 'canceled' || sub === 'incomplete_expired') return 'canceled';
  return null;
}

async function setTeamStatus(match: { subscription?: string | null; teamId?: string | null }, status: 'active' | 'past_due' | 'canceled') {
  let q = db.from('teams').update({ status }).neq('status', 'canceled');
  if (match.teamId) q = q.eq('id', match.teamId);
  else if (match.subscription) q = q.eq('stripe_subscription_id', match.subscription);
  else return;
  await q;
}

async function handle(event: Stripe.Event) {
  switch (event.type) {
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const sub = event.data.object as Stripe.Subscription;
      if (sub.metadata?.app !== 'halt' || !sub.metadata?.team_id) break;
      const st = event.type === 'customer.subscription.deleted' ? 'canceled' : teamStatus(sub.status);
      if (st) await setTeamStatus({ teamId: sub.metadata.team_id }, st);
      break;
    }
    case 'invoice.payment_failed': {
      const inv = event.data.object as any;
      const subId = inv.parent?.subscription_details?.subscription ?? inv.subscription ?? null;
      const id = typeof subId === 'string' ? subId : subId?.id;
      if (id) await setTeamStatus({ subscription: id }, 'past_due');
      break;
    }
    case 'checkout.session.completed': {
      const s = event.data.object as Stripe.Checkout.Session;
      const kind = s.metadata?.kind;
      if (kind === 'team_subscription' && s.metadata?.team_id && s.subscription) {
        const subId = typeof s.subscription === 'string' ? s.subscription : s.subscription.id;
        const sub = await stripe().subscriptions.retrieve(subId);
        await db.from('teams').update({ stripe_subscription_id: subId }).eq('id', s.metadata.team_id);
        const st = teamStatus(sub.status);
        if (st) await setTeamStatus({ teamId: s.metadata.team_id }, st);
      } else if (kind === 'hold' && s.metadata?.booking_id && s.payment_intent) {
        const pi = await stripe().paymentIntents.retrieve(typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent.id);
        await authorised(s.metadata.booking_id, pi);
        // Promo code: Halt covers the discount, taken off the traveller's bill at pickup.
        const discount = s.total_details?.amount_discount ?? 0;
        if (discount > 0) await db.from('payments').update({ discount_amount: discount }).eq('stripe_checkout_session_id', s.id);
      } else if (kind === 'credit_pack' && s.payment_status === 'paid') {
        const userId = s.metadata?.user_id;
        const amount = parseInt(s.metadata?.amount ?? '0', 10);
        const coins = parseInt(s.metadata?.coins ?? '0', 10);
        const currency = s.metadata?.currency;
        const pi = typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id;
        if (userId && amount > 0 && coins > 0 && currency && pi) {
          // The unique index on (stripe_payment_intent_id) for top-ups makes this idempotent.
          const exists = await db.from('credit_transactions').select('id').eq('stripe_payment_intent_id', pi).eq('reason', 'top_up').maybeSingle();
          if (!exists.data) {
            await db.rpc('credit_add', { p_user: userId, p_currency: 'HLC', p_amount: coins, p_reason: 'top_up', p_booking: null, p_pi: pi });
          }
          await db.from('payments').update({ status: 'succeeded', stripe_payment_intent_id: pi, captured_amount: amount }).eq('stripe_checkout_session_id', s.id);
        }
      }
      break;
    }
    case 'charge.refunded': {
      // Keeps the refunded total in step with Stripe (refunds made in the dashboard too).
      const ch = event.data.object as Stripe.Charge;
      await db.from('payments').update({ refunded_amount: ch.amount_refunded }).eq('stripe_charge_id', ch.id).eq('kind', 'hold');
      break;
    }
    case 'payment_intent.amount_capturable_updated': {
      const pi = event.data.object as Stripe.PaymentIntent;
      if (pi.metadata?.kind === 'hold' && pi.metadata?.booking_id) await authorised(pi.metadata.booking_id, pi);
      break;
    }
    case 'payment_intent.succeeded': {
      const pi = event.data.object as Stripe.PaymentIntent;
      await db.from('payments').update({ status: 'succeeded', captured_amount: pi.amount_received }).eq('stripe_payment_intent_id', pi.id);
      break;
    }
    case 'payment_intent.canceled': {
      const pi = event.data.object as Stripe.PaymentIntent;
      await db.from('payments').update({ status: 'canceled' }).eq('stripe_payment_intent_id', pi.id);
      break;
    }
    case 'payment_intent.payment_failed': {
      const pi = event.data.object as Stripe.PaymentIntent;
      await db.from('payments').update({ status: 'failed' }).eq('stripe_payment_intent_id', pi.id);
      break;
    }
    case 'checkout.session.expired': {
      const s = event.data.object as Stripe.Checkout.Session;
      if (s.metadata?.kind === 'hold' && s.metadata.booking_id) {
        const { data: b } = await db.from('bookings').select('id, status').eq('id', s.metadata.booking_id).maybeSingle();
        if (b?.status === 'pending_payment') {
          await transition(db, b.id, 'expired');
          await cancelHold(db, b.id, 'abandoned');
          await addEvent(db, b.id, 'expired', null, {});
        }
      }
      break;
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const sig = req.headers.get('Stripe-Signature');
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  if (!sig || !secret) return new Response('missing signature', { status: 400 });
  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe().webhooks.constructEventAsync(raw, sig, secret, undefined, cryptoProvider);
  } catch {
    return new Response('bad signature', { status: 400 });
  }
  const ins = await db.from('stripe_events').insert({ event_id: event.id, type: event.type });
  if (ins.error) return new Response(JSON.stringify({ received: true, duplicate: true }), { status: 200 });
  try {
    await handle(event);
  } catch (e) {
    console.error('webhook failed', event.type, (e as Error).message);
    await db.from('stripe_events').delete().eq('event_id', event.id); // let Stripe retry
    return new Response('error', { status: 500 });
  }
  return new Response(JSON.stringify({ received: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
});
