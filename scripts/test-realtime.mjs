// Integration test against a real Supabase project: Realtime respects RLS.
// A second traveller subscribed to `bookings` must receive no events for Anna's booking.
// Usage: node scripts/test-realtime.mjs  (needs the same env as `npm run eval`, plus a booking Anna can update:
// it calls `running_late` on Anna's latest active booking to generate an UPDATE event).
import { createClient } from '@supabase/supabase-js';
import { existsSync, readFileSync } from 'node:fs';

for (const f of ['.env', '.env.local']) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const password = process.env.DEMO_PASSWORD || process.env.EXPO_PUBLIC_DEMO_PASSWORD;
const anna = createClient(url, key, { auth: { persistSession: false } });
const other = createClient(url, key, { auth: { persistSession: false } });
await anna.auth.signInWithPassword({ email: 'anna@demo.halt.app', password });
const { error } = await other.auth.signInWithPassword({ email: 'reviewer1@demo.halt.app', password });
if (error) throw error;

const { data: b } = await anna.from('bookings').select('id, status').in('status', ['reserved', 'confirmed', 'checked_in']).order('created_at', { ascending: false }).limit(1).maybeSingle();
if (!b) {
  console.error('Anna needs an active booking (reserved/confirmed/checked_in) for this test.');
  process.exit(1);
}
const seen = { anna: 0, other: 0 };
await anna.realtime.setAuth((await anna.auth.getSession()).data.session.access_token);
await other.realtime.setAuth((await other.auth.getSession()).data.session.access_token);
const sub = (c, who) =>
  new Promise((res) =>
    c.channel(`t-${who}`).on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, (p) => {
      if (p.new?.id === b.id) seen[who]++;
    }).subscribe((s) => s === 'SUBSCRIBED' && res()),
  );
await Promise.all([sub(anna, 'anna'), sub(other, 'other')]);
await anna.functions.invoke('running_late', { body: { booking_id: b.id, eta: new Date(Date.now() + 30 * 60000).toISOString(), request_id: crypto.randomUUID() } });
await new Promise((r) => setTimeout(r, 5000));
console.log('events received:', seen);
if (seen.other > 0) {
  console.error('FAIL: another traveller received events for Anna’s booking');
  process.exit(1);
}
console.log(seen.anna > 0 ? 'PASS: only the owner received the event' : 'INCONCLUSIVE: Anna received no event (is Realtime enabled for bookings?)');
