// Live smoke test against the configured Supabase project:
// signs in as the demo traveller and host, runs the planner and loads the host's spot.
// Usage: node scripts/smoke.mjs   (reads .env)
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
const password = process.env.DEMO_PASSWORD;

async function as(email) {
  const c = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`${email}: ${error.message}`);
  return c;
}

const anna = await as('anna@demo.halt.app');
console.log('✓ Anna signed in');
const t0 = Date.now();
const { data: plan, error } = await anna.functions.invoke('plan', {
  body: { sentence: '2 Taschen, Inlandsflug ab Flughafen Chennai um 21 Uhr, erst Kapaleeshwarar-Tempel, dann Marina Beach', language: 'de' },
});
if (error) {
  const body = await error.context?.text?.().catch(() => '');
  console.log('✗ plan failed:', error.message, body);
} else {
  const top = plan.results?.[plan.mode] ?? [];
  console.log(`✓ plan in ${Date.now() - t0} ms · status ${plan.status} · mode ${plan.mode} · AI: ${JSON.stringify(plan.ai)}`);
  console.log(`  departure ${plan.parsed?.departure?.name} · bags ${plan.parsed?.bags} · stops ${plan.parsed?.stops?.map((s) => s.name).join(' → ')}`);
  console.log(`  collect by ${plan.breakdown?.collect_by} · top: ${top.map((c) => c.name).join(', ')}`);
}

const host = await as('marina@demo.halt.app');
const { data: spot, error: e2 } = await host.functions.invoke('my_spot', { body: {} });
console.log(e2 ? `✗ my_spot failed: ${e2.message}` : `✓ host spot: ${spot.spot?.name} (${spot.spot?.status})`);

const { count } = await anna.from('spots').select('id', { count: 'exact', head: true });
console.log(`✓ Anna can see ${count} approved spots`);
