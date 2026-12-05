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

/** Halt's hosted web app (GitHub Pages). */
export const WEB_APP = 'https://asrohit723-jpg.github.io/halt/';

/** Only deep links back into Halt (installed app or Expo Go), the web app, or a local dev page. Prevents open redirects. */
export function safeAppReturn(base: string): string {
  if (/^(halt|exp|exps):\/\//.test(base) || /^http:\/\/localhost(:\d+)?\//.test(base) || base.startsWith(WEB_APP)) return base;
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

// ------------------------------------------------------------------ Stripe Connect (host payouts)

/** The page Stripe's Connect onboarding returns to; it sends the phone back to the app's Earnings screen. */
export function connectReturnUrl(appReturn: string): string {
  return `${returnPageUrl()}?connect=1&app=${encodeURIComponent(safeAppReturn(appReturn))}`;
}

let platformCountry: string | null = null;
/** Connected accounts are created in the platform's own country (an India platform pays Indian hosts). */
export async function connectCountry(): Promise<string> {
  if (!platformCountry) platformCountry = (await stripe().accounts.retrieveCurrent()).country ?? 'IN';
  return platformCountry;
}

/** Reads the host's connected account from Stripe and stores whether it can be paid out. */
export async function refreshConnectAccount(db: SupabaseClient, userId: string): Promise<Stripe.Account | null> {
  const { data: p } = await db.from('profiles').select('stripe_account_id').eq('user_id', userId).single();
  if (!p?.stripe_account_id) return null;
  const acct = await stripe().accounts.retrieve(p.stripe_account_id);
  await db
    .from('profiles')
    .update({
      payouts_enabled: !!acct.payouts_enabled,
      connect_details_submitted: !!acct.details_submitted,
      connect_checked_at: new Date().toISOString(),
    })
    .eq('user_id', userId);
  return acct;
}

/**
 * Sends every available host ledger line to the host's connected account as a Stripe Transfer
 * ("separate charges and transfers"). A line paid by a card charge is transferred from that charge
 * (`source_transaction`), in the currency the charge settled in, so it can go before the funds are
 * available. Lines without a charge (coins, Teams) are sent from Halt's balance when the currency
 * matches. Anything that can't be sent yet stays `available` and is retried by the scheduler.
 */
export async function payHost(db: SupabaseClient, hostId: string): Promise<{ paid: number; failed: number }> {
  const { data: prof } = await db.from('profiles').select('stripe_account_id, payouts_enabled').eq('user_id', hostId).single();
  if (!prof?.stripe_account_id || !prof.payouts_enabled) return { paid: 0, failed: 0 };
  const { data: lines } = await db
    .from('ledger_entries')
    .select('id, booking_id, amount, currency')
    .eq('host_id', hostId)
    .eq('party', 'host')
    .eq('status', 'available')
    .is('stripe_transfer_id', null)
    .gt('amount', 0)
    .limit(50);
  let paid = 0;
  let failed = 0;
  for (const l of lines ?? []) {
    try {
      const { data: pay } = await db
        .from('payments')
        .select('stripe_charge_id, captured_amount')
        .eq('booking_id', l.booking_id)
        .eq('kind', 'hold')
        .not('stripe_charge_id', 'is', null)
        .maybeSingle();
      let amount = l.amount;
      let currency = l.currency.toLowerCase();
      let source: string | undefined;
      if (pay?.stripe_charge_id && pay.captured_amount > 0) {
        const ch = await stripe().charges.retrieve(pay.stripe_charge_id, { expand: ['balance_transaction'] });
        const bt = ch.balance_transaction as Stripe.BalanceTransaction | null;
        source = ch.id;
        if (bt && bt.currency !== currency) {
          // Charged in one currency, settled in another (e.g. GBP card → INR balance): send the same share of what settled.
          amount = Math.round((bt.amount * l.amount) / pay.captured_amount);
          currency = bt.currency;
        }
      } else if (currency !== (await platformCurrency())) {
        continue; // no charge to transfer from and Halt's balance is in another currency: leave it for later
      }
      const t = await stripe().transfers.create(
        {
          amount,
          currency,
          destination: prof.stripe_account_id,
          ...(source ? { source_transaction: source } : {}),
          transfer_group: l.booking_id ?? undefined,
          description: `${PREFIX}host share`,
          metadata: { app: 'halt', ledger_entry_id: l.id, booking_id: l.booking_id ?? '' },
        },
        { idempotencyKey: `halt:ledger:${l.id}:transfer` },
      );
      await db.from('ledger_entries').update({ status: 'paid', stripe_transfer_id: t.id, paid_at: new Date().toISOString() }).eq('id', l.id);
      paid++;
    } catch (e) {
      console.warn('host transfer', l.id, (e as Error).message);
      failed++;
    }
  }
  return { paid, failed };
}

let platformCur: string | null = null;
async function platformCurrency(): Promise<string> {
  if (!platformCur) platformCur = (await stripe().accounts.retrieveCurrent()).default_currency ?? 'inr';
  return platformCur;
}

/** The default Customer Portal configuration for Teams admins (card, invoices, cancel), created once. */
export async function portalConfiguration(): Promise<string> {
  const list = await stripe().billingPortal.configurations.list({ is_default: true, limit: 1 });
  if (list.data[0]) return list.data[0].id;
  const c = await stripe().billingPortal.configurations.create(
    {
      business_profile: { headline: `${PREFIX}Teams billing: your card, invoices and plan` },
      features: {
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        customer_update: { enabled: true, allowed_updates: ['name', 'address', 'tax_id'] },
        subscription_cancel: { enabled: true, mode: 'at_period_end' },
      },
      metadata: { app: 'halt' },
    },
    { idempotencyKey: 'halt:portal-configuration:v1' },
  );
  return c.id;
}
