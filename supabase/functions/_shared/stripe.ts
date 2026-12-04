// Stripe client (sandbox). Every write uses an idempotency key derived from the booking ID and the action.
import Stripe from 'npm:stripe@23.2.0';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';

import { env, HttpError } from './http.ts';

let s: Stripe | null = null;

export function stripe(): Stripe {
  if (s) return s;
  s = new Stripe(env('STRIPE_SECRET_KEY'), { httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 2 });
  return s;
}

/** Async signature verification is required in Deno (Web Crypto). */
export const cryptoProvider = Stripe.createSubtleCryptoProvider();

export const idem = (bookingId: string, action: string) => `halt:${bookingId}:${action}`;

/** Every Stripe object Halt creates is named with this prefix (teams may share a sandbox account). */
export const PREFIX = 'HALT · ';

/**
 * Creates or reuses the traveller's Stripe Customer. Synthetic details only: no email or name is sent,
 * because the sandbox account may be shared with other teams. Checkout asks for an email if it needs one.
 */
export async function ensureCustomer(db: SupabaseClient, userId: string, _email?: string): Promise<string> {
  const { data: p } = await db.from('profiles').select('stripe_customer_id').eq('user_id', userId).single();
  if (p?.stripe_customer_id) return p.stripe_customer_id;
  const c = await stripe().customers.create(
    {
      name: `${PREFIX}traveller ${userId.slice(0, 8)}`,
      description: `${PREFIX}synthetic test customer for a Halt traveller`,
      metadata: { app: 'halt', halt_user_id: userId },
    },
    { idempotencyKey: `halt:customer:v2:${userId}` },
  );
  await db.from('profiles').update({ stripe_customer_id: c.id }).eq('user_id', userId);
  return c.id;
}

/**
 * Stripe only accepts https success/cancel URLs. Halt's own `checkout_return` function is that
 * https page: it immediately redirects the phone back into the app (halt:// or exp:// in Expo Go),
 * so no website is needed.
 */
export function returnPageUrl(): string {
  const base = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '');
  if (!base.startsWith('https://')) throw new HttpError(500, 'not_configured', 'SUPABASE_URL is not set');
  return `${base}/functions/v1/checkout_return`;
}

/** Only deep links back into Halt (installed app or Expo Go), or a local dev page. Prevents open redirects. */
export function safeAppReturn(base: string): string {
  if (/^(halt|exp|exps):\/\//.test(base) || /^http:\/\/localhost(:\d+)?\//.test(base)) return base;
  throw new HttpError(400, 'bad_return_url');
}

export const METER_EVENT = 'halt_bag_hours';
const METER_NAME = `${PREFIX}bag-hours`;
let meterReady: Promise<boolean> | null = null;

/** Halt's bag-hours meter (sum of `value` per `stripe_customer_id`), if it exists. */
export async function findMeter() {
  const list = await stripe().billing.meters.list({ limit: 100, status: 'active' });
  return list.data.find((m) => m.event_name === METER_EVENT) ?? null;
}

/** Makes sure a Billing meter exists for bag-hours. Returns false if meters are unavailable. */
function ensureMeter(): Promise<boolean> {
  if (meterReady) return meterReady;
  meterReady = (async () => {
    try {
      const mine = await findMeter();
      if (mine) {
        // Ours (event name halt_bag_hours): keep the display name prefixed.
        if (mine.display_name !== METER_NAME) await stripe().billing.meters.update(mine.id, { display_name: METER_NAME });
        return true;
      }
      await stripe().billing.meters.create(
        {
          display_name: METER_NAME,
          event_name: METER_EVENT,
          default_aggregation: { formula: 'sum' },
        },
        { idempotencyKey: 'halt:meter:bag_hours' },
      );
      return true;
    } catch (e) {
      console.warn('meters unavailable', (e as Error).message);
      return false;
    }
  })();
  return meterReady;
}

/** Sends a meter event with the bag-hours used, tied to the Stripe Customer. Best effort. */
export async function recordBagHours(customerId: string | null, bagHours: number, identifier: string) {
  if (!customerId || bagHours <= 0) return { ok: false };
  if (!(await ensureMeter())) return { ok: false };
  try {
    await stripe().billing.meterEvents.create({
      event_name: METER_EVENT,
      identifier,
      payload: { stripe_customer_id: customerId, value: String(bagHours) },
    });
    return { ok: true };
  } catch (e) {
    const msg = (e as Error).message;
    // Stripe refuses a second event with the same identifier: that usage is already counted.
    if (/already exists with identifier/i.test(msg)) return { ok: true, duplicate: true };
    console.warn('meter event failed', msg);
    return { ok: false };
  }
}

export type { Stripe };
