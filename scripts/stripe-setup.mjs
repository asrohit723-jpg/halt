// Halt for Teams: Stripe setup. Safe to run again (finds what exists, creates only what is missing).
//   npm run stripe:setup
// 1. The bag-hours Billing meter (sum of `value` per `stripe_customer_id`), named "HALT · bag-hours".
// 2. Product "HALT · Teams bag storage" and a metered USD price: US$0.50 per bag-hour, monthly.
// 3. Halt's webhook endpoint also receives the subscription and invoice events Teams needs.
// Only touches objects that are Halt's (event name halt_bag_hours, metadata.app = halt, Halt's webhook URL).
// Test mode only. Prints the price ID for the STRIPE_TEAMS_PRICE_ID function secret.

import { readFileSync, writeFileSync } from 'node:fs';

const KEY = process.env.STRIPE_SECRET_KEY ?? '';

/** Sets KEY=value in .env (replacing an existing line), so secrets never have to be copied by hand. */
function setEnv(key, value) {
  const lines = readFileSync('.env', 'utf8').split('\n');
  const i = lines.findIndex((l) => l.startsWith(`${key}=`));
  if (i >= 0) lines[i] = `${key}=${value}`;
  else lines.splice(lines.length - (lines.at(-1) === '' ? 1 : 0), 0, `${key}=${value}`);
  writeFileSync('.env', lines.join('\n'));
  process.env[key] = value;
}
const readEnv = (key) => process.env[key] ?? '';
if (!KEY.startsWith('sk_test_') && !KEY.startsWith('rk_test_')) {
  console.error('STRIPE_SECRET_KEY must be a test-mode key (sk_test_…). Nothing was changed.');
  process.exit(1);
}
const PROJECT_URL = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '').replace(/\/$/, '');

const PREFIX = 'HALT · ';
const METER_EVENT = 'halt_bag_hours';
const PRICE_LOOKUP = 'halt_teams_bag_hour_usd';
const PRODUCT_KEY = 'teams_bag_storage';
const UNIT_AMOUNT = 50; // US$0.50 per bag-hour
// Every event stripe_webhook handles (bookings, coin packs, Teams, refunds).
const WEBHOOK_EVENTS = [
  'checkout.session.completed', 'checkout.session.expired',
  'payment_intent.amount_capturable_updated', 'payment_intent.succeeded', 'payment_intent.canceled', 'payment_intent.payment_failed',
  'customer.subscription.updated', 'customer.subscription.deleted', 'invoice.payment_failed', 'charge.refunded',
];
const PROMO_CODE = 'FIRSTBAG'; // 20 % off a traveller's first booking, entered on the Checkout page

function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (typeof x === 'object' ? form(x, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(x))));
    else if (typeof v === 'object') form(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

async function api(method, path, body, idempotencyKey) {
  const headers = { Authorization: `Bearer ${KEY}` };
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  let url = `https://api.stripe.com/v1/${path}`;
  const init = { method, headers };
  if (body && method === 'GET') url += `?${form(body)}`;
  else if (body) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    init.body = form(body).toString();
  }
  const r = await fetch(url, init);
  const j = await r.json();
  if (!r.ok) throw new Error(`${method} ${path}: ${j.error?.message ?? r.status}`);
  return j;
}

// 1. Meter
let meter = (await api('GET', 'billing/meters', { limit: 100, status: 'active' })).data.find((m) => m.event_name === METER_EVENT);
if (!meter) {
  meter = await api('POST', 'billing/meters', {
    display_name: `${PREFIX}bag-hours`,
    event_name: METER_EVENT,
    default_aggregation: { formula: 'sum' },
    customer_mapping: { type: 'by_id', event_payload_key: 'stripe_customer_id' },
    value_settings: { event_payload_key: 'value' },
  }, 'halt:meter:bag_hours:v2');
  console.log(`✓ created meter ${meter.id}`);
} else {
  if (meter.display_name !== `${PREFIX}bag-hours`) meter = await api('POST', `billing/meters/${meter.id}`, { display_name: `${PREFIX}bag-hours` });
  console.log(`✓ meter ${meter.id} exists`);
}
const okAgg = meter.default_aggregation?.formula === 'sum';
const okCustomer = meter.customer_mapping?.event_payload_key === 'stripe_customer_id';
const okValue = (meter.value_settings?.event_payload_key ?? 'value') === 'value';
if (!okAgg || !okCustomer || !okValue) {
  console.error(`✗ meter settings differ (aggregation ${meter.default_aggregation?.formula}, customer key ${meter.customer_mapping?.event_payload_key}, value key ${meter.value_settings?.event_payload_key}). Fix before billing teams.`);
  process.exit(1);
}
console.log('  aggregation = sum, customer key = stripe_customer_id, value key = value');

// 2. Product + metered price
let price = (await api('GET', 'prices', { lookup_keys: [PRICE_LOOKUP], active: true, limit: 1 })).data[0];
if (!price) {
  let product = (await api('GET', 'products', { active: true, limit: 100 })).data.find((p) => p.metadata?.app === 'halt' && p.metadata?.halt_key === PRODUCT_KEY);
  if (!product) {
    product = await api('POST', 'products', {
      name: `${PREFIX}Teams bag storage`,
      description: 'Company billing for staff bag storage, per bag-hour, invoiced monthly.',
      metadata: { app: 'halt', halt_key: PRODUCT_KEY },
    }, 'halt:product:teams:v1');
    console.log(`✓ created product ${product.id}`);
  }
  price = await api('POST', 'prices', {
    product: product.id,
    currency: 'usd',
    unit_amount: UNIT_AMOUNT,
    billing_scheme: 'per_unit',
    nickname: `${PREFIX}US$0.50 per bag-hour`,
    lookup_key: PRICE_LOOKUP,
    recurring: { interval: 'month', usage_type: 'metered', meter: meter.id },
    metadata: { app: 'halt' },
  }, 'halt:price:teams:v1');
  console.log(`✓ created price ${price.id}`);
} else {
  console.log(`✓ price ${price.id} exists`);
}
if (price.recurring?.meter !== meter.id || price.recurring?.usage_type !== 'metered' || price.unit_amount !== UNIT_AMOUNT || price.currency !== 'usd') {
  console.error('✗ the Teams price is not a US$0.50 metered price on the bag-hours meter.');
  process.exit(1);
}

// 3. Webhook events on Halt's endpoint
const endpoints = (await api('GET', 'webhook_endpoints', { limit: 100 })).data;
const ours = endpoints.find((w) => w.url.includes('/functions/v1/stripe_webhook') && (!PROJECT_URL || w.url.startsWith(PROJECT_URL)));
if (!ours) {
  // A new Stripe account: create Halt's endpoint and save its signing secret in .env (never printed).
  if (!PROJECT_URL) throw new Error('EXPO_PUBLIC_SUPABASE_URL is not set');
  const wh = await api('POST', 'webhook_endpoints', {
    url: `${PROJECT_URL}/functions/v1/stripe_webhook`,
    enabled_events: WEBHOOK_EVENTS,
    description: `${PREFIX}bookings, coins, Teams, refunds`,
    metadata: { app: 'halt' },
  });
  setEnv('STRIPE_WEBHOOK_SECRET', wh.secret);
  console.log(`✓ created webhook endpoint ${wh.id}; its signing secret is saved in .env as STRIPE_WEBHOOK_SECRET`);
} else if (ours.enabled_events.includes('*')) {
  console.log('✓ webhook endpoint already receives all events');
} else {
  const missing = WEBHOOK_EVENTS.filter((e) => !ours.enabled_events.includes(e));
  if (missing.length) {
    await api('POST', `webhook_endpoints/${ours.id}`, { enabled_events: [...ours.enabled_events, ...missing] });
    console.log(`✓ webhook endpoint now also receives: ${missing.join(', ')}`);
  } else {
    console.log('✓ webhook endpoint already receives the Teams events');
  }
}

// 4. Promo code for travellers: a Coupon (20 % off) behind the customer-facing Promotion code FIRSTBAG.
const promos = (await api('GET', 'promotion_codes', { code: PROMO_CODE, limit: 1 })).data;
if (promos.length) {
  console.log(`✓ promotion code ${PROMO_CODE} exists (${promos[0].id})`);
} else {
  const coupon = await api('POST', 'coupons', { percent_off: 20, duration: 'once', name: `${PREFIX}First bag 20% off`, metadata: { app: 'halt' } }, 'halt:coupon:firstbag:v1');
  const promo = await api(
    'POST',
    'promotion_codes',
    { promotion: { type: 'coupon', coupon: coupon.id }, code: PROMO_CODE, restrictions: { first_time_transaction: true }, metadata: { app: 'halt' } },
    'halt:promo:firstbag:v1',
  );
  console.log(`✓ created coupon ${coupon.id} and promotion code ${PROMO_CODE} (${promo.id})`);
}

// 5. Customer Portal for Teams admins (card, invoices, billing details, cancel at period end).
const portals = (await api('GET', 'billing_portal/configurations', { is_default: true, limit: 1 })).data;
if (portals.length) {
  console.log(`✓ customer portal configuration ${portals[0].id} exists`);
} else {
  const c = await api(
    'POST',
    'billing_portal/configurations',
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
    'halt:portal-configuration:v1',
  );
  console.log(`✓ created customer portal configuration ${c.id}`);
}

setEnv('STRIPE_TEAMS_PRICE_ID', price.id);
console.log(`\nSTRIPE_TEAMS_PRICE_ID=${price.id} (saved in .env)`);
console.log('Send the Stripe settings to the Edge Functions:');
console.log('  npx -y supabase@3.5.0 secrets set --env-file .env.stripe   (written next to .env with just the Stripe lines)');
writeFileSync('.env.stripe', ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_TEAMS_PRICE_ID'].map((k) => `${k}=${readEnv(k)}`).join('\n') + '\n', { mode: 0o600 });
