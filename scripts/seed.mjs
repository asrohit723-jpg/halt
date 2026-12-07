// Seeds markets, demo users, 15 spots (12 Chennai, 3 London), reviews and 200 tags.
// Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... DEMO_PASSWORD=... node scripts/seed.mjs
// Safe to re-run: it upserts by natural keys and skips existing users.
import { createClient } from '@supabase/supabase-js';
import { readFileSync, existsSync } from 'node:fs';

import { tagCodes } from './tags.mjs';

// Load .env if present (never committed).
for (const f of ['.env', '.env.local']) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

const url = process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.DEMO_PASSWORD || process.env.EXPO_PUBLIC_DEMO_PASSWORD;
if (!url || !key || !password) {
  console.error('Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and DEMO_PASSWORD (or EXPO_PUBLIC_DEMO_PASSWORD).');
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

// ------------------------------------------------------------------ markets
const markets = [
  {
    code: 'IN', currency: 'INR', first_block_price: 4900, first_block_hours: 2, hourly_price: 2500, daily_cap: 19900,
    host_min_per_bag: 2500, tax_rate: 0.18, tax_label: 'GST', languages: ['en', 'ta', 'hi'],
    transport_buffers: { international_flight: 180, domestic_flight: 120, train: 45, bus: 30, other: 15 },
    safety_margin_min: 15, photo_retention_days: 30, stripe_min_charge: 50, credit_packs: [50000, 100000],
    valuables_limit: 1000000, claim_limit: 500000, default_timezone: 'Asia/Kolkata',
  },
  {
    code: 'GB', currency: 'GBP', first_block_price: 300, first_block_hours: 2, hourly_price: 150, daily_cap: 900,
    host_min_per_bag: 150, tax_rate: 0.2, tax_label: 'VAT', languages: ['en'],
    transport_buffers: { international_flight: 180, domestic_flight: 120, train: 45, bus: 30, other: 15 },
    safety_margin_min: 15, photo_retention_days: 30, stripe_min_charge: 30, credit_packs: [500, 1000],
    valuables_limit: 10000, claim_limit: 5000, default_timezone: 'Europe/London',
  },
];
check(await db.from('markets').upsert(markets, { onConflict: 'code' }), 'markets');
console.log('✓ markets');

// ------------------------------------------------------------------ users
async function ensureUser(email, meta, appMeta = {}) {
  const list = check(await db.auth.admin.listUsers({ page: 1, perPage: 1000 }), 'list users');
  const found = list.users.find((u) => u.email === email);
  if (found) return found.id;
  const u = check(
    await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: meta, app_metadata: appMeta }),
    `create ${email}`,
  );
  return u.user.id;
}

const anna = await ensureUser('anna@demo.halt.app', { name: 'Anna', terms_accepted: true, language: 'de' }, { is_demo: true });
const marinaHost = await ensureUser('marina@demo.halt.app', { name: 'Meena', terms_accepted: true, language: 'en' }, { is_demo: true });
const otherHost = await ensureUser('hosts@demo.halt.app', { name: 'Ravi', terms_accepted: true, language: 'en' }, { is_demo: true });
const londonHost = await ensureUser('london@demo.halt.app', { name: 'Oliver', terms_accepted: true, language: 'en' }, { is_demo: true });
const reviewers = [];
for (let i = 1; i <= 8; i++) reviewers.push(await ensureUser(`reviewer${i}@demo.halt.app`, { name: `Reviewer ${i}`, terms_accepted: true }, { is_demo: true }));

check(
  await db.from('profiles').update({ name: 'Anna', language: 'de', display_currency: 'EUR', is_demo: true, last_mode: 'traveller' }).eq('user_id', anna),
  'anna profile',
);
check(await db.from('profiles').update({ name: 'Meena', language: 'en', display_currency: 'INR', is_demo: true, last_mode: 'host', phone: '+919840012345' }).eq('user_id', marinaHost), 'host profile');
check(await db.from('profiles').update({ is_demo: true, last_mode: 'host' }).in('user_id', [otherHost, londonHost]), 'hosts');
check(await db.from('profiles').update({ is_demo: true }).in('user_id', reviewers), 'reviewers');
console.log('✓ users');

// ------------------------------------------------------------------ spots
const daily = (opens, closes) => [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens, closes }));
const H24 = daily('00:00', '24:00');

/** spots: real landmark coordinates, invented names. */
const SPOTS = [
  {
    key: 'marina-cafe', owner: marinaHost, market: 'IN', name: 'Marina Café', type: 'cafe', lat: 13.0530, lng: 80.2795,
    landmark: 'Opposite the Gandhi statue, Marina beach', tz: 'Asia/Kolkata', capacity: 20, hours: daily('07:00', '24:00'),
    offer: '10% off coffee for Halt guests', address: '12 Kamarajar Salai, Marina, Chennai 600005', phone: '+919840012345',
    reviews: { n: 34, stars: [5, 5, 5, 5, 4, 5, 5, 4, 5, 5], tags: ['careful', 'friendly', 'great_food', 'easy_to_find'] },
  },
  {
    key: 'sea-view', owner: otherHost, market: 'IN', name: 'Sea View Hotel', type: 'hotel', lat: 13.0585, lng: 80.2790,
    landmark: 'Next to the Presidency College gate', tz: 'Asia/Kolkata', capacity: 30, hours: H24, is24h: true,
    address: '44 Kamarajar Salai, Triplicane, Chennai 600005', phone: '+919840023456',
    reviews: { n: 22, stars: [5, 4, 5, 4, 4, 5], tags: ['careful', 'friendly', 'easy_to_find'] },
  },
  {
    key: 'beach-corner', owner: otherHost, market: 'IN', name: 'Beach Corner Store', type: 'shop', lat: 13.0512, lng: 80.2813,
    landmark: 'Near the lighthouse road', tz: 'Asia/Kolkata', capacity: 8, hours: daily('09:00', '19:00'),
    address: '3 Lighthouse Rd, Marina, Chennai 600004', phone: '+919840034567',
    reviews: { n: 12, stars: [4, 5, 4, 4], tags: ['friendly', 'easy_to_find'] },
  },
  {
    key: 'airport-inn', owner: otherHost, market: 'IN', name: 'Airport Transit Inn', type: 'hotel', lat: 12.9905, lng: 80.1750,
    landmark: 'Opposite Tirusulam metro', tz: 'Asia/Kolkata', capacity: 25, hours: H24, is24h: true,
    address: '201 GST Rd, Tirusulam, Chennai 600043', phone: '+919840045678',
    reviews: { n: 18, stars: [4, 4, 5, 4, 3], tags: ['easy_to_find', 'careful'] },
  },
  {
    key: 'central-tiffin', owner: otherHost, market: 'IN', name: 'Central Station Tiffin', type: 'restaurant', lat: 13.0815, lng: 80.2740,
    landmark: 'Exit 2, Chennai Central', tz: 'Asia/Kolkata', capacity: 12, hours: daily('06:00', '23:00'),
    address: '9 Poonamallee High Rd, Park Town, Chennai 600003', phone: '+919840056789',
    reviews: { n: 16, stars: [4, 5, 4, 4, 5], tags: ['great_food', 'friendly'] },
  },
  {
    key: 'egmore-books', owner: otherHost, market: 'IN', name: 'Egmore Book & Bag', type: 'shop', lat: 13.0770, lng: 80.2600,
    landmark: 'Beside Egmore station car park', tz: 'Asia/Kolkata', capacity: 1, hours: daily('10:00', '21:00'),
    address: '17 Gandhi Irwin Rd, Egmore, Chennai 600008', phone: '+919840067890',
    reviews: { n: 9, stars: [4, 4, 5], tags: ['friendly'] },
  },
  {
    key: 'koyambedu-cafe', owner: otherHost, market: 'IN', name: 'Bus Stand Café', type: 'cafe', lat: 13.0700, lng: 80.1960,
    landmark: 'Platform 3 side, Koyambedu bus stand', tz: 'Asia/Kolkata', capacity: 15, hours: daily('06:00', '22:00'),
    address: '1 Jawaharlal Nehru Rd, Koyambedu, Chennai 600107', phone: '+919840078901',
    reviews: { n: 14, stars: [3, 4, 3, 2, 4, 3, 5, 3], tags: ['closed_early', 'kept_waiting', 'friendly'] },
  },
  {
    key: 'mylapore-coffee', owner: otherHost, market: 'IN', name: 'Mylapore Filter Coffee House', type: 'cafe', lat: 13.0345, lng: 80.2685,
    landmark: 'East Mada Street, near the temple tank', tz: 'Asia/Kolkata', capacity: 10, hours: daily('07:00', '21:00'),
    address: '22 East Mada St, Mylapore, Chennai 600004', phone: '+919840089012',
    reviews: { n: 20, stars: [5, 4, 5, 5, 4], tags: ['great_food', 'friendly', 'careful'] },
  },
  {
    key: 'tnagar-silk', owner: otherHost, market: 'IN', name: 'Pondy Bazaar Silk Lounge', type: 'shop', lat: 13.0410, lng: 80.2350,
    landmark: 'Pondy Bazaar, opposite the bus stop', tz: 'Asia/Kolkata', capacity: 10, hours: daily('10:00', '21:00'),
    address: '64 Sir Thyagaraya Rd, T Nagar, Chennai 600017', phone: '+919840090123',
    reviews: { n: 11, stars: [4, 4, 5, 3], tags: ['hard_to_find', 'friendly'] },
  },
  {
    key: 'night-owl', owner: otherHost, market: 'IN', name: 'Night Owl Kitchen', type: 'restaurant', lat: 13.0800, lng: 80.2680,
    landmark: 'Behind the Egmore museum', tz: 'Asia/Kolkata', capacity: 10, hours: daily('18:00', '02:00'),
    address: '5 Pantheon Rd, Egmore, Chennai 600008', phone: '+919840001234',
    reviews: { n: 10, stars: [4, 5, 4], tags: ['great_food', 'careful'] },
  },
  {
    key: 'airport-dosa', owner: otherHost, market: 'IN', name: 'Airport Road Dosa Point', type: 'restaurant', lat: 12.9980, lng: 80.1800,
    landmark: 'Meenambakkam, near the metro', tz: 'Asia/Kolkata', capacity: 10, hours: daily('07:00', '23:00'),
    address: '88 GST Rd, Meenambakkam, Chennai 600027', phone: '+919840002345',
    reviews: { n: 13, stars: [4, 4, 5, 4], tags: ['great_food', 'easy_to_find'] },
  },
  {
    key: 'santhome-gh', owner: otherHost, market: 'IN', name: 'Santhome Guest House', type: 'hotel', lat: 13.0330, lng: 80.2780,
    landmark: 'Two streets from Santhome church', tz: 'Asia/Kolkata', capacity: 12, hours: daily('08:00', '23:00'),
    address: '7 Santhome High Rd, Mylapore, Chennai 600004', phone: '+919840003456',
    reviews: { n: 8, stars: [5, 4, 4], tags: ['careful', 'friendly'] },
  },
  {
    key: 'platform-coffee', owner: londonHost, market: 'GB', name: 'Platform Coffee', type: 'cafe', lat: 51.5310, lng: -0.1230,
    landmark: "Pancras Road, by King's Cross", tz: 'Europe/London', capacity: 15, hours: daily('07:00', '22:00'),
    address: "18 Pancras Rd, London N1C 4AG", phone: '+442071234567',
    reviews: { n: 15, stars: [5, 4, 5, 4], tags: ['friendly', 'easy_to_find'] },
  },
  {
    key: 'granary-shop', owner: londonHost, market: 'GB', name: 'Granary Corner Shop', type: 'shop', lat: 51.5350, lng: -0.1250,
    landmark: 'Granary Square', tz: 'Europe/London', capacity: 8, hours: daily('08:00', '20:00'),
    address: '3 Granary Sq, London N1C 4AA', phone: '+442071234568',
    reviews: { n: 9, stars: [4, 4, 5], tags: ['friendly'] },
  },
  {
    key: 'victoria-rest', owner: londonHost, market: 'GB', name: 'Victoria Rest Hotel', type: 'hotel', lat: 51.4955, lng: -0.1445,
    landmark: 'Two minutes from Victoria coach station', tz: 'Europe/London', capacity: 20, hours: H24, is24h: true,
    address: '120 Buckingham Palace Rd, London SW1W 9SA', phone: '+442071234569',
    reviews: { n: 12, stars: [4, 5, 4], tags: ['careful', 'easy_to_find'] },
  },
];

const approx = (v, seed) => Math.round((v + ((seed % 7) - 3) * 0.0002) * 1000) / 1000;

const existing = check(await db.from('spots').select('id, name, owner_id'), 'spots');
const spotIds = {};
let i = 0;
for (const s of SPOTS) {
  i++;
  const row = {
    owner_id: s.owner, market_code: s.market, name: s.name, type: s.type,
    lat_approx: approx(s.lat, i), lng_approx: approx(s.lng, i + 3), landmark: s.landmark, timezone: s.tz,
    capacity: s.capacity, status: 'approved', offer_text: s.offer ?? null, is_24h: !!s.is24h,
    storefront_photo: null, held_outside_halt: 0,
    city: s.market === 'GB' ? 'London' : 'Chennai', // the demo stores are all in these two cities
  };
  const found = existing.find((e) => e.name === s.name && e.owner_id === s.owner);
  let id;
  if (found) {
    id = found.id;
    check(await db.from('spots').update(row).eq('id', id), `update ${s.name}`);
  } else {
    id = check(await db.from('spots').insert(row).select('id').single(), `insert ${s.name}`).id;
  }
  spotIds[s.key] = id;
  check(await db.from('spot_private').upsert({ spot_id: id, address: s.address, lat: s.lat, lng: s.lng, phone: s.phone }, { onConflict: 'spot_id' }), 'private');
  check(await db.from('spot_hours').delete().eq('spot_id', id), 'hours delete');
  check(await db.from('spot_hours').insert(s.hours.map((h) => ({ ...h, spot_id: id }))), 'hours');
}
console.log(`✓ ${SPOTS.length} spots`);

// ------------------------------------------------------------------ reviews (each from a past released booking)
const COMMENTS = {
  careful: {
    en: 'They put my bags in a locked room and checked the tags carefully.',
    de: 'Meine Taschen waren sicher verstaut, alles sehr sorgfältig.',
    hi: 'बैग बहुत ध्यान से रखे, टैग भी जाँचे।',
    ta: 'பைகளை கவனமாக பூட்டிய அறையில் வைத்தார்கள்.',
  },
  friendly: {
    en: 'Very friendly staff, quick hand-over.',
    de: 'Sehr freundliches Personal, schnelle Übergabe.',
    hi: 'स्टाफ बहुत मिलनसार था।',
    ta: 'ஊழியர்கள் மிகவும் அன்பாக இருந்தார்கள்.',
  },
  great_food: {
    en: 'Left my bags and had a great filter coffee while I was there.',
    de: 'Toller Kaffee, während ich die Taschen abgegeben habe.',
    hi: 'खाना और कॉफ़ी बहुत अच्छी थी।',
    ta: 'பில்டர் காபி அருமை!',
  },
  easy_to_find: {
    en: 'Easy to find, right on the main road.',
    de: 'Leicht zu finden, direkt an der Hauptstraße.',
    hi: 'ढूँढना आसान था।',
    ta: 'கண்டுபிடிப்பது எளிது.',
  },
  hard_to_find: {
    en: 'A bit hard to find, follow the landmark.',
    de: 'Etwas schwer zu finden.',
    hi: 'थोड़ा ढूँढना मुश्किल था।',
    ta: 'கண்டுபிடிப்பது கொஞ்சம் கடினம்.',
  },
  closed_early: {
    en: 'They closed earlier than the listed time and I had to wait outside.',
    de: 'Hat früher geschlossen als angegeben.',
    hi: 'बताए समय से पहले बंद कर दिया।',
    ta: 'குறிப்பிட்ட நேரத்திற்கு முன்பே மூடிவிட்டார்கள்.',
  },
  kept_waiting: {
    en: 'Had to wait 20 minutes for someone to open the storage.',
    de: 'Musste lange warten.',
    hi: 'काफ़ी देर इंतज़ार करना पड़ा।',
    ta: 'நீண்ட நேரம் காத்திருக்க வேண்டியிருந்தது.',
  },
  refused_bag: {
    en: 'They refused my second bag at drop-off.',
    de: 'Meine zweite Tasche wurde abgelehnt.',
    hi: 'दूसरा बैग लेने से मना कर दिया।',
    ta: 'இரண்டாவது பையை ஏற்க மறுத்தார்கள்.',
  },
};
const LANGS = ['en', 'en', 'de', 'hi', 'ta'];
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const randCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');

// Remove earlier seeded review bookings so the seed is repeatable.
const oldSeed = check(await db.from('bookings').select('id').eq('is_demo', true).in('traveller_id', reviewers), 'old seed');
if (oldSeed.length) check(await db.from('bookings').delete().in('id', oldSeed.map((b) => b.id)), 'delete old seed');

let total = 0;
for (const s of SPOTS) {
  const spotId = spotIds[s.key];
  const m = markets.find((x) => x.code === s.market);
  const bookings = [];
  const reviews = [];
  for (let k = 0; k < s.reviews.n; k++) {
    const days = 3 + k * 2;
    const drop = new Date(Date.now() - days * 86400000);
    drop.setUTCHours(6, 0, 0, 0);
    const hours = 2 + (k % 5);
    const released = new Date(drop.getTime() + hours * 3600000);
    const stars = s.reviews.stars[k % s.reviews.stars.length];
    const tagPool = s.reviews.tags;
    const tags = [tagPool[k % tagPool.length]];
    if (k % 3 === 0 && tagPool.length > 1) tags.push(tagPool[(k + 1) % tagPool.length]);
    const lang = s.market === 'GB' ? (k % 4 === 0 ? 'de' : 'en') : LANGS[k % LANGS.length];
    const id = crypto.randomUUID();
    const amount = Math.min(m.daily_cap, m.first_block_price + Math.max(0, hours - 2) * m.hourly_price);
    bookings.push({
      id, traveller_id: reviewers[k % reviewers.length], traveller_first_name: 'Guest', spot_id: spotId, market_code: s.market,
      booking_code: randCode(), bag_count: 1, drop_at: drop.toISOString(), collect_by: released.toISOString(),
      status: 'released', host_response: 'accepted', checked_in_at: drop.toISOString(), released_at: released.toISOString(),
      final_amount: amount, currency: m.currency, hold_amount: m.daily_cap, is_demo: true,
    });
    reviews.push({
      booking_id: id, spot_id: spotId, author_id: reviewers[k % reviewers.length], stars, tags,
      comment: k % 4 === 3 ? null : COMMENTS[tags[0]][lang], language: lang, stay_minutes: hours * 60,
      created_at: released.toISOString(),
    });
  }
  check(await db.from('bookings').insert(bookings), `bookings ${s.name}`);
  check(await db.from('reviews').insert(reviews), `reviews ${s.name}`);
  check(await db.rpc('refresh_spot_rating', { p_spot: spotId }), 'rating');
  total += reviews.length;
}
// Seed AI summaries (the summarise_reviews function replaces these when a new review arrives).
const SUMMARIES = {
  'marina-cafe': 'Careful with bags, friendly staff and great coffee.',
  'sea-view': 'Open all night; staff keep bags in a locked room.',
  'koyambedu-cafe': 'Often closes before the listed time; some waits.',
  'tnagar-silk': 'Friendly, but a little hard to find.',
  'beach-corner': 'Friendly and easy to find near the lighthouse.',
};
for (const [k, v] of Object.entries(SUMMARIES)) check(await db.from('spots').update({ ai_summary: v }).eq('id', spotIds[k]), 'summary');
console.log(`✓ ${total} reviews`);

// ------------------------------------------------------------------ tags
const codes = tagCodes(200).map((code) => ({ code }));
check(await db.from('tags').upsert(codes, { onConflict: 'code', ignoreDuplicates: true }), 'tags');
console.log('✓ 200 tags');

const featured = check(await db.from('spots').select('name, rating_avg, rating_count, is_featured').eq('is_featured', true), 'featured');
console.log('Featured:', featured.map((f) => `${f.name} (${f.rating_avg}, ${f.rating_count})`).join(', ') || 'none');
console.log('Done. Demo password is the DEMO_PASSWORD you set.');
