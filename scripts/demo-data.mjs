// Demo data, for one account only: the owner's (OWNER_EMAIL in .env). Nobody else gets demo data.
//   npm run demo:reset
// Safe to re-run. Each run:
//   1. Removes every demo booking in the database (bookings marked is_demo, with their bags, timeline,
//      reviews, payments and earnings) and the owner's wallet history, so rehearsals start clean.
//      Real bookings (is_demo = false) are never touched.
//   2. Creates the owner's account if it does not exist yet (without a password: sign up in the app first instead),
//      makes them the host of Marina Café, and marks their profile as a demo profile, so bookings they
//      make while rehearsing are cleared by the next run.
//   3. Owner as a traveller: 16 past trips in Chennai and London with bags, timelines, receipts,
//      reviews, and a Halt Coins wallet (welcome bonus, a bought pack, rewards, two stays paid partly
//      with coins).
//   4. Owner as a host (Marina Café): about three months of guests with reviews and earnings
//      (paid / available / on hold by age), and today: guests storing bags and guests arriving later.
//      Also a second place, Santhome Guest House, so the store switcher has something to switch to.
//      Each place has one new request waiting to be accepted.
//   5. Owner as a traveller today: bags stored now at Mylapore Filter Coffee House and a booking tomorrow.
// Times are relative to now, so run it on demo morning.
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
const OWNER = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
if (!url || !key) {
  console.error('Set EXPO_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.');
  process.exit(1);
}
if (!OWNER) {
  console.error('Set OWNER_EMAIL in .env: the one account that gets demo data.');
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
async function insertAll(table, rows) {
  for (let i = 0; i < rows.length; i += 400) check(await db.from(table).insert(rows.slice(i, i + 400)), table);
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const now = Date.now();
const iso = (t) => new Date(t).toISOString();
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
// Same numbers on every run (the times move with "now").
let seed = 20261205;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (a) => a[Math.floor(rnd() * a.length)];
const randInt = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const randCode = () => Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');

// ------------------------------------------------------------------ lookups
const users = check(await db.auth.admin.listUsers({ page: 1, perPage: 1000 }), 'users').users;
let owner = users.find((u) => u.email?.toLowerCase() === OWNER)?.id;
if (!owner) {
  const created = check(
    await db.auth.admin.createUser({ email: OWNER, email_confirm: true, user_metadata: { name: 'Rohit', terms_accepted: true, language: 'en' } }),
    'create owner',
  );
  owner = created.user.id;
  console.log(`✓ created the account ${OWNER} without a password: next time sign up in the app first, then run this script`);
}
const guestPool = users.filter((u) => /^reviewer\d+@demo\.halt\.app$/.test(u.email ?? '')).map((u) => u.id);
if (guestPool.length === 0) {
  console.error('✗ guest accounts not found. Run node scripts/seed.mjs first.');
  process.exit(1);
}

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
const santhome = spot('Santhome Guest House'); // the owner's second place
const markets = Object.fromEntries(check(await db.from('markets').select('*'), 'markets').map((m) => [m.code, m]));
const coinValue = (m) => m.coin_value ?? (m.currency === 'GBP' ? 1 : 100);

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
const old = check(await db.from('bookings').select('id').eq('is_demo', true), 'old demo bookings');
const oldIds = old.map((b) => b.id);
for (let i = 0; i < oldIds.length; i += 200) {
  const ids = oldIds.slice(i, i + 200);
  check(await db.from('ledger_entries').delete().in('booking_id', ids), 'old ledger');
  check(await db.from('payments').delete().in('booking_id', ids), 'old payments');
  check(await db.from('credit_transactions').delete().in('booking_id', ids), 'old coin history');
  // Bags, timeline, reviews and pickup codes go with the booking; tags are freed. Demo bookings only.
  check(await db.rpc('purge_demo_bookings', { p_ids: ids }), 'old bookings');
}
check(await db.from('ledger_entries').delete().eq('host_id', owner), 'owner ledger');
check(await db.from('credit_transactions').delete().eq('user_id', owner), 'owner coin history');
check(await db.from('credit_balances').delete().eq('user_id', owner), 'owner wallet');
check(await db.from('plan_cache').delete().eq('user_id', owner), 'owner plan cache');
check(
  await db.from('profiles').update({ name: 'Rohit', blocked_reason: null, last_mode: 'traveller', is_demo: true, terms_accepted_at: iso(now - 125 * DAY) }).eq('user_id', owner),
  'owner profile',
);
check(await db.from('spots').update({ owner_id: owner, closed_today_date: null, full_today_date: null }).eq('id', marinaCafe.id), 'Marina Café host');
marinaCafe.owner_id = owner;
check(await db.from('spots').update({ owner_id: owner, closed_today_date: null, full_today_date: null }).eq('id', santhome.id), 'Santhome host');
santhome.owner_id = owner;
console.log(`✓ reset: ${oldIds.length} demo bookings removed; Marina Café now belongs to ${OWNER}`);

// ------------------------------------------------------------------ helpers
// Real seeded tag codes, away from the printed sheet (the first 20): bags in storage now take
// the last 12; released bags in the history cycle through codes 20–187 (a released bag frees its tag).
const ALL_TAGS = tagCodes(200);
const spareTags = ALL_TAGS.slice(-12);
let historyTag = 0;
const rows = { bookings: [], bags: [], events: [], payments: [], ledger: [], reviews: [], coins: [] };

/**
 * One booking with its bags, timeline, payment and host earnings.
 * status: 'released' (history), 'checked_in' (storing now), 'confirmed' (arriving later) or 'reserved'
 * (a new request the host hasn't answered yet).
 * coins: coins the traveller spent on it (owner trips only).
 */
function addBooking({ s, traveller, firstName, bags, dropAt, hours, status = 'released', transport = 'domestic_flight', bagDescs = [], review, coins = 0 }) {
  const m = markets[s.market_code];
  const cv = coinValue(m);
  const id = crypto.randomUUID();
  const collectBy = dropAt + hours * HOUR;
  const released = status === 'released';
  const perBag = priceForBag(m, hours * HOUR);
  const total = bags * perBag;
  const fromCoins = Math.min(total, coins * cv);
  const fromCard = total - fromCoins;
  const hold = m.daily_cap * bags;
  rows.bookings.push({
    id, traveller_id: traveller, traveller_first_name: firstName, spot_id: s.id, market_code: s.market_code,
    booking_code: randCode(), bag_count: bags, drop_at: iso(dropAt), collect_by: iso(collectBy),
    departure_at: iso(collectBy + 2.5 * HOUR), transport_type: transport, status,
    host_response: status === 'reserved' ? 'none' : 'accepted', hold_amount: hold, currency: m.currency, is_demo: true,
    checked_in_at: ['confirmed', 'reserved'].includes(status) ? null : iso(dropAt + 4 * 60_000),
    checkin_completed_at: ['confirmed', 'reserved'].includes(status) ? null : iso(dropAt + 6 * 60_000),
    last_activity_at: iso(released ? collectBy : status === 'checked_in' ? dropAt + 6 * 60_000 : dropAt - 3 * HOUR),
    released_at: released ? iso(collectBy) : null,
    final_amount: released ? total : null,
    credits_used: released ? fromCoins : 0,
    coins_used: released ? coins : 0,
    coins_earned: 0,
    created_at: iso(dropAt - 6 * HOUR),
  });
  const ev = (type, t, detail = {}, actor = null, bagId = null) =>
    rows.events.push({ booking_id: id, bag_id: bagId, type, actor_id: actor, detail, created_at: iso(t) });
  const booked = status === 'reserved' ? now - 4 * 60_000 : dropAt - (status === 'confirmed' ? 3 : 6) * HOUR;
  ev('booked', booked, { bags }, traveller);
  ev('paid', booked + 2 * 60_000, { held: hold }, null);
  if (status !== 'reserved') ev('accepted', booked + 9 * 60_000, {}, s.owner_id);
  rows.payments.push({
    booking_id: id, user_id: traveller, kind: 'hold', status: released ? 'captured' : 'authorized',
    held_amount: hold, captured_amount: released ? fromCard : 0, currency: m.currency, created_at: iso(booked + 2 * 60_000),
  });
  if (status === 'confirmed' || status === 'reserved') return { id, total, fromCard };

  for (let p = 1; p <= bags; p++) {
    const bagId = crypto.randomUUID();
    const desc = bagDescs[p - 1] ?? 'Black backpack';
    const tag = released ? ALL_TAGS[20 + (historyTag++ % 168)] : spareTags.shift();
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
  if (!released) return { id, total, fromCard };

  ev('pickup_code_issued', dropAt + 7 * 60_000, {}, traveller);
  ev('pickup_verified', collectBy - bags * 60_000, {}, s.owner_id);
  ev('released', collectBy, {}, s.owner_id);
  ev('payment_captured', collectBy + 30_000, { amount: fromCard, credits: fromCoins, coins }, null);
  const age = now - collectBy;
  rows.ledger.push({
    booking_id: id, host_id: s.owner_id, party: 'host', amount: hostShare(m, total, bags), currency: m.currency,
    status: age > 7 * DAY ? 'paid' : age > DAY ? 'available' : 'on_hold', available_at: iso(collectBy + DAY), created_at: iso(collectBy),
  });
  if (review) {
    ev('reviewed', collectBy + 40 * 60_000, { stars: review.stars }, traveller); // hides "Rate your stay", like submit_review
    rows.reviews.push({
      booking_id: id, spot_id: s.id, author_id: traveller, stars: review.stars, tags: review.tags, comment: review.comment,
      language: review.language ?? 'en', stay_minutes: hours * 60, created_at: iso(collectBy + 40 * 60_000),
    });
  }
  return { id, total, fromCard, collectBy };
}
// A time `daysAgo` days back at a local hour (Chennai is UTC+5:30, London is UTC+0 in winter).
const atLocal = (daysAgo, localHour, tz) => {
  const offset = (tz === 'Asia/Kolkata' ? 5.5 : 0) * HOUR;
  const t = now - daysAgo * DAY;
  const midnight = Math.floor((t + offset) / DAY) * DAY - offset; // that day's 00:00 in the spot's own time
  return midnight + localHour * HOUR;
};

// ------------------------------------------------------------------ 2. owner as a traveller
const OWNER_TRIPS = [
  { spot: 'Pondy Bazaar Silk Lounge', daysAgo: 112, hour: 11, bags: 2, hours: 5, transport: 'train', descs: ['Grey cabin trolley', 'Black laptop backpack'], stars: 5, tags: ['friendly', 'careful'], comment: 'Dropped my bags and went shopping in T. Nagar. Smooth.' },
  { spot: 'Airport Transit Inn', daysAgo: 104, hour: 9, bags: 1, hours: 8, transport: 'domestic_flight', descs: ['Grey cabin trolley'], stars: 4, tags: ['easy_to_find'], comment: 'Close to the airport, good for a long layover.' },
  { spot: 'Central Station Tiffin', daysAgo: 96, hour: 7, bags: 2, hours: 4, transport: 'train', descs: ['Grey cabin trolley', 'Blue duffel bag'], stars: 5, tags: ['friendly'], comment: 'Right opposite Central. Had breakfast while I waited.' },
  { spot: 'Platform Coffee', daysAgo: 88, hour: 10, bags: 1, hours: 6, transport: 'train', descs: ['Black laptop backpack'], stars: 5, tags: ['careful', 'friendly'], comment: 'Perfect before the evening train from King\'s Cross.' },
  { spot: 'Victoria Rest Hotel', daysAgo: 86, hour: 9, bags: 2, hours: 7, transport: 'bus', descs: ['Grey cabin trolley', 'Black laptop backpack'], stars: 4, tags: ['easy_to_find'], comment: 'Two minutes from the coach station.' },
  { spot: 'Granary Corner Shop', daysAgo: 84, hour: 12, bags: 1, hours: 3, transport: 'international_flight', descs: ['Grey cabin trolley'], stars: 4, tags: ['friendly'], comment: 'Quick and easy.' },
  { spot: 'Mylapore Filter Coffee House', daysAgo: 71, hour: 8, bags: 1, hours: 5, transport: 'domestic_flight', descs: ['Black laptop backpack'], stars: 5, tags: ['friendly', 'careful'], comment: 'Best filter coffee, and they kept my bag safe.' },
  { spot: 'Egmore Book & Bag', daysAgo: 63, hour: 13, bags: 2, hours: 4, transport: 'train', descs: ['Grey cabin trolley', 'Brown leather bag'], stars: 4, tags: ['easy_to_find'], comment: 'Easy walk from Egmore station.', coins: 300 },
  { spot: 'Sea View Hotel', daysAgo: 52, hour: 9, bags: 2, hours: 9, transport: 'international_flight', descs: ['Large black suitcase', 'Grey cabin trolley'], stars: 5, tags: ['careful'], comment: 'Bags kept in a locked room. Very professional.' },
  { spot: 'Pondy Bazaar Silk Lounge', daysAgo: 44, hour: 10, bags: 1, hours: 6, transport: 'domestic_flight', descs: ['Black laptop backpack'], stars: 4, tags: ['friendly'], comment: 'Quiet place near the church, helpful staff.' },
  { spot: 'Bus Stand Café', daysAgo: 37, hour: 6, bags: 3, hours: 3, transport: 'bus', descs: ['Large black suitcase', 'Grey cabin trolley', 'Tote bag'], stars: 4, tags: ['easy_to_find'], comment: 'Handy right next to Koyambedu.' },
  { spot: 'Airport Road Dosa Point', daysAgo: 29, hour: 11, bags: 1, hours: 4, transport: 'domestic_flight', descs: ['Grey cabin trolley'], stars: 5, tags: ['friendly'], comment: 'Great dosa, bags safe, off to the airport on time.' },
  { spot: 'Night Owl Kitchen', daysAgo: 21, hour: 18, bags: 2, hours: 4, transport: 'train', descs: ['Grey cabin trolley', 'Black laptop backpack'], stars: 4, tags: ['friendly'], comment: 'Open late, which saved my evening.', coins: 250 },
  { spot: 'Beach Corner Store', daysAgo: 14, hour: 9, bags: 1, hours: 5, transport: 'domestic_flight', descs: ['Black laptop backpack'], stars: 5, tags: ['easy_to_find', 'friendly'], comment: 'Walked the beach without dragging my bag around.' },
  { spot: 'Central Station Tiffin', daysAgo: 8, hour: 8, bags: 1, hours: 3, transport: 'train', descs: ['Grey cabin trolley'], stars: 5, tags: ['friendly'], comment: 'Second time here. Still great.' },
  { spot: 'Sea View Hotel', daysAgo: 3, hour: 10, bags: 2, hours: 6, transport: 'domestic_flight', descs: ['Grey cabin trolley', 'Black laptop backpack'] },
];
const wallet = [{ t: now - 120 * DAY, amount: 50, reason: 'welcome', booking_id: null }];
let coinBalance = 50;
const pack = { t: now - 75 * DAY, amount: 525, reason: 'top_up', booking_id: null }; // ₹500 pack, +5 % bonus
let packAdded = false;
for (const trip of OWNER_TRIPS) {
  const s = spot(trip.spot);
  const dropAt = atLocal(trip.daysAgo, trip.hour, s.timezone);
  if (!packAdded && dropAt > pack.t) {
    wallet.push(pack);
    coinBalance += pack.amount;
    packAdded = true;
  }
  const coins = Math.min(trip.coins ?? 0, coinBalance);
  const b = addBooking({
    s, traveller: owner, firstName: 'Rohit', bags: trip.bags, dropAt, hours: trip.hours, transport: trip.transport, bagDescs: trip.descs,
    coins,
    review: trip.stars ? { stars: trip.stars, tags: trip.tags, comment: trip.comment, language: 'en' } : undefined,
  });
  if (coins) {
    wallet.push({ t: dropAt - 6 * HOUR, amount: -coins, reason: 'booking', booking_id: b.id });
    coinBalance -= coins;
  }
  const reward = Math.floor((b.fromCard * 0.05) / coinValue(markets[s.market_code]));
  if (reward > 0) {
    wallet.push({ t: b.collectBy + 60_000, amount: reward, reason: 'reward', booking_id: b.id });
    coinBalance += reward;
    rows.bookings.find((x) => x.id === b.id).coins_earned = reward;
  }
}
for (const w of wallet) rows.coins.push({ user_id: owner, currency: 'HLC', amount: w.amount, reason: w.reason, booking_id: w.booking_id, created_at: iso(w.t) });

// ------------------------------------------------------------------ 3. owner as a host: Marina Café
const NAMES = [
  'Sofia', 'Arjun', 'Emma', 'Kenji', 'Lukas', 'Priya', 'Mateo', 'Aisha', 'Noah', 'Meera', 'Lucas', 'Yuki', 'Hannah', 'Karthik', 'Olivia',
  'Ravi', 'Chloe', 'Ahmed', 'Isabella', 'Vikram', 'Mia', 'Daniel', 'Ananya', 'Leon', 'Sara', 'Rahul', 'Grace', 'Diego', 'Lea', 'Sanjay',
  'Amelia', 'Tom', 'Divya', 'Felix', 'Nina', 'Omar', 'Julia', 'Hiro', 'Kavya', 'Ben',
];
const BAGS = ['Red cabin trolley', 'Grey laptop backpack', 'Black duffel bag', 'Large green suitcase', 'Navy hiking backpack', 'Blue hard-shell suitcase', 'Tote bag', 'Brown leather bag', 'Black backpack', 'Silver suitcase'];
const COMMENTS = {
  5: ['Lovely café, my bags were safe and the coffee was great.', 'Super easy. Right at the beach, staff were friendly.', 'Exactly what I needed before my flight.', 'Fast check-in, careful with my bags. Will use again.', 'Perfect spot to leave bags and enjoy Marina beach.', 'Toller Ort, sehr freundlich und schnell!'],
  4: ['Good place, a little busy at lunch time.', 'Easy to find, quick pickup.', 'Friendly staff, would come back.', 'Worked well, slightly hard to park nearby.'],
  3: ['Fine, but I had to wait a few minutes at pickup.', 'OK, the café was crowded.'],
};
const TAGS = { 5: [['friendly', 'careful'], ['easy_to_find'], ['careful'], ['friendly']], 4: [['easy_to_find'], ['friendly']], 3: [[]] };
const TRANSPORT = ['domestic_flight', 'domestic_flight', 'international_flight', 'train', 'train', 'bus'];
let hosted = 0;
for (let d = 92; d >= 1; d--) {
  const day = new Date(now - d * DAY);
  const weekend = [0, 6].includes(day.getUTCDay());
  const guests = randInt(0, 2) + (weekend ? 1 : 0);
  for (let g = 0; g < guests; g++) {
    const bags = rnd() < 0.55 ? 1 : rnd() < 0.8 ? 2 : 3;
    const hours = randInt(2, 8);
    const startHour = randInt(8, Math.min(19, 23 - hours));
    const dropAt = atLocal(d, startHour + rnd() * 0.75, marinaCafe.timezone);
    if (dropAt + hours * HOUR > now - 2 * HOUR) continue;
    const roll = rnd();
    const stars = roll < 0.62 ? 5 : roll < 0.92 ? 4 : 3;
    const name = pick(NAMES);
    const comment = pick(COMMENTS[stars]);
    addBooking({
      s: marinaCafe, traveller: pick(guestPool), firstName: name, bags, dropAt, hours, transport: pick(TRANSPORT),
      bagDescs: Array.from({ length: bags }, () => pick(BAGS)),
      review: rnd() < 0.45 ? { stars, tags: pick(TAGS[stars]), comment, language: /Toller/.test(comment) ? 'de' : 'en' } : undefined,
    });
    hosted++;
  }
}
// Today: three guests storing bags, two arriving later (if the café is still open then).
const TODAY = [
  { name: 'Lukas', bags: 2, since: 2, hours: 9, transport: 'international_flight', descs: ['Grey cabin trolley', 'Green duffel bag'] },
  { name: 'Aisha', bags: 1, since: 1, hours: 5, transport: 'domestic_flight', descs: ['Pink hard-shell suitcase'] },
  { name: 'Mateo', bags: 1, since: 0.5, hours: 6, transport: 'train', descs: ['Navy hiking backpack'] },
];
for (const g of TODAY) {
  addBooking({ s: marinaCafe, traveller: pick(guestPool), firstName: g.name, bags: g.bags, dropAt: now - g.since * HOUR, hours: g.hours, status: 'checked_in', transport: g.transport, bagDescs: g.descs });
}
const istHourLater = (h) => (new Date(now + h * HOUR).getUTCHours() + 5.5) % 24;
for (const g of [{ name: 'Priya', bags: 1, in: 2, hours: 5 }, { name: 'Hannah', bags: 2, in: 4, hours: 4 }]) {
  if (istHourLater(g.in + g.hours) < 7 || istHourLater(g.in) < 7) continue; // would run past midnight
  addBooking({ s: marinaCafe, traveller: pick(guestPool), firstName: g.name, bags: g.bags, dropAt: now + g.in * HOUR, hours: g.hours, status: 'confirmed', transport: 'train' });
}

// Second place: Santhome Guest House, a quieter history and one guest storing bags today.
for (let d = 60; d >= 2; d -= 3) {
  const bags = rnd() < 0.6 ? 1 : 2;
  const hours = randInt(3, 8);
  const dropAt = atLocal(d, randInt(9, 14), santhome.timezone);
  const roll = rnd();
  const stars = roll < 0.6 ? 5 : 4;
  addBooking({
    s: santhome, traveller: pick(guestPool), firstName: pick(NAMES), bags, dropAt, hours, transport: pick(TRANSPORT),
    bagDescs: Array.from({ length: bags }, () => pick(BAGS)),
    review: rnd() < 0.4 ? { stars, tags: pick(TAGS[stars]), comment: pick(COMMENTS[stars]), language: 'en' } : undefined,
  });
  hosted++;
}
addBooking({ s: santhome, traveller: pick(guestPool), firstName: 'Ravi', bags: 1, dropAt: now - 1.5 * HOUR, hours: 6, status: 'checked_in', transport: 'domestic_flight', bagDescs: ['Blue hard-shell suitcase'] });

// New requests waiting for the host: one at each place.
const REQUESTS = [
  { s: marinaCafe, name: 'Kenji', bags: 2, in: 1, hours: 4, transport: 'international_flight' },
  { s: santhome, name: 'Meera', bags: 1, in: 2, hours: 5, transport: 'train' },
];
for (const r of REQUESTS) {
  // Early in the morning the café isn't open yet: ask for a drop-off later in the day instead.
  const dropAt = istHourLater(r.in) < 8 ? atLocal(0, 10 + r.in, r.s.timezone) : now + r.in * HOUR;
  addBooking({ s: r.s, traveller: pick(guestPool), firstName: r.name, bags: r.bags, dropAt, hours: r.hours, status: 'reserved', transport: r.transport });
}

// ------------------------------------------------------------------ 5. owner as a traveller today
// Bags stored right now (shows on Home as "Your booking") and a booking for tomorrow morning.
const nowTrip = spot('Mylapore Filter Coffee House');
addBooking({ s: nowTrip, traveller: owner, firstName: 'Rohit', bags: 2, dropAt: now - HOUR, hours: 5, status: 'checked_in', transport: 'domestic_flight', bagDescs: ['Grey cabin trolley', 'Black laptop backpack'] });
const tomorrow = spot('Airport Transit Inn');
addBooking({ s: tomorrow, traveller: owner, firstName: 'Rohit', bags: 1, dropAt: atLocal(-1, 10, tomorrow.timezone), hours: 6, status: 'confirmed', transport: 'domestic_flight' });

// ------------------------------------------------------------------ write
await insertAll('bookings', rows.bookings);
await insertAll('bags', rows.bags.map(({ _inStorage, ...b }) => b));
// Bags in storage hold their tag, exactly like a real check-in.
for (const b of rows.bags.filter((x) => x._inStorage)) check(await db.from('tags').update({ used_by_bag_id: b.id }).eq('code', b.tag_code), 'link tag');
await insertAll('custody_events', rows.events);
await insertAll('payments', rows.payments);
await insertAll('ledger_entries', rows.ledger);
await insertAll('reviews', rows.reviews);
await insertAll('credit_transactions', rows.coins);
check(await db.from('credit_balances').upsert({ user_id: owner, currency: 'HLC', amount: coinBalance }, { onConflict: 'user_id,currency' }), 'owner wallet');
for (const s of spots) check(await db.rpc('refresh_spot_rating', { p_spot: s.id }), 'rating');

const fmt = (minor, cur) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: cur }).format(minor / 100);
const ownerLedger = rows.ledger.filter((l) => l.host_id === owner);
console.log(`✓ ${OWNER} as a traveller: ${OWNER_TRIPS.length} past trips, ${rows.reviews.filter((r) => r.author_id === owner).length} reviewed, wallet ${coinBalance} coins`);
console.log(`✓ Marina Café: ${hosted} past guests, ${rows.reviews.filter((r) => r.spot_id === marinaCafe.id).length} reviews, ${fmt(ownerLedger.reduce((a, l) => a + l.amount, 0), 'INR')} earned`);
console.log(`✓ Today: ${rows.bookings.filter((b) => b.status === 'checked_in').length} bookings with bags stored, ${rows.bookings.filter((b) => b.status === 'confirmed').length} arriving later, ${rows.bookings.filter((b) => b.status === 'reserved').length} new requests`);
console.log(`✓ ${OWNER} hosts Marina Café and Santhome Guest House, and has bags stored now plus a trip tomorrow`);
console.log('Done. Run again on demo morning: times are relative to now.');
