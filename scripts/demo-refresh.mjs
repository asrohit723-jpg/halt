// Makes today's demo look live at showtime, without redoing the whole demo (demo:reset is slow on the
// hosted database). Safe to run again: it lays the bookings out from scratch around the time you give.
//
//   npm run demo:refresh                 # as of right now
//   npm run demo:refresh -- --at 10:00   # as of 10:00 today, Chennai time
//
// What it does, for the owner's stores and the owner's own trips:
//   • Bags stored now: moved so they were dropped earlier this morning (same order and lengths of stay).
//   • Guests still to arrive (confirmed or new requests): spread from showtime + 1 h onwards, so none is
//     late or a no-show during the demo (the scheduler expires a booking 60 min after its drop-off).
//   • Each store gets one fresh new request if it has none (requests you accepted while rehearsing).
import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const db = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const MIN = 60_000;
const HOUR = 60 * MIN;
const IST = 5.5 * HOUR;
const iso = (t) => new Date(t).toISOString();
const ms = (s) => (s ? Date.parse(s) : null);
const fmt = (t) => new Date(t).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
const check = (r, what) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};

// Showtime: --at HH:MM (Chennai, today) or now.
const now = Date.now();
const atArg = process.argv.indexOf('--at');
let T = now;
if (atArg > 0) {
  const [h, m] = (process.argv[atArg + 1] ?? '').split(':').map(Number);
  if (Number.isNaN(h)) throw new Error('Use --at HH:MM, for example --at 10:00');
  const midnight = Math.floor((now + IST) / (24 * HOUR)) * 24 * HOUR - IST;
  T = midnight + h * HOUR + (m || 0) * MIN;
}
console.log(`Showtime ${fmt(T)} Chennai time`);

const { data: users } = await db.auth.admin.listUsers({ perPage: 1000 });
const owner = users.users.find((u) => u.email?.toLowerCase() === process.env.OWNER_EMAIL.toLowerCase())?.id;
if (!owner) throw new Error('Owner account not found (OWNER_EMAIL)');
const guests = users.users.filter((u) => /^reviewer\d+@demo\.halt\.app$/.test(u.email ?? '')).map((u) => u.id);
const spots = check(await db.from('spots').select('id, name, market_code').eq('owner_id', owner), 'spots');
const markets = Object.fromEntries(check(await db.from('markets').select('*'), 'markets').map((m) => [m.code, m]));

const STORED = ['checked_in', 'partially_released'];
const COMING = ['reserved', 'confirmed'];
const load = async () =>
  check(
    await db
      .from('bookings')
      .select('*')
      .eq('is_demo', true)
      .in('status', [...STORED, ...COMING])
      .or(`spot_id.in.(${spots.map((s) => s.id).join(',')}),traveller_id.eq.${owner}`)
      .order('drop_at'),
    'bookings',
  );

// 1. A fresh new request at every store that has none.
const NAMES = ['Sofia', 'Arjun', 'Yuki', 'Priya', 'Omar', 'Lena'];
let rows = await load();
for (const s of spots) {
  if (rows.some((b) => b.spot_id === s.id && b.status === 'reserved' && b.host_response === 'none')) continue;
  const m = markets[s.market_code];
  const id = crypto.randomUUID();
  const traveller = guests[Math.floor(Math.random() * guests.length)];
  const first = NAMES[Math.floor(Math.random() * NAMES.length)];
  const bags = 1 + Math.floor(Math.random() * 2);
  const created = T - 4 * MIN;
  const code = Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('');
  check(
    await db.from('bookings').insert({
      id, traveller_id: traveller, traveller_first_name: first, spot_id: s.id, market_code: s.market_code, booking_code: code,
      bag_count: bags, drop_at: iso(T + 2 * HOUR), collect_by: iso(T + 6 * HOUR), departure_at: iso(T + 8.5 * HOUR),
      transport_type: 'international_flight', status: 'reserved', host_response: 'none', hold_amount: m.daily_cap * bags,
      currency: m.currency, is_demo: true, last_activity_at: iso(created), created_at: iso(created),
    }),
    'new request',
  );
  check(await db.from('custody_events').insert([
    { booking_id: id, type: 'booked', actor_id: null, detail: { bags }, created_at: iso(created) },
    { booking_id: id, type: 'paid', actor_id: null, detail: { held: m.daily_cap * bags }, created_at: iso(created + MIN) },
  ]), 'timeline');
  check(await db.from('payments').insert({ booking_id: id, user_id: traveller, kind: 'hold', status: 'authorized', held_amount: m.daily_cap * bags, captured_amount: 0, currency: m.currency, created_at: iso(created + MIN) }), 'payment');
  console.log(`+ new request at ${s.name}: ${first}, ${bags} bag(s)`);
}
rows = await load();

// 2. Work out how far each booking moves.
const moves = [];
// Stored bags: one shift for all, so the morning keeps its shape. The latest drop-off lands 45 min before showtime.
const stored = rows.filter((b) => STORED.includes(b.status));
if (stored.length) {
  const latest = Math.max(...stored.map((b) => ms(b.drop_at)));
  const d = T - 45 * MIN - latest;
  for (const b of stored) moves.push([b, d]);
}
// Arrivals: confirmed first, then new requests, from showtime + 1 h, 30 min apart.
const coming = rows
  .filter((b) => COMING.includes(b.status))
  .sort((a, b) => Number(a.status === 'reserved') - Number(b.status === 'reserved') || ms(a.drop_at) - ms(b.drop_at));
coming.forEach((b, i) => moves.push([b, T + HOUR + i * 30 * MIN - ms(b.drop_at)]));

// 3. Move every time on the booking and everything hanging off it by the same amount. Timelines are
//    append-only, so a booking is moved by purging it (purge_demo_bookings, demo bookings only) and
//    inserting it again with the same id, bags, timeline, pickup code and payments, all shifted.
//    Chat messages on a moved booking are not kept.
const shift = (row, fields, d) => {
  const out = { ...row };
  for (const f of fields) if (out[f]) out[f] = iso(ms(out[f]) + d);
  return out;
};
const BACKUP = join(tmpdir(), `halt-demo-refresh-${now}.jsonl`);
const B_FIELDS = ['drop_at', 'drop_window_until', 'collect_by', 'departure_at', 'handover_until', 'checked_in_at', 'checkin_completed_at', 'last_activity_at', 'host_wait_until', 'release_verified_until', 'expires_at', 'created_at'];
for (const [b, d] of moves) {
  if (Math.abs(d) < MIN) continue;
  const get = async (table, col = 'booking_id', val = b.id) => check(await db.from(table).select('*').eq(col, val), table);
  const priv = await get('booking_private');
  const bags = await get('bags');
  const events = (await get('custody_events')).filter((e) => !(COMING.includes(b.status) && e.type === 'late_reminder'));
  const codes = await get('pickup_codes');
  const pays = await get('payments');
  const tags = bags.length ? check(await db.from('tags').select('id, used_by_bag_id').in('used_by_bag_id', bags.map((g) => g.id)), 'tags') : [];

  appendFileSync(BACKUP, JSON.stringify({ b, priv, bags, events, codes, pays, tags }) + '\n'); // to rebuild by hand if an insert fails
  check(await db.rpc('purge_demo_bookings', { p_ids: [b.id] }), 'purge');
  const row = shift(b, B_FIELDS, d);
  if (COMING.includes(b.status)) Object.assign(row, { reminders: {}, late_eta: null, drop_window_until: null });
  check(await db.from('bookings').insert(row), `booking ${b.id}`);
  if (priv.length) check(await db.from('booking_private').insert(priv), 'booking_private');
  if (bags.length) check(await db.from('bags').insert(bags.map((g) => shift(g, ['checked_in_at', 'created_at'], d))), 'bags');
  for (const t of tags) check(await db.from('tags').update({ used_by_bag_id: t.used_by_bag_id }).eq('id', t.id), 'tags');
  if (events.length) check(await db.from('custody_events').insert(events.map((e) => shift(e, ['created_at'], d))), 'custody_events');
  if (codes.length) check(await db.from('pickup_codes').insert(codes.map((c) => shift(c, ['expires_at', 'created_at', 'used_at', 'invalidated_at'], d))), 'pickup_codes');
  for (const p of pays) check(await db.from('payments').update({ booking_id: b.id, created_at: iso(ms(p.created_at) + d) }).eq('id', p.id), 'payments');
}

const spotName = Object.fromEntries(spots.map((s) => [s.id, s.name]));
for (const b of await load()) {
  const who = b.traveller_id === owner ? 'you (traveller)' : b.traveller_first_name;
  console.log(`  ${(spotName[b.spot_id] ?? 'other store').padEnd(22)} ${String(who).padEnd(16)} ${b.status.padEnd(11)} drop ${fmt(ms(b.drop_at))}  collect ${fmt(ms(b.collect_by))}`);
}
console.log('✓ Demo refreshed. Close and reopen the app to see it.');
