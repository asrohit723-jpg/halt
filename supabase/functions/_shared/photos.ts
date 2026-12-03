// Photos live in a private bucket. Uploads go through Edge Functions (size and type checked);
// viewing is by signed URL valid for 10 minutes.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';

import { HttpError } from './http.ts';

export const BUCKET = 'photos';
const MAX_BYTES = 2 * 1024 * 1024;

function sniff(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45) return 'image/webp';
  return null;
}

export function decodePhoto(b64: string): { bytes: Uint8Array; mime: string; b64: string } {
  const clean = b64.replace(/^data:[^;]+;base64,/, '');
  let bin: string;
  try {
    bin = atob(clean);
  } catch {
    throw new HttpError(400, 'bad_photo', 'The photo could not be read.');
  }
  if (bin.length > MAX_BYTES) throw new HttpError(413, 'photo_too_large', 'Photos must be 2 MB or smaller.');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const mime = sniff(bytes);
  if (!mime) throw new HttpError(415, 'bad_photo_type', 'Photos must be JPEG, PNG or WebP.');
  return { bytes, mime, b64: clean };
}

export async function uploadPhoto(db: SupabaseClient, path: string, photo: { bytes: Uint8Array; mime: string }) {
  const { error } = await db.storage.from(BUCKET).upload(path, photo.bytes, { contentType: photo.mime, upsert: true });
  if (error) throw new HttpError(500, 'upload_failed', error.message);
  return path;
}

export async function downloadPhotoB64(db: SupabaseClient, path: string): Promise<{ b64: string; mime: string } | null> {
  const { data, error } = await db.storage.from(BUCKET).download(path);
  if (error || !data) return null;
  const bytes = new Uint8Array(await data.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { b64: btoa(s), mime: data.type || 'image/jpeg' };
}

/** Signed URLs (10 minutes) for a list of storage paths. */
export async function signedUrls(db: SupabaseClient, paths: (string | null | undefined)[]): Promise<Record<string, string>> {
  const list = [...new Set(paths.filter((p): p is string => !!p))];
  if (!list.length) return {};
  const { data } = await db.storage.from(BUCKET).createSignedUrls(list, 600);
  const out: Record<string, string> = {};
  for (const d of data ?? []) if (d.signedUrl && d.path) out[d.path] = d.signedUrl;
  return out;
}
