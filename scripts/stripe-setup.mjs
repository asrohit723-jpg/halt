// Halt for Teams: Stripe setup. Safe to run again (finds what exists, creates only what is missing).
//   npm run stripe:setup
// 1. The bag-hours Billing meter (sum of `value` per `stripe_customer_id`), named "HALT · bag-hours".
// 2. Product "HALT · Teams bag storage" and a metered USD price: US$0.50 per bag-hour, monthly.
// 3. Halt's webhook endpoint also receives the subscription and invoice events Teams needs.
// Only touches objects that are Halt's (event name halt_bag_hours, metadata.app = halt, Halt's webhook URL).
// Test mode only. Prints the price ID for the STRIPE_TEAMS_PRICE_ID function secret.

const KEY = process.env.STRIPE_SECRET_KEY ?? '';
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
const WEBHOOK_EVENTS = ['checkout.session.completed', 'customer.subscription.updated', 'customer.subscription.deleted', 'invoice.payment_failed'];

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
  console.log(`! No Halt webhook endpoint found. Add these events to it by hand: ${WEBHOOK_EVENTS.join(', ')}`);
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

console.log(`\nSTRIPE_TEAMS_PRICE_ID=${price.id}`);
console.log(`Set it for the Edge Functions:  npx -y supabase@3.5.0 secrets set STRIPE_TEAMS_PRICE_ID=${price.id}`);
