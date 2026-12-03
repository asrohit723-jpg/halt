// Demo data for the demo script (PRD section 14): a lived-in traveller (Anna) and host (Marina Café).
// Run it on demo morning, after `node scripts/seed.mjs` has run once:  npm run demo:reset
// Safe to re-run. Each run:
//   1. Clears Anna's bookings, credits, cached plans and any block, and resets Marina Café's day switches,
//      so rehearsal bookings never show up in the demo.
//   2. Anna: three past trips (London, Chennai Central, Sea View Hotel) with bags, timeline, receipts and her reviews.
//   3. Marina Café: earnings for every released booking (paid / available / on hold by age), a few stays
//      earlier this month, and today: one guest storing 2 bags and one guest arriving later.
//      "New requests" stays empty so Anna's live booking is the one the host accepts.
// Times are relative to now, so run it within a few hours of the demo.
import { createClient } from '@supabase/supabase-js';
import { existsSync, readFileSync } from 'node:fs';

import { tagCodes } from './tags.mjs';

for (const f of ['.env', '.env.local']) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const url = process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Set EXPO_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.');
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

function check(res, what) {
  if (res.error) {
    console.error(`✗ ${what}:`, res.error.message);
    process.exit(1);
  }
  return res.data;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const now = Date.now();
const iso = (t) => new Date(t).toISOString();
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const randCode = () => Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');

// ------------------------------------------------------------------ lookups
const users = check(await db.auth.admin.listUsers({ page: 1, perPage: 1000 }), 'users').users;
const uid = (email) => {
  const u = users.find((x) => x.email === email);
  if (!u) {
    console.error(`✗ ${email} not found. Run node scripts/seed.mjs first.`);
    process.exit(1);
  }
  return u.id;
};
const anna = uid('anna@demo.halt.app');
const marina = uid('marina@demo.halt.app');
const guestA = uid('reviewer1@demo.halt.app');
const guestB = uid('reviewer2@demo.halt.app');
const guestPool = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => uid(`reviewer${i}@demo.halt.app`));

const spots = check(await db.from('spots').select('id, name, owner_id, market_code, timezone'), 'spots');
const spot = (name) => {
  const s = spots.find((x) => x.name === name);
  if (!s) {
    console.error(`✗ spot "${name}" not found. Run node scripts/seed.mjs first.`);
    process.exit(1);
  }
  return s;
};
const marinaCafe = spot('Marina Café');
const markets = Object.fromEntries(check(await db.from('markets').select('*'), 'markets').map((m) => [m.code, m]));

// Same rules as supabase/functions/_shared/logic/pricing.ts.
function priceForBag(m, ms) {
  const h = Math.max(1, Math.ceil(ms / HOUR - 1e-9));
  const full = Math.floor(h / 24);
  const rest = h % 24;
  const block = rest <= 0 ? 0 : Math.min(m.daily_cap, m.first_block_price + Math.max(0, rest - m.first_block_hours) * m.hourly_price);
  return full * m.daily_cap + block;
}
function hostShare(m, total, bags) {
  const net = Math.round(total / (1 + Number(m.tax_rate)));
  return Math.min(net, Math.max(Math.round(net / 2), m.host_min_per_bag * bags));
}

// ------------------------------------------------------------------ 1. reset
const old = check(await db.from('bookings').select('id').or(`traveller_id.eq.${anna},and(spot_id.eq.${marinaCafe.id},traveller_first_name.in.(Lukas,Priya,Sofia,Arjun,Emma,Kenji))`), 'old demo bookings');
if (old.length) {
  const ids = old.map((b) => b.id);
  check(await db.from('ledger_entries').delete().in('booking_id', ids), 'old ledger');
  check(await db.from('payments').delete().in('booking_id', ids), 'old payments');
  // Bags, timeline, reviews and pickup codes go with the booking; tags are freed. Demo bookings only.
  check(await db.rpc('purge_demo_bookings', { p_ids: ids }), 'old bookings');
}
check(await db.from('ledger_entries').delete().eq('host_id', marina), 'marina ledger');
check(await db.from('credit_transactions').delete().eq('user_id', anna), 'anna credit history');
check(await db.from('credit_balances').delete().eq('user_id', anna), 'anna credits');
check(await db.from('plan_cache').delete().eq('user_id', anna), 'anna plan cache');
check(await db.from('profiles').update({ blocked_reason: null, language: 'de', display_currency: 'EUR', last_mode: 'traveller' }).eq('user_id', anna), 'anna profile');
check(await db.from('profiles').update({ last_mode: 'host' }).eq('user_id', marina), 'marina profile');
check(await db.from('spots').update({ closed_today_date: null, full_today_date: null }).eq('id', marinaCafe.id), 'marina day switches');
console.log(`✓ reset (${old.length} old demo bookings removed)`);

// ------------------------------------------------------------------ helpers
// Real seeded tag codes, away from the printed sheet (the first 20): bags in storage now take
// the last 12; released bags in the history reuse codes 100–179 (a released bag frees its tag).
const ALL_TAGS = tagCodes(200);
const spareTags = ALL_TAGS.slice(-12);
let historyTag = 0;
const rows = { bookings: [], bags: [], events: [], payments: [], ledger: [], reviews: [] };

/**
 * One booking with its bags, timeline, payment and host earnings.
 * status: 'released' (history), 'checked_in' (storing now) or 'confirmed' (arriving later).
 */
function addBooking({ s, traveller, firstName, bags, dropAt, hours, status = 'released', transport = 'domestic_flight', bagDescs = [], review }) {
  const m = markets[s.market_code];
  const id = crypto.randomUUID();
  const collectBy = dropAt + hours * HOUR;
  const released = status === 'released';
  const perBag = priceForBag(m, hours * HOUR);
  const total = bags * perBag;
  const hold = m.daily_cap * bags;
  rows.bookings.push({
    id, traveller_id: traveller, traveller_first_name: firstName, spot_id: s.id, market_code: s.market_code,
    booking_code: randCode(), bag_count: bags, drop_at: iso(dropAt), collect_by: iso(collectBy),
    departure_at: iso(collectBy + 2.5 * HOUR), transport_type: transport, status,
    host_response: 'accepted', hold_amount: hold, currency: m.currency, is_demo: true,
    checked_in_at: status === 'confirmed' ? null : iso(dropAt + 4 * 60_000),
    checkin_completed_at: status === 'confirmed' ? null : iso(dropAt + 6 * 60_000),
    last_activity_at: iso(released ? collectBy : status === 'checked_in' ? dropAt + 6 * 60_000 : dropAt - 3 * HOUR),
    released_at: released ? iso(collectBy) : null,
    final_amount: released ? total : null,
  });
  const ev = (type, t, detail = {}, actor = null, bagId = null) =>
    rows.events.push({ booking_id: id, bag_id: bagId, type, actor_id: actor, detail, created_at: iso(t) });
  const booked = dropAt - (status === 'confirmed' ? 3 : 6) * HOUR;
  ev('booked', booked, { bags }, traveller);
  ev('paid', booked + 2 * 60_000, { hold }, null);
  ev('accepted', booked + 9 * 60_000, {}, s.owner_id);
  rows.payments.push({
    booking_id: id, user_id: traveller, kind: 'hold', status: released ? 'captured' : 'authorized',
    held_amount: hold, captured_amount: released ? total : 0, currency: m.currency, created_at: iso(booked + 2 * 60_000),
  });
  if (status === 'confirmed') return id;

  for (let p = 1; p <= bags; p++) {
    const bagId = crypto.randomUUID();
    const desc = bagDescs[p - 1] ?? 'Black backpack';
    const tag = released ? ALL_TAGS[100 + (historyTag++ % 80)] : spareTags.shift();
    rows.bags.push({
      id: bagId, booking_id: id, position: p, tag_code: tag, description: desc,
      checked_in_at: iso(dropAt + (3 + p) * 60_000),
      ai_check: {
        checkin: { tag_text: tag, matches_qr: 'yes', description: desc, contains_person_or_document: false },
        ...(released ? { pickup: { same_bag: 'yes', visible_change: 'none', note: 'Same bag, no visible change' } } : {}),
      },
      released_at: released ? iso(collectBy - (bags - p) * 60_000) : null,
      amount: released ? perBag : null,
      _inStorage: !released,
    });
    ev('bag_linked', dropAt + (3 + p) * 60_000, { position: p, tag, description: desc }, s.owner_id, bagId);
    if (released) {
      const ai = { same_bag: 'yes', visible_change: 'none', note: 'Same bag, no visible change' };
      ev('bag_released', collectBy - (bags - p) * 60_000, { position: p, tag, amount: perBag, ai }, s.owner_id, bagId);
    }
  }
  ev('checkin_complete', dropAt + 6 * 60_000, { bags }, s.owner_id);
  if (!released) return id;

  ev('pickup_code_issued', dropAt + 7 * 60_000, {}, traveller);
  ev('pickup_verified', collectBy - bags * 60_000, {}, s.owner_id);
  ev('released', collectBy, {}, s.owner_id);
  ev('payment_captured', collectBy + 30_000, { amount: total, credits: 0 }, null);
  const age = now - collectBy;
  rows.ledger.push({
    booking_id: id, host_id: s.owner_id, party: 'host', amount: hostShare(m, total, bags), currency: m.currency,
    status: age > 7 * DAY ? 'paid' : age > DAY ? 'available' : 'on_hold', available_at: iso(collectBy + DAY), created_at: iso(collectBy),
  });
  if (review) {
    ev('reviewed', collectBy + 40 * 60_000, { stars: review.stars }, traveller); // hides "Rate your stay", like submit_review
    rows.reviews.push({
      booking_id: id, spot_id: s.id, author_id: traveller, stars: review.stars, tags: review.tags, comment: review.comment,
      language: review.language, stay_minutes: hours * 60, created_at: iso(collectBy + 40 * 60_000),
    });
  }
  return id;
}
// Snap a time to a local hour in Chennai/London so history looks like normal opening hours.
const atLocalHour = (daysAgo, hourUtc) => {
  const d = new Date(now - daysAgo * DAY);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d.getTime();
};

// ------------------------------------------------------------------ 2. Anna's past trips
addBooking({
  s: spot('Platform Coffee'), traveller: anna, firstName: 'Anna', bags: 2, dropAt: atLocalHour(38, 10), hours: 5, transport: 'train',
  bagDescs: ['Blue hard-shell suitcase', 'Black backpack'],
  review: { stars: 5, tags: ['careful', 'friendly'], comment: 'Super einfach, direkt am Bahnhof. Kaffee war auch gut!', language: 'de' },
});
addBooking({
  s: spot('Central Station Tiffin'), traveller: anna, firstName: 'Anna', bags: 1, dropAt: atLocalHour(11, 4), hours: 3, transport: 'train',
  bagDescs: ['Blue hard-shell suitcase'],
  review: { stars: 4, tags: ['easy_to_find'], comment: 'Schnell und unkompliziert, gleich gegenüber vom Bahnhof.', language: 'de' },
});
addBooking({
  s: spot('Sea View Hotel'), traveller: anna, firstName: 'Anna', bags: 2, dropAt: atLocalHour(4, 5), hours: 6,
  bagDescs: ['Blue hard-shell suitcase', 'Black backpack'],
  review: { stars: 5, tags: ['careful'], comment: 'Taschen im abgeschlossenen Raum, sehr freundliches Personal.', language: 'de' },
});

// ------------------------------------------------------------------ 3. Marina Café: this month, today
const monthStart = new Date(now);
monthStart.setUTCDate(1);
monthStart.setUTCHours(0, 0, 0, 0);
const MONTH_GUESTS = [
  { name: 'Sofia', bags: 2, hours: 4, descs: ['Red cabin trolley', 'Grey laptop backpack'] },
  { name: 'Arjun', bags: 1, hours: 3, descs: ['Black duffel bag'] },
  { name: 'Emma', bags: 3, hours: 5, descs: ['Large green suitcase', 'Small green suitcase', 'Tote bag'] },
  { name: 'Kenji', bags: 1, hours: 2, descs: ['Navy hiking backpack'] },
];
MONTH_GUESTS.forEach((g, i) => {
  const drop = monthStart.getTime() + (i + 0.4) * ((now - 8 * HOUR - monthStart.getTime()) / MONTH_GUESTS.length);
  if (drop + g.hours * HOUR > now - 6 * HOUR) return; // early in the month there is no room for all of them
  addBooking({ s: marinaCafe, traveller: guestPool[(i + 2) % guestPool.length], firstName: g.name, bags: g.bags, dropAt: drop, hours: g.hours, status: 'released', bagDescs: g.descs });
});
addBooking({
  s: marinaCafe, traveller: guestA, firstName: 'Lukas', bags: 2, dropAt: now - 2 * HOUR, hours: 9, status: 'checked_in', transport: 'international_flight',
  bagDescs: ['Grey cabin trolley', 'Green duffel bag'],
});
addBooking({ s: marinaCafe, traveller: guestB, firstName: 'Priya', bags: 1, dropAt: now + 3 * HOUR, hours: 5, status: 'confirmed', transport: 'train' });

// ------------------------------------------------------------------ write
check(await db.from('bookings').insert(rows.bookings), 'bookings');
check(await db.from('bags').insert(rows.bags.map(({ _inStorage, ...b }) => b)), 'bags');
// Bags in storage hold their tag, exactly like a real check-in.
for (const b of rows.bags.filter((x) => x._inStorage)) check(await db.from('tags').update({ used_by_bag_id: b.id }).eq('code', b.tag_code), 'link tag');
check(await db.from('custody_events').insert(rows.events), 'timeline');
check(await db.from('payments').insert(rows.payments), 'payments');

// Earnings for every released booking at Marina Café, including the seeded review stays.
const marinaReleased = check(await db.from('bookings').select('id, bag_count, final_amount, released_at').eq('spot_id', marinaCafe.id).eq('status', 'released'), 'marina released');
const already = new Set(rows.ledger.map((l) => l.booking_id));
const mIN = markets[marinaCafe.market_code];
for (const b of marinaReleased) {
  if (already.has(b.id) || !b.final_amount) continue;
  const t = Date.parse(b.released_at);
  const age = now - t;
  rows.ledger.push({
    booking_id: b.id, host_id: marina, party: 'host', amount: hostShare(mIN, b.final_amount, b.bag_count), currency: 'INR',
    status: age > 7 * DAY ? 'paid' : age > DAY ? 'available' : 'on_hold', available_at: iso(t + DAY), created_at: iso(t),
  });
}
check(await db.from('ledger_entries').insert(rows.ledger), 'earnings');
check(await db.from('reviews').insert(rows.reviews), 'anna reviews');
for (const s of new Set(rows.reviews.map((r) => r.spot_id))) check(await db.rpc('refresh_spot_rating', { p_spot: s }), 'rating');

const fmt = (minor, cur) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: cur }).format(minor / 100);
const marinaEarned = rows.ledger.filter((l) => l.host_id === marina).reduce((a, l) => a + l.amount, 0);
console.log(`✓ Anna: ${rows.reviews.length} past trips, each reviewed`);
console.log(`✓ Marina Café: ${rows.ledger.filter((l) => l.host_id === marina).length} paid-out stays (${fmt(marinaEarned, 'INR')} earned in total)`);
console.log('✓ Marina Café today: Lukas storing 2 bags, Priya arriving in 3 h, no open requests');
console.log('Done. Run again on demo morning: times are relative to now.');
