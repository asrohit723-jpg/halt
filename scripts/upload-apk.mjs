// Uploads an APK to the public `app-updates` bucket and prints its download link and a QR code page.
// Used by scripts/android-apk.sh. Two copies: apk/halt-<version>.apk (kept) and apk/halt-latest.apk.
import { readFileSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const [file, version] = process.argv.slice(2);
const URL = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');
const sb = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', { auth: { persistSession: false } });
const buf = readFileSync(file);
const type = 'application/vnd.android.package-archive';
for (const [path, cache] of [[`apk/halt-${version}.apk`, '300'], ['apk/halt-latest.apk', '0']]) {
  const { error } = await sb.storage.from('app-updates').upload(path, buf, { contentType: type, upsert: true, cacheControl: cache });
  if (error) {
    console.error(`upload ${path}: ${error.message}`);
    process.exit(1);
  }
}
const link = `${URL}/storage/v1/object/public/app-updates/apk/halt-latest.apk`;
const qr = await import('qrcode');
await qr.default.toFile('dist/halt-apk-qr.png', link, { width: 640, margin: 3 });
writeFileSync('dist/halt-apk-link.txt', `${link}\n`);
console.log(`✓ Download link: ${link}`);
console.log('  QR code: dist/halt-apk-qr.png (scan with the Android camera)');
