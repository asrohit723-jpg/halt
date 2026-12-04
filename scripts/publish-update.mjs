// Publishes an over-the-air update to Halt's own update server (no Expo account).
//   npm run update:android -- "What changed"      (or update:ios)
// 1. `expo export` builds the JavaScript bundle and assets with the local .env (EXPO_PUBLIC_* values).
// 2. Uploads them to the public Supabase Storage bucket `app-updates` (assets are content-addressed
//    and shared between updates; nothing is ever overwritten).
// 3. Writes updates/<platform>/<runtimeVersion>/latest.json: the Expo Updates manifest that the
//    `app_update` Edge Function serves. Installed apps pick it up on the next launch, when they come
//    back to the foreground, or from Profile → App version → Check for updates.
// Native changes (new native packages, app.json permissions, icons) need a new APK/build instead:
// raise "version" in app.json so old installs never get JavaScript they can't run.
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const platform = process.argv[2];
const message = (process.argv[3] ?? '').trim();
if (platform !== 'android' && platform !== 'ios') {
  console.error('Usage: npm run update:android -- "What changed"');
  process.exit(1);
}
if (!message) {
  console.error('Say what changed:  npm run update:android -- "Fix the pickup screen"');
  process.exit(1);
}
const SUPABASE_URL = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
if (!SUPABASE_URL || !SERVICE) {
  console.error('EXPO_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be in .env.');
  process.exit(1);
}

const BUCKET = 'app-updates';
const OUT = join('.expo-updates', platform);
const sb = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });
const publicUrl = (path) => `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`;
const sha256url = (buf) => createHash('sha256').update(buf).digest('base64url');
const md5 = (buf) => createHash('md5').update(buf).digest('hex');
const TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', json: 'application/json', mp3: 'audio/mpeg',
  mp4: 'video/mp4', wav: 'audio/wav', html: 'text/html', js: 'application/javascript',
};

// App config, as the installed app sees it (public part only).
const config = JSON.parse(execFileSync('npx', ['expo', 'config', '--type', 'public', '--json'], { encoding: 'utf8' }));
const rv = typeof config.runtimeVersion === 'string' ? config.runtimeVersion : config.runtimeVersion?.policy === 'appVersion' ? config.version : null;
if (!rv) {
  console.error(`Unsupported runtimeVersion ${JSON.stringify(config.runtimeVersion)}; use a string or { "policy": "appVersion" }.`);
  process.exit(1);
}

console.log(`› Exporting the ${platform} bundle (runtime ${rv})…`);
if (existsSync(OUT)) rmSync(OUT, { recursive: true });
execFileSync('npx', ['expo', 'export', '--platform', platform, '--output-dir', OUT], { stdio: ['ignore', 'ignore', 'inherit'] });
const meta = JSON.parse(readFileSync(join(OUT, 'metadata.json'), 'utf8')).fileMetadata[platform];

async function put(path, buf, contentType, overwrite = false) {
  const { error } = await sb.storage.from(BUCKET).upload(path, buf, { contentType, upsert: overwrite, cacheControl: overwrite ? '0' : '31536000' });
  if (error && !/exists|duplicate/i.test(error.message)) throw new Error(`upload ${path}: ${error.message}`);
  return !error;
}

const id = randomUUID();
const createdAt = new Date().toISOString();
const bundle = readFileSync(join(OUT, meta.bundle));
const bundlePath = `updates/${platform}/${rv}/${id}/${basename(meta.bundle)}`;
await put(bundlePath, bundle, 'application/javascript');

let uploaded = 0;
const assets = [];
for (const a of meta.assets) {
  const buf = readFileSync(join(OUT, a.path));
  const key = md5(buf);
  const ext = a.ext ? `.${a.ext}` : '';
  const contentType = TYPES[a.ext] ?? 'application/octet-stream';
  const path = `updates/assets/${key}${ext}`;
  if (await put(path, buf, contentType)) uploaded++;
  assets.push({ hash: sha256url(buf), key, contentType, fileExtension: ext || undefined, url: publicUrl(path) });
}

const manifest = {
  id,
  createdAt,
  runtimeVersion: rv,
  launchAsset: { hash: sha256url(bundle), key: md5(bundle), contentType: 'application/javascript', url: publicUrl(bundlePath) },
  assets,
  metadata: { message: message.slice(0, 200) },
  extra: { expoClient: config },
};
const json = Buffer.from(JSON.stringify(manifest));
await put(`updates/${platform}/${rv}/${id}/manifest.json`, json, 'application/json');
await put(`updates/${platform}/${rv}/latest.json`, json, 'application/json', true);

console.log(`✓ Published update ${id} for ${platform} ${rv}: "${message}"`);
console.log(`  bundle ${(bundle.length / 1048576).toFixed(1)} MB, ${assets.length} assets (${uploaded} new)`);
console.log('  Installed apps get it on next launch or from Profile → App version → Check for updates.');
