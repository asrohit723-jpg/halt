// Sets the "Confirm signup" email to Halt's 6-digit code template (no link) and the code length to 6,
// through the Supabase Management API. Changes only those settings. Takes a few minutes to apply.
//   npm run auth:template
// Uses SUPABASE_ACCESS_TOKEN if set, otherwise the token the Supabase CLI saved when you ran `supabase login`.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';

const REF = 'rysienrodbyrujanzbsc';

function cliToken() {
  if (process.env.SUPABASE_ACCESS_TOKEN) return process.env.SUPABASE_ACCESS_TOKEN.trim();
  const file = `${homedir()}/.supabase/access-token`;
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  try {
    let v = execSync('security find-generic-password -s "Supabase CLI" -w', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    if (v.startsWith('go-keyring-base64:')) v = Buffer.from(v.slice('go-keyring-base64:'.length), 'base64').toString('utf8');
    return v;
  } catch {
    return '';
  }
}

const token = cliToken();
if (!token) {
  console.error('No Supabase login found. Run: npx -y supabase@3.5.0 login   then run this again.');
  process.exit(1);
}

// `npm run auth:template -- --check` only reads what Supabase has saved.
if (process.argv.includes('--check')) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/config/auth`, { headers: { Authorization: `Bearer ${token}` } });
  const c = await r.json();
  console.log('status', r.status);
  console.log('confirm email on:', c.mailer_autoconfirm === false);
  console.log('subject:', c.mailer_subjects_confirmation);
  console.log('body has code:', String(c.mailer_templates_confirmation_content ?? '').includes('{{ .Token }}'));
  console.log('body has link:', String(c.mailer_templates_confirmation_content ?? '').includes('ConfirmationURL'));
  console.log('otp length:', c.mailer_otp_length, '· smtp host:', c.smtp_host, '· smtp sender:', c.smtp_sender_name);
  process.exit(0);
}

const subject = 'Your Halt code: {{ .Token }}';
const body = readFileSync(new URL('../supabase/templates/confirm-signup.html', import.meta.url), 'utf8').replace(/^<!--.*?-->\s*/s, '');

const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/config/auth`, {
  method: 'PATCH',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ mailer_subjects_confirmation: subject, mailer_templates_confirmation_content: body, mailer_otp_length: 6 }),
});
if (!res.ok) {
  console.error(`Supabase said ${res.status}: ${(await res.text()).slice(0, 300)}`);
  process.exit(1);
}
const cfg = await res.json();
const ok = String(cfg.mailer_templates_confirmation_content ?? '').includes('{{ .Token }}') && cfg.mailer_otp_length === 6;
console.log(ok ? '✓ Sign-up emails now show a 6-digit code. (Allow a few minutes before it takes effect.)' : `Saved, but Supabase reports otp length ${cfg.mailer_otp_length}. Tell Claude.`);
