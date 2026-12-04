// app_update: Halt's own over-the-air update server (Expo Updates protocol v1), so installed builds
// get new JavaScript without an Expo account. `npm run update:android` (scripts/publish-update.mjs)
// uploads the bundle and assets to the public `app-updates` bucket and writes
// updates/<platform>/<runtimeVersion>/latest.json, the full manifest. This function returns that
// manifest as a multipart response, or 204 when nothing has been published for that runtime.
// No JWT: the app calls it before anyone signs in (see supabase/config.toml).
import { serviceClient } from '../_shared/db.ts';

const db = serviceClient();
const RUNTIME = /^[0-9A-Za-z._-]{1,64}$/;

const common = {
  'expo-protocol-version': '1',
  'expo-sfv-version': '0',
  'cache-control': 'private, max-age=0',
};

Deno.serve(async (req) => {
  if (req.method !== 'GET') return new Response('method not allowed', { status: 405 });
  const url = new URL(req.url);
  const platform = req.headers.get('expo-platform') ?? url.searchParams.get('platform') ?? '';
  const runtime = req.headers.get('expo-runtime-version') ?? url.searchParams.get('runtime-version') ?? '';
  if (platform !== 'android' && platform !== 'ios') return new Response('unsupported platform', { status: 400 });
  if (!RUNTIME.test(runtime)) return new Response('bad runtime version', { status: 400 });
  if ((req.headers.get('expo-protocol-version') ?? '1') !== '1') return new Response('protocol 1 only', { status: 406 });

  // Read through the API (not the CDN) so a new publish is visible at once.
  const { data, error } = await db.storage.from('app-updates').download(`updates/${platform}/${runtime}/latest.json`);
  if (error || !data) return new Response(null, { status: 204, headers: common }); // nothing published yet

  const manifest = await data.text();
  const boundary = `halt-${crypto.randomUUID()}`;
  const body =
    `--${boundary}\r\n` +
    `content-disposition: form-data; name="manifest"\r\n` +
    `content-type: application/json; charset=utf-8\r\n\r\n` +
    `${manifest}\r\n` +
    `--${boundary}--\r\n`;
  return new Response(body, { status: 200, headers: { ...common, 'content-type': `multipart/mixed; boundary=${boundary}` } });
});
