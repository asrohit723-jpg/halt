// Adds the two demo "new requests" (one at each of the owner's places) without redoing the whole demo:
//   node --env-file=.env scripts/demo-requests.mjs
// Marked is_demo, so the next `npm run demo:reset` clears them.
import { createClient } from '@supabase/supabase-js';

const db = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const HOUR = 3_600_000;
const now = Date.now();
const iso = (t) => new Date(t).toISOString();
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const code = () => Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
const check = (r, what) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};

const { data: users } = await db.auth.admin.listUsers({ perPage: 1000 });
const owner = users.users.find((u) => u.email?.toLowerCase() === process.env.OWNER_EMAIL.toLowerCase()).id;
const guests = users.users.filter((u) => /^reviewer\d+@demo\.halt\.app$/.test(u.email ?? '')).map((u) => u.id);
const spots = check(await db.from('spots').select('id, name, market_code, timezone').eq('owner_id', owner), 'spots');
const markets = Object.fromEntries(check(await db.from('markets').select('*'), 'markets').map((m) => [m.code, m]));
// Today at a local hour in Chennai (UTC+5:30), or later in the day if that has passed.
const IST = 5.5 * HOUR;
const istToday = (h) => {
  const midnight = Math.floor((now + IST) / (24 * HOUR)) * 24 * HOUR - IST; // today 00:00 in Chennai
  return Math.max(midnight + h * HOUR, now + HOUR);
};
const plan = [
  { name: 'Marina Café', first: 'Kenji', bags: 2, at: 11, hours: 4, transport: 'international_flight' },
  { name: 'Santhome Guest House', first: 'Meera', bags: 1, at: 12, hours: 5, transport: 'train' },
];
for (const p of plan) {
  const s = spots.find((x) => x.name === p.name);
  if (!s) continue;
  const m = markets[s.market_code];
  const dropAt = istToday(p.at);
  const id = crypto.randomUUID();
  const traveller = guests[Math.floor(Math.random() * guests.length)];
  check(
    await db.from('bookings').insert({
      id, traveller_id: traveller, traveller_first_name: p.first, spot_id: s.id, market_code: s.market_code,
      booking_code: code(), bag_count: p.bags, drop_at: iso(dropAt), collect_by: iso(dropAt + p.hours * HOUR), departure_at: iso(dropAt + (p.hours + 2.5) * HOUR),
      transport_type: p.transport, status: 'reserved', host_response: 'none', hold_amount: m.daily_cap * p.bags, currency: m.currency, is_demo: true,
      last_activity_at: iso(now - 4 * 60_000), created_at: iso(now - 4 * 60_000),
    }),
    'booking',
  );
  check(await db.from('custody_events').insert([
    { booking_id: id, type: 'booked', actor_id: null, detail: { bags: p.bags }, created_at: iso(now - 4 * 60_000) },
    { booking_id: id, type: 'paid', actor_id: null, detail: { held: m.daily_cap * p.bags }, created_at: iso(now - 3 * 60_000) },
  ]), 'timeline');
  check(await db.from('payments').insert({ booking_id: id, user_id: traveller, kind: 'hold', status: 'authorized', held_amount: m.daily_cap * p.bags, captured_amount: 0, currency: m.currency, created_at: iso(now - 3 * 60_000) }), 'payment');
  console.log(`✓ new request at ${p.name}: ${p.first}, ${p.bags} bag(s), drop-off ${new Date(dropAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })}`);
}
