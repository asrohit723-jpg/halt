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

/** Creates or reuses the traveller's Stripe Customer. */
export async function ensureCustomer(db: SupabaseClient, userId: string, email: string | undefined): Promise<string> {
  const { data: p } = await db.from('profiles').select('stripe_customer_id').eq('user_id', userId).single();
  if (p?.stripe_customer_id) return p.stripe_customer_id;
  const c = await stripe().customers.create(
    { email, metadata: { halt_user_id: userId } },
    { idempotencyKey: `halt:customer:${userId}` },
  );
  await db.from('profiles').update({ stripe_customer_id: c.id }).eq('user_id', userId);
  return c.id;
}

export function webUrl(): string {
  const u = Deno.env.get('WEB_URL') ?? '';
  if (!u.startsWith('https://') && !u.startsWith('http://localhost')) {
    throw new HttpError(500, 'not_configured', 'WEB_URL (https URL of the web build) is not set');
  }
  return u.replace(/\/$/, '');
}

const METER_EVENT = 'halt_bag_hours';
let meterReady: Promise<boolean> | null = null;

/** Makes sure a Billing meter exists for bag-hours. Returns false if meters are unavailable. */
function ensureMeter(): Promise<boolean> {
  if (meterReady) return meterReady;
  meterReady = (async () => {
    try {
      const list = await stripe().billing.meters.list({ limit: 100 });
      if (list.data.some((m) => m.event_name === METER_EVENT)) return true;
      await stripe().billing.meters.create(
        {
          display_name: 'Halt bag-hours',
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
    console.warn('meter event failed', (e as Error).message);
    return { ok: false };
  }
}

export type { Stripe };
