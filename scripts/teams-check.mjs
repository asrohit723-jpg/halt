// Halt for Teams: checks the Stripe side end to end in test mode (docs: B6).
//   npm run teams:check            (add -- --keep to leave the subscription running for the dashboard)
// Creates a throwaway "HALT · teams check" Customer with Stripe's test card, subscribes it to the
// Teams price, sends meter events for 2 bags × 6 hours (identifiers = bag IDs), sends one again as a
// retry, then waits for the upcoming invoice preview to show 12 bag-hours = US$6.00.
const KEY = process.env.STRIPE_SECRET_KEY ?? '';
if (!KEY.startsWith('sk_test_') && !KEY.startsWith('rk_test_')) {
  console.error('STRIPE_SECRET_KEY must be a test-mode key. Nothing was changed.');
  process.exit(1);
}
const keep = process.argv.includes('--keep');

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
async function api(method, path, body) {
  let url = `https://api.stripe.com/v1/${path}`;
  const init = { method, headers: { Authorization: `Bearer ${KEY}` } };
  if (body && method === 'GET') url += `?${form(body)}`;
  else if (body) {
    init.headers['Content-Type'] = 'application/x-www-form-urlencoded';
    init.body = form(body).toString();
  }
  const r = await fetch(url, init);
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(`${method} ${path}: ${j.error?.message ?? r.status}`), { stripe: j.error });
  return j;
}

const price = (await api('GET', 'prices', { lookup_keys: ['halt_teams_bag_hour_usd'], active: true, limit: 1 })).data[0];
if (!price) {
  console.error('No Teams price. Run npm run stripe:setup first.');
  process.exit(1);
}
const run = Date.now().toString(36);
const customer = await api('POST', 'customers', {
  name: `HALT · teams check ${run}`,
  description: 'HALT · synthetic customer for npm run teams:check',
  metadata: { app: 'halt', check: 'teams' },
});
const pm = await api('POST', 'payment_methods/pm_card_visa/attach', { customer: customer.id });
await api('POST', `customers/${customer.id}`, { invoice_settings: { default_payment_method: pm.id } });
const sub = await api('POST', 'subscriptions', { customer: customer.id, items: [{ price: price.id }], metadata: { app: 'halt', check: 'teams' } });
console.log(`✓ subscription ${sub.id} (${sub.status}) for ${customer.id}`);

const send = (bag, hours) =>
  api('POST', 'billing/meter_events', {
    event_name: 'halt_bag_hours',
    identifier: `halt:bag:check-${run}-${bag}`,
    payload: { stripe_customer_id: customer.id, value: String(hours) },
  });
await send(1, 6);
await send(2, 6);
console.log('✓ sent meter events: bag 1 = 6 h, bag 2 = 6 h');
try {
  await send(1, 6); // a retried release
  console.log('✓ retried bag 1 with the same identifier (Stripe deduplicates it)');
} catch (e) {
  console.log(`✓ retried bag 1 was refused as a duplicate (${e.message.split(': ').pop()})`);
}

let preview = null;
for (let i = 0; i < 30; i++) {
  preview = await api('POST', 'invoices/create_preview', { customer: customer.id, subscription: sub.id });
  const qty = preview.lines?.data?.[0]?.quantity ?? 0;
  if (preview.total >= 600 || qty >= 12) break;
  process.stdout.write(i === 0 ? '… waiting for Stripe to process the meter events' : '.');
  await new Promise((r) => setTimeout(r, 10_000));
}
const qty = preview.lines?.data?.[0]?.quantity ?? null;
console.log(`\nUpcoming invoice: ${(preview.total / 100).toFixed(2)} ${preview.currency.toUpperCase()} for ${qty ?? '?'} bag-hours`);
const ok = preview.total === 600;
console.log(ok ? '✓ 12 bag-hours = US$6.00, and the retry did not change the total' : '✗ expected US$6.00 (12 bag-hours)');

if (!keep) {
  await api('DELETE', `subscriptions/${sub.id}`);
  console.log(`✓ cancelled the check subscription (customer ${customer.id} stays for the record)`);
} else {
  console.log(`Kept ${sub.id} running; see it in the Stripe dashboard.`);
}
process.exit(ok ? 0 : 1);
