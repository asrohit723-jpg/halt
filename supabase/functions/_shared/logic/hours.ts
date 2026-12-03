// Opening hours in a spot's own time zone, with midnight spill.
// Pure TypeScript: runs in Deno (Edge Functions), Node (tests) and the app.
//
// A row { weekday, opens, closes } is in local time. weekday: 0 = Sunday … 6 = Saturday.
// If closes <= opens the spot closes after midnight: Monday 18:00–02:00 means
// Monday 18:00–24:00 plus Tuesday 00:00–02:00. opens == closes, or "00:00"–"24:00",
// means open all day.

export interface HoursRow {
  weekday: number;
  opens: string; // "HH:MM"
  closes: string; // "HH:MM" ("24:00" allowed)
}

export interface Interval {
  start: number; // epoch ms (UTC)
  end: number;
}

const DAY_MS = 86_400_000;

export function parseHHMM(s: string): number {
  const [h, m] = s.split(':').map((x) => parseInt(x, 10));
  return h * 60 + (m || 0);
}

export function formatHHMM(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Wall-clock parts of an instant in a time zone. */
export function localParts(t: number, tz: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
  });
  const parts: Record<string, string> = {};
  for (const p of f.formatToParts(new Date(t))) parts[p.type] = p.value;
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return {
    year: +parts.year,
    month: +parts.month,
    day: +parts.day,
    hour: +parts.hour % 24,
    minute: +parts.minute,
    second: +parts.second,
    weekday: wd,
    minutes: (+parts.hour % 24) * 60 + +parts.minute,
  };
}

/** Offset (ms) of tz from UTC at instant t. */
export function tzOffset(t: number, tz: string): number {
  const p = localParts(t, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(t / 1000) * 1000;
}

/** UTC instant for a local wall-clock time in tz. minutes may be 0..1440. */
export function zonedToUtc(year: number, month: number, day: number, minutes: number, tz: string): number {
  const guess = Date.UTC(year, month - 1, day, 0, 0, 0) + minutes * 60_000;
  // Two passes handle DST transitions well enough for opening hours.
  let t = guess - tzOffset(guess, tz);
  t = guess - tzOffset(t, tz);
  return t;
}

function localDateAdd(year: number, month: number, day: number, add: number) {
  const d = new Date(Date.UTC(year, month - 1, day) + add * DAY_MS);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: d.getUTCDay() };
}

function mergeIntervals(list: Interval[]): Interval[] {
  const s = [...list].sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const iv of s) {
    const last = out[out.length - 1];
    if (last && iv.start <= last.end) last.end = Math.max(last.end, iv.end);
    else out.push({ ...iv });
  }
  return out;
}

/** Open intervals (UTC) covering [from, to], padded by a day on each side. */
export function openIntervals(hours: HoursRow[], tz: string, from: number, to: number, is24h = false): Interval[] {
  if (is24h) return [{ start: from - 2 * DAY_MS, end: to + 2 * DAY_MS }];
  const startLocal = localParts(from, tz);
  const days = Math.ceil((to - from) / DAY_MS) + 3;
  const out: Interval[] = [];
  for (let i = -1; i < days; i++) {
    const d = localDateAdd(startLocal.year, startLocal.month, startLocal.day, i);
    for (const row of hours) {
      if (row.weekday !== d.weekday) continue;
      const o = parseHHMM(row.opens);
      let c = parseHHMM(row.closes);
      if (c <= o) c += 1440; // closes after midnight (or 24h when equal)
      const start = zonedToUtc(d.year, d.month, d.day, o, tz);
      let end: number;
      if (c <= 1440) end = zonedToUtc(d.year, d.month, d.day, c, tz);
      else {
        const n = localDateAdd(d.year, d.month, d.day, 1);
        end = zonedToUtc(n.year, n.month, n.day, c - 1440, tz);
      }
      out.push({ start, end });
    }
  }
  return mergeIntervals(out);
}

export function isOpenAt(hours: HoursRow[], tz: string, t: number, is24h = false): boolean {
  return openIntervals(hours, tz, t, t, is24h).some((iv) => iv.start <= t && t < iv.end);
}

/** True if the spot is open continuously for the whole of [from, to]. */
export function isOpenThroughout(hours: HoursRow[], tz: string, from: number, to: number, is24h = false): boolean {
  if (to < from) return false;
  return openIntervals(hours, tz, from, to, is24h).some((iv) => iv.start <= from && to <= iv.end);
}

/** When the open interval containing t ends (null if closed at t, Infinity-like for 24/7). */
export function closingTimeAfter(hours: HoursRow[], tz: string, t: number, is24h = false): number | null {
  if (is24h) return null;
  const iv = openIntervals(hours, tz, t, t + 7 * DAY_MS).find((i) => i.start <= t && t < i.end);
  return iv ? iv.end : null;
}

/** Next opening at or after t (t itself if open). */
export function nextOpening(hours: HoursRow[], tz: string, t: number, is24h = false): number | null {
  if (is24h) return t;
  const ivs = openIntervals(hours, tz, t, t + 8 * DAY_MS);
  const cur = ivs.find((i) => i.start <= t && t < i.end);
  if (cur) return t;
  const nxt = ivs.find((i) => i.start > t);
  return nxt ? nxt.start : null;
}

/** Common presets used by host onboarding. */
export function presetHours(preset: '24/7' | '9-21' | '10-22'): HoursRow[] {
  if (preset === '24/7') return [0, 1, 2, 3, 4, 5, 6].map((w) => ({ weekday: w, opens: '00:00', closes: '24:00' }));
  const [o, c] = preset === '9-21' ? ['09:00', '21:00'] : ['10:00', '22:00'];
  return [0, 1, 2, 3, 4, 5, 6].map((w) => ({ weekday: w, opens: o, closes: c }));
}
