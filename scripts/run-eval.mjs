// npm run eval — runs evals/plan_cases.json against the deployed `plan` Edge Function and prints the pass rate.
// Needs EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY (or _PUBLISHABLE_KEY) and DEMO_PASSWORD in .env.
// A case passes when departure, local time, transport, bags and every expected stop match.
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
if (!url || !key || !password) {
  console.error('Set EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY and DEMO_PASSWORD.');
  process.exit(1);
}
const sb = createClient(url, key, { auth: { persistSession: false } });
const { error: authErr } = await sb.auth.signInWithPassword({ email: 'anna@demo.halt.app', password });
if (authErr) {
  console.error('Sign-in failed:', authErr.message);
  process.exit(1);
}

const cases = JSON.parse(readFileSync(new URL('../evals/plan_cases.json', import.meta.url), 'utf8'));
const norm = (s) => (s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, '');
const localHHMM = (iso, tz) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));

let pass = 0;
const rows = [];
for (const c of cases) {
  const t0 = Date.now();
  const { data, error } = await sb.functions.invoke('plan', { body: { sentence: c.sentence, language: 'en' } });
  const ms = Date.now() - t0;
  if (error || data?.status !== 'ok') {
    rows.push([c.id, 'FAIL', error?.message ?? data?.status ?? 'no result', ms]);
    continue;
  }
  const p = data.parsed;
  const tz = data.market.timezone;
  const checks = {
    departure: norm(p.departure.name).includes(norm(c.expected.departure).split(' ')[0]),
    time: localHHMM(p.departure_at, tz) === c.expected.time,
    transport: p.transport === c.expected.transport,
    bags: p.bags === c.expected.bags,
    // An expected stop may list alternative names: "Mylapore|Kapaleeshwar" (the Mylapore temple's own name).
    stops: c.expected.stops.every((s) => s.split('|').some((alt) => p.stops.some((x) => norm(x.name).includes(norm(alt).slice(0, 5))))),
  };
  const ok = Object.values(checks).every(Boolean);
  if (ok) pass++;
  rows.push([c.id, ok ? 'pass' : 'FAIL', `${ok ? '' : Object.entries(checks).filter(([, v]) => !v).map(([k]) => k).join(',') + ' · '}${data.ai.understand} / ${data.ai.decide}`, ms]);
  // Stay under the plan rate limit (10/min). On Groq's free tier (8,000 tokens/min) use EVAL_GAP_MS=20000.
  await new Promise((r) => setTimeout(r, Number(process.env.EVAL_GAP_MS) || 6500));
}
console.table(rows.map(([id, result, note, ms]) => ({ id, result, note, ms })));
console.log(`\nPass rate: ${pass}/${cases.length} (${Math.round((pass / cases.length) * 100)}%)`);
process.exit(pass >= 8 ? 0 : 1);
