// Booking QR signing, pickup codes, booking codes and tag codes.
// Uses Web Crypto, available in Deno, Node 20+ and browsers.

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const TAG_RE = /^HT-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
export const BOOKING_CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
const QR_PREFIX = 'halt:b:';

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmac(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** QR payload: "halt:b:<bookingId>.<sig>" where sig = HMAC-SHA256 truncated to 128 bits. */
export async function signBookingQr(bookingId: string, secret: string): Promise<string> {
  const sig = b64url((await hmac(secret, `booking:${bookingId}`)).slice(0, 16));
  return `${QR_PREFIX}${bookingId}.${sig}`;
}

/** Returns the booking id if the signature is valid, otherwise null. */
export async function verifyBookingQr(payload: string, secret: string): Promise<string | null> {
  if (!payload.startsWith(QR_PREFIX)) return null;
  const body = payload.slice(QR_PREFIX.length);
  const dot = body.lastIndexOf('.');
  if (dot < 1) return null;
  const id = body.slice(0, dot);
  const sig = body.slice(dot + 1);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const expected = b64url((await hmac(secret, `booking:${id}`)).slice(0, 16));
  return timingSafeEqual(sig, expected) ? id : null;
}

/** Uniform random integer in [0, n) from a cryptographic source (rejection sampling). */
export function randomInt(n: number): number {
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % n;
  }
}

export function randomFrom(alphabet: string, len: number): string {
  let s = '';
  for (let i = 0; i < len; i++) s += alphabet[randomInt(alphabet.length)];
  return s;
}

/** 6 random digits. */
export function generatePickupCode(): string {
  let s = '';
  for (let i = 0; i < 6; i++) s += String(randomInt(10));
  return s;
}

export function generateBookingCode(): string {
  return randomFrom(CODE_ALPHABET, 6);
}

export function generateTagCode(): string {
  return `HT-${randomFrom(CODE_ALPHABET, 6)}`;
}

/** Hash of a pickup code, bound to the booking and peppered with CODE_PEPPER. */
export async function hashPickupCode(code: string, bookingId: string, pepper: string): Promise<string> {
  return hex(await hmac(pepper, `pickup:${bookingId}:${code}`));
}

export async function sha256Hex(s: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s))));
}

export function isTagCode(s: string): boolean {
  return TAG_RE.test(s);
}

export function normaliseBookingCode(s: string): string {
  return s.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export { timingSafeEqual };
