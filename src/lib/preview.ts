// Preview mode: sample data so every screen can be seen before the backend keys exist.
// Only offered when Supabase is not configured. Nothing is sent anywhere; actions are simulated.
import { create } from 'zustand';

const now = Date.now();
const H = 3_600_000;
const iso = (t: number) => new Date(t).toISOString();
const TZ = 'Asia/Kolkata';

// On web the switch survives a page reload for the browser session.
function readSession(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.sessionStorage && window.sessionStorage.getItem('halt_preview') === '1';
  } catch {
    return false;
  }
}
function writeSession(on: boolean) {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (on) window.sessionStorage.setItem('halt_preview', '1');
      else window.sessionStorage.removeItem('halt_preview');
    }
  } catch {
    /* storage blocked */
  }
}

export const usePreview = create<{ on: boolean; set: (on: boolean) => void }>((set) => ({
  on: readSession(),
  set: (on) => {
    writeSession(on);
    set({ on });
  },
}));
export const isPreview = () => usePreview.getState().on;

export const PREVIEW_USER = { id: '00000000-0000-4000-8000-0000000000aa', email: 'anna@preview.halt' };

const spot = (id: string, name: string, type: string, lat: number, lng: number, extra: Record<string, any> = {}) => ({
  id,
  name,
  type,
  lat_approx: lat,
  lng_approx: lng,
  landmark: null,
  timezone: TZ,
  is_24h: false,
  offer_text: null,
  owner_id: 'host',
  market_code: 'IN',
  ...extra,
});

const S = {
  marina: spot('s-marina', 'Marina Café', 'cafe', 13.053, 80.2795, { landmark: 'Opposite the Gandhi statue, Marina beach', offer_text: '10% off coffee for Halt guests' }),
  seaview: spot('s-seaview', 'Sea View Hotel', 'hotel', 13.0585, 80.279, { is_24h: true, landmark: 'Next to the Presidency College gate' }),
  beach: spot('s-beach', 'Beach Corner Store', 'shop', 13.0512, 80.2813, { landmark: 'Near the lighthouse road' }),
  santhome: spot('s-santhome', 'Santhome Guest House', 'hotel', 13.033, 80.278),
  mylapore: spot('s-mylapore', 'Mylapore Filter Coffee House', 'cafe', 13.0345, 80.2685),
  airport: spot('s-airport', 'Airport Transit Inn', 'hotel', 12.9905, 80.175, { is_24h: true }),
  tiffin: spot('s-tiffin', 'Marina Tiffin Room', 'restaurant', 13.0498, 80.2771, { landmark: 'Behind the aquarium bus stop' }),
};

const collect = now + 6 * H;
const card = (s: any, o: Record<string, any>) => ({
  id: s.id,
  name: s.name,
  type: s.type,
  lat_approx: s.lat_approx,
  lng_approx: s.lng_approx,
  landmark: s.landmark,
  timezone: TZ,
  is_24h: s.is_24h,
  offer_text: s.offer_text,
  storefront_url: null,
  relaxed: false,
  hold: 39800,
  collect_by: collect,
  ...o,
});

const nd = [
  card(S.airport, { rating_avg: 4.2, rating_count: 18, is_featured: false, ai_summary: 'Easy to find; staff keep bags behind the desk.', price: 29800, free_slots: 21, closes_at: null, to_departure_min: 4, from_last_stop_min: 52, detour_min: 4, reasons: ['open_24_7', 'near_departure'] }),
  card(S.seaview, { rating_avg: 4.6, rating_count: 22, is_featured: false, ai_summary: 'Open all night; staff keep bags in a locked room.', price: 29800, free_slots: 28, closes_at: null, to_departure_min: 56, from_last_stop_min: 4, detour_min: 4, reasons: ['open_24_7', 'top_rated'] }),
];
const nls = [
  card(S.marina, { rating_avg: 4.8, rating_count: 34, is_featured: true, ai_summary: 'Careful with bags, friendly staff and great coffee.', price: 29800, free_slots: 17, closes_at: now + 11 * H, to_departure_min: 50, from_last_stop_min: 6, detour_min: 3, reasons: ['open_late', 'near_last_stop'] }),
  card(S.seaview, { rating_avg: 4.6, rating_count: 22, is_featured: false, ai_summary: 'Open all night; staff keep bags in a locked room.', price: 29800, free_slots: 28, closes_at: null, to_departure_min: 56, from_last_stop_min: 4, detour_min: 5, reasons: ['open_24_7', 'top_rated'] }),
  card(S.santhome, { rating_avg: 4.4, rating_count: 8, is_featured: false, ai_summary: null, price: 29800, free_slots: 9, closes_at: now + 10 * H, to_departure_min: 48, from_last_stop_min: 9, detour_min: 6, reasons: ['short_detour'] }),
];
const beachCard = card(S.beach, { rating_avg: 4.4, rating_count: 12, is_featured: false, ai_summary: 'Friendly and easy to find near the lighthouse.', price: 29800, free_slots: 6, closes_at: collect + 50 * 60_000, to_departure_min: 51, from_last_stop_min: 3, detour_min: 2, reasons: [], closes_too_early: true });

export const PREVIEW_PLAN = {
  status: 'ok',
  parsed: {
    departure: { name: 'Chennai Airport', lat: 12.9941, lng: 80.1709 },
    departure_at: iso(collect + 3 * H + 5 * 60_000),
    rolled_tomorrow: false,
    transport: 'domestic_flight',
    bags: 2,
    stops: [
      { name: 'Kapaleeshwarar Temple', lat: 13.0339, lng: 80.2696 },
      { name: 'Marina beach', lat: 13.0544, lng: 80.2826 },
    ],
    language: 'en',
    drop_at: iso(now),
  },
  market: { code: 'IN', currency: 'INR', tax_rate: 0.18, first_block_price: 4900, daily_cap: 19900, valuables_limit: 1000000, timezone: TZ },
  breakdown: { departure_at: iso(collect + 3 * H + 5 * 60_000), buffer_min: 120, travel_min: 50, margin_min: 15, collect_by: iso(collect), place: 'Chennai Airport' },
  mode: 'near_last_stop',
  explanation: 'Your last stop is far from the airport, so drop near Marina beach and go straight to your flight.',
  last_stop: { name: 'Marina beach' },
  relaxed: false,
  results: { near_departure: nd, near_last_stop: nls },
  all: [
    beachCard,
    ...nls,
    ...nd.slice(0, 1),
    card(S.mylapore, { rating_avg: 4.7, rating_count: 41, is_featured: false, ai_summary: 'Bags go in a back room; the filter coffee is worth the stop.', price: 29800, free_slots: 8, closes_at: now + 9 * H, to_departure_min: 44, from_last_stop_min: 12, detour_min: 7, reasons: [] }),
    card(S.tiffin, { rating_avg: 4.5, rating_count: 19, is_featured: false, ai_summary: 'Quick, friendly and right by the beach road.', price: 29800, free_slots: 12, closes_at: now + 8 * H, to_departure_min: 52, from_last_stop_min: 5, detour_min: 3, reasons: [] }),
  ],
  ai: { understand: 'preview', decide: 'preview', maps: 'openstreetmap' },
};

const daily = (opens: string, closes: string) => [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens, closes }));
const rated = (s: any, rating_avg: number, rating_count: number, spot_hours: any[], extra: Record<string, any> = {}) => ({
  ...s,
  rating_avg,
  rating_count,
  is_featured: false,
  ai_summary: null,
  closed_today_date: null,
  full_today_date: null,
  spot_hours,
  ...extra,
});

/** Spots shown on Home's map and "near you" list in preview mode. */
export const PREVIEW_NEARBY = [
  rated(S.marina, 4.8, 34, daily('07:00', '24:00'), { is_featured: true, ai_summary: 'Careful with bags, friendly staff and great coffee.' }),
  rated(S.seaview, 4.6, 22, daily('00:00', '24:00'), { ai_summary: 'Open all night; staff keep bags in a locked room.' }),
  rated(S.mylapore, 4.7, 41, daily('06:30', '21:30'), { ai_summary: 'Bags go in a back room; the filter coffee is worth the stop.' }),
  rated(S.tiffin, 4.5, 19, daily('07:00', '22:30'), { ai_summary: 'Quick, friendly and right by the beach road.' }),
  rated(S.beach, 4.4, 12, daily('08:00', '21:00'), { ai_summary: 'Friendly and easy to find near the lighthouse.' }),
  rated(S.santhome, 4.4, 8, daily('06:00', '23:00')),
  rated(S.airport, 4.2, 18, daily('00:00', '24:00'), { ai_summary: 'Easy to find; staff keep bags behind the desk.' }),
];

const bag = (bookingId: string, n: number, tag: string, desc: string, inAt: number, out?: number) => ({
  id: `${bookingId}-bag${n}`,
  position: n,
  tag_code: tag,
  description: desc,
  checked_in_at: iso(inAt),
  released_at: out ? iso(out) : null,
  amount: out ? 14900 : null,
  ai_check: null,
});

const booking = (id: string, s: any, o: Record<string, any>) => ({
  id,
  traveller_id: PREVIEW_USER.id,
  traveller_first_name: 'Anna',
  spot_id: s.id,
  market_code: 'IN',
  booking_code: 'K7M2QX',
  bag_count: 2,
  drop_at: iso(now - 30 * 60_000),
  drop_window_until: null,
  collect_by: iso(collect),
  departure_at: iso(collect + 3 * H),
  transport_type: 'domestic_flight',
  closes_at_snapshot: s.is_24h ? null : iso(now + 11 * H),
  handover_until: null,
  status: 'confirmed',
  host_response: 'accepted',
  checked_in_at: null,
  checkin_completed_at: null,
  released_at: null,
  hold_amount: 39800,
  final_amount: null,
  currency: 'INR',
  credits_used: 0,
  collector_name: null,
  late_eta: null,
  host_wait_until: null,
  host_wait_reply: null,
  pending_bag_count: null,
  flagged: false,
  flag_reason: null,
  manual_release: false,
  created_at: iso(now - 2 * H),
  spots: s,
  bags: [],
  ...o,
});

export const PREVIEW_BOOKINGS: any[] = [
  booking('b-stored', S.marina, {
    status: 'checked_in',
    created_at: iso(now - 7 * H),
    drop_at: iso(now - 6 * H),
    checked_in_at: iso(now - 6 * H),
    checkin_completed_at: iso(now - 6 * H),
    bags: [bag('b-stored', 1, 'HT-QBRNA5', 'Blue hard-shell suitcase', now - 6 * H), bag('b-stored', 2, 'HT-Q66SJQ', 'Black backpack', now - 6 * H)],
  }),
  booking('b-upcoming', S.seaview, { booking_code: 'P4XN7R', status: 'reserved', host_response: 'none', drop_at: iso(now + 26 * H), collect_by: iso(now + 32 * H), created_at: iso(now - H) }),
  booking('b-past', S.mylapore, {
    booking_code: 'M9TQ2A',
    status: 'released',
    drop_at: iso(now - 4 * 86_400_000),
    collect_by: iso(now - 4 * 86_400_000 + 6 * H),
    checked_in_at: iso(now - 4 * 86_400_000),
    released_at: iso(now - 4 * 86_400_000 + 6 * H),
    final_amount: 29800,
    credits_used: 20000,
    created_at: iso(now - 5 * 86_400_000),
    bags: [bag('b-past', 1, 'HT-9PDPKV', 'Red cabin trolley', now - 4 * 86_400_000, now - 4 * 86_400_000 + 6 * H)],
  }),
];

export const PREVIEW_EVENTS = (bookingId: string) => {
  const b = [...PREVIEW_BOOKINGS, ...PREVIEW_HOST_BOOKINGS, ...PREVIEW_HOST_BOOKINGS_2].find((x) => x.id === bookingId);
  if (!b) return [];
  let n = 0;
  const ev = (type: string, t: number, detail: any = {}) => ({ id: `${bookingId}-${type}-${n++}`, type, detail, created_at: iso(t), bag_id: null });
  const base = Date.parse(b.created_at);
  const out = [ev('booked', base), ev('paid', base + 60_000)];
  if (b.host_response === 'accepted') out.push(ev('accepted', base + 10 * 60_000));
  for (const g of b.bags) out.push(ev('bag_linked', Date.parse(g.checked_in_at), { position: g.position, tag: g.tag_code, description: g.description }));
  if (b.checkin_completed_at) out.push(ev('checkin_complete', Date.parse(b.checkin_completed_at) + 60_000));
  if (b.released_at) out.push(ev('released', Date.parse(b.released_at)), ev('payment_captured', Date.parse(b.released_at) + 1000, { amount: 9800, credits: 20000 }));
  return out;
};

export const PREVIEW_REVIEWS = [
  { id: 'r1', stars: 5, tags: ['careful', 'friendly'], comment: 'They put my bags in a locked room and checked the tags carefully.', created_at: iso(now - 3 * 86_400_000) },
  { id: 'r2', stars: 5, tags: ['great_food'], comment: 'Left my bags and had a great filter coffee while I was there.', created_at: iso(now - 6 * 86_400_000) },
  { id: 'r3', stars: 4, tags: ['easy_to_find'], comment: 'Leicht zu finden, direkt an der Hauptstraße.', created_at: iso(now - 9 * 86_400_000) },
];

export const PREVIEW_HOST_SPOT = {
  ...S.marina,
  capacity: 20,
  status: 'approved',
  closed_today_date: null,
  full_today_date: null,
  held_outside_halt: 2,
  held_outside_date: null,
  storefront_photo: null,
  rating_avg: 4.8,
  rating_count: 34,
  is_featured: true,
  spot_hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: '07:00:00', closes: '24:00:00' })),
  spot_private: { address: '12 Kamarajar Salai, Marina, Chennai 600005', phone: '+919840012345', storage_photo: null },
};

const guest = (id: string, name: string, o: Record<string, any>, s: any = S.marina) => booking(id, s, { traveller_first_name: name, traveller_id: `t-${id}`, ...o });

// A host with several stores: the second is live, the third is still waiting for approval.
export const PREVIEW_HOST_SPOT_2 = {
  ...PREVIEW_HOST_SPOT,
  ...S.seaview,
  capacity: 40,
  held_outside_halt: 0,
  rating_avg: 4.6,
  rating_count: 12,
  is_featured: false,
  is_24h: true,
  offer_text: null,
  spot_hours: [],
  spot_private: { address: '3 Kamarajar Salai, Chennai 600005', phone: '+919840099999', storage_photo: null },
};
export const PREVIEW_HOST_SPOT_3 = {
  ...PREVIEW_HOST_SPOT,
  ...S.beach,
  status: 'pending',
  capacity: 8,
  held_outside_halt: 0,
  rating_avg: null,
  rating_count: 0,
  is_featured: false,
  spot_private: { address: '21 Lighthouse Road, Chennai 600004', phone: '+919840077777', storage_photo: null },
};
export const PREVIEW_HOST_SPOTS = [PREVIEW_HOST_SPOT, PREVIEW_HOST_SPOT_2, PREVIEW_HOST_SPOT_3];

export const PREVIEW_HOST_BOOKINGS: any[] = [
  guest('h-req', 'Lukas', { status: 'reserved', host_response: 'none', bag_count: 1, drop_at: iso(now + 45 * 60_000), collect_by: iso(now + 6 * H), booking_code: 'R2D7KW' }),
  guest('h-late', 'Priya', { status: 'confirmed', late_eta: iso(now + 40 * 60_000), drop_at: iso(now - 10 * 60_000), booking_code: 'L8QZ3N' }),
  guest('h-arr', 'Chen', { status: 'confirmed', bag_count: 3, drop_at: iso(now + 2 * H), collect_by: iso(now + 9 * H), booking_code: 'A5VE9P' }),
  { ...PREVIEW_BOOKINGS[0], spots: S.marina },
  guest('h-in2', 'Omar', {
    status: 'partially_released',
    checked_in_at: iso(now - 3 * H),
    collect_by: iso(now + 1.5 * H),
    collector_name: 'Sara',
    bags: [bag('h-in2', 1, 'HT-GUEGY8', 'Grey duffel bag', now - 3 * H, now - H), bag('h-in2', 2, 'HT-GDVWJV', 'Green suitcase', now - 3 * H)],
  }),
];

/** Sample guests for the second store (the third is pending and has none). */
export const PREVIEW_HOST_BOOKINGS_2: any[] = [
  guest('h2-req', 'Mei', { status: 'reserved', host_response: 'none', bag_count: 2, drop_at: iso(now + 30 * 60_000), collect_by: iso(now + 5 * H), booking_code: 'M3KP8D' }, S.seaview),
  guest('h2-in', 'Tomas', { status: 'checked_in', bag_count: 1, checked_in_at: iso(now - 2 * H), collect_by: iso(now + 3 * H), booking_code: 'T7XB2C' }, S.seaview),
];

export const PREVIEW_LEDGER = [
  { id: 'l1', amount: 14900, currency: 'INR', status: 'on_hold', available_at: iso(now + 20 * H), created_at: iso(now - 4 * H), booking_id: 'x1' },
  { id: 'l2', amount: 7450, currency: 'INR', status: 'available', available_at: iso(now - 20 * H), created_at: iso(now - 2 * 86_400_000), booking_id: 'x2' },
  { id: 'l3', amount: 19900, currency: 'INR', status: 'available', available_at: iso(now - 3 * 86_400_000), created_at: iso(now - 4 * 86_400_000), booking_id: 'x3' },
  { id: 'l4', amount: 9950, currency: 'INR', status: 'paid', available_at: iso(now - 9 * 86_400_000), created_at: iso(now - 10 * 86_400_000), booking_id: 'x4' },
];

/** About 10 weeks of host earnings (ledger rows plus their bookings) so the Earnings chart has something to show. */
const E_NAMES = ['Lukas', 'Priya', 'Chen', 'Omar', 'Mei', 'Tomas', 'Sara', 'Ravi', 'Nina', 'Diego', 'Aiko', 'Hannah'];
export const PREVIEW_EARNINGS = (() => {
  const rows: any[] = [];
  const bookings: Record<string, any> = {};
  let n = 0;
  for (let day = 0; day < 70; day++) {
    const count = (day * 7 + 3) % 5 === 0 ? 0 : 1 + ((day * 5 + 2) % 3 === 0 ? 1 : 0);
    for (let k = 0; k < count; k++) {
      n++;
      const bags = 1 + ((n * 3) % 4 === 0 ? 2 : n % 2);
      const hours = 3 + ((n * 5) % 9);
      const gross = Math.round((4900 + bags * 4000 + hours * 900) / 100) * 100;
      const share = Math.round((gross * 0.85) / 100) * 100;
      const spot = n % 4 === 0 ? 's-seaview' : 's-marina';
      const out = now - day * 86_400_000 - (2 + k * 3) * H;
      const id = `e${n}`;
      const bid = `eb${n}`;
      bookings[bid] = {
        id: bid,
        spot_id: spot,
        traveller_first_name: E_NAMES[n % E_NAMES.length],
        bag_count: bags,
        drop_at: iso(out - hours * H),
        checked_in_at: iso(out - hours * H + 6 * 60_000),
        released_at: iso(out),
        final_amount: gross,
        currency: 'INR',
        booking_code: `P${String(n).padStart(2, '0')}K7M`.slice(0, 6),
      };
      rows.push({
        id,
        amount: share,
        currency: 'INR',
        status: day < 1 ? 'on_hold' : day < 3 ? 'available' : 'paid',
        available_at: iso(out + 24 * H),
        created_at: iso(out),
        booking_id: bid,
      });
    }
  }
  return { ledger: rows, bookings };
})();

export const PREVIEW_MARKETS = [
  { code: 'IN', currency: 'INR', first_block_price: 4900, first_block_hours: 2, hourly_price: 2500, daily_cap: 19900, host_min_per_bag: 2500, tax_rate: 0.18, stripe_min_charge: 50, credit_packs: [10000, 50000, 100000], coin_value: 100 },
  { code: 'GB', currency: 'GBP', first_block_price: 300, first_block_hours: 2, hourly_price: 150, daily_cap: 900, host_min_per_bag: 150, tax_rate: 0.2, stripe_min_charge: 30, credit_packs: [100, 500, 1000], coin_value: 1 },
];

export const PREVIEW_PROFILE = {
  user_id: PREVIEW_USER.id,
  name: 'Anna',
  phone: null,
  language: null,
  display_currency: 'EUR',
  last_mode: 'traveller',
  is_demo: true,
  blocked_reason: null,
};

const linkedCount: Record<string, number> = {};
const released: Record<string, boolean> = {};

/** Simulated Edge Function responses. */
export async function previewFn(name: string, body: any): Promise<any> {
  await new Promise((r) => setTimeout(r, name === 'plan' ? 1400 : 350));
  switch (name) {
    case 'plan':
      // Keep the bag count the traveller chose (Book here on a spot, or the form).
      return body?.fields?.bags ? { ...PREVIEW_PLAN, parsed: { ...PREVIEW_PLAN.parsed, bags: body.fields.bags } } : PREVIEW_PLAN;
    case 'booking_qr':
      return { qr: `halt:b:${body.booking_id}.preview`, booking_code: PREVIEW_BOOKINGS.find((b) => b.id === body.booking_id)?.booking_code ?? 'K7M2QX' };
    case 'issue_pickup_code':
      return { code: '482913' };
    case 'my_spot':
      return { spot: PREVIEW_HOST_SPOTS.find((x) => x.id === body?.spot_id) ?? PREVIEW_HOST_SPOT, urls: {} };
    case 'checkin_scan': {
      const byCode = PREVIEW_HOST_BOOKINGS.find((x) => x.booking_code === String(body.code ?? '').toUpperCase());
      if (byCode && body.purpose === 'checkin' && ['checked_in', 'partially_released'].includes(byCode.status)) {
        return Promise.reject(Object.assign(new Error('Already checked in'), { code: 'already_checked_in' }));
      }
      const b = byCode ?? PREVIEW_HOST_BOOKINGS[body.purpose === 'release' ? 3 : 2];
      return {
        booking: { id: b.id, booking_code: b.booking_code, first_name: b.traveller_first_name, collector_name: b.collector_name, bag_count: b.bag_count, pending_bag_count: null, status: b.status, collect_by: b.collect_by, drop_at: b.drop_at, release_verified: false, timezone: TZ, spot_id: b.spot_id, spot_name: b.spots?.name },
        bags: b.bags.map((g: any) => ({ ...g, checkin_url: null, pickup_url: null })),
      };
    }
    case 'check_bag': {
      const n = (linkedCount[body.booking_id] = (linkedCount[body.booking_id] ?? 0) + 1);
      const tags = ['HT-RZK3WA', 'HT-36DF7Q', 'HT-EFHZ4F'];
      return { bag: { id: `p-bag-${n}`, position: n, tag_code: body.tag_code ?? tags[(n - 1) % 3], description: null }, linked: n, total: 3 };
    }
    case 'pickup_start':
      return body.pickup_code === '000000' ? Promise.reject(Object.assign(new Error('Wrong code.'), { code: 'wrong_code', details: { left: 2 } })) : { verified: true };
    case 'manual_release':
      return { verified: true };
    case 'release_bag': {
      const b = PREVIEW_HOST_BOOKINGS.find((x) => x.id === body.booking_id) ?? PREVIEW_HOST_BOOKINGS[3];
      const g = b.bags.find((x: any) => x.id === body.bag_id);
      released[body.bag_id] = true;
      const remaining = b.bags.filter((x: any) => !x.released_at && !released[x.id]).length;
      return {
        bag: { id: body.bag_id, position: g?.position ?? 1, amount: 14900, checkin_url: null, pickup_url: null },
        remaining,
        receipt: remaining ? null : { total: 29800, host_earned: 20203, currency: 'INR', payment_failed: false },
      };
    }
    case 'start_checkout':
      return { booking_id: 'b-upcoming', url: '', hold: 39800, currency: 'INR' };
    case 'connect_status': {
      // A host whose Stripe payouts are set up: balance, payouts to the bank, dashboard.
      const day = 86_400;
      const t0 = Math.floor(Date.now() / 1000);
      return {
        connected: true, details_submitted: true, payouts_enabled: true, needs: [], waiting: 20203, currency: 'inr', payout_schedule: 'daily', dashboard_url: null,
        balance: { available: [{ amount: 64480, currency: 'inr' }], pending: [{ amount: 20203, currency: 'inr' }] },
        payouts: [
          { id: 'po_1', amount: 71520, currency: 'inr', status: 'paid', arrival_date: t0 - day },
          { id: 'po_2', amount: 48160, currency: 'inr', status: 'paid', arrival_date: t0 - 2 * day },
          { id: 'po_3', amount: 95360, currency: 'inr', status: 'paid', arrival_date: t0 - 3 * day },
        ],
      };
    }
    case 'connect_onboard':
    case 'team_portal':
      return Promise.reject(Object.assign(new Error('Sample data: sign in to set this up with Stripe.'), { code: 'preview' }));
    case 'refund_booking':
      return { refunded: body.amount ?? 0, currency: 'INR', host_share: 0, left: 0 };
    default:
      return { ok: true, preview: true };
  }
}
