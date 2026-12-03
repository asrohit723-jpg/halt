// Deterministic tag codes so the printed sheet matches the seeded database.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function tagCodes(n = 200, seed = 20261205) {
  const rnd = mulberry32(seed);
  const out = new Set();
  while (out.size < n) {
    let s = 'HT-';
    for (let i = 0; i < 6; i++) s += ALPHABET[Math.floor(rnd() * ALPHABET.length)];
    out.add(s);
  }
  return [...out];
}
