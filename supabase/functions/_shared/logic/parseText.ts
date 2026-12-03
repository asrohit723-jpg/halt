// Regex parser for a traveller's sentence, used when both AI providers fail.
// Pure TypeScript so it is unit-tested alongside the eval set.
import type { Transport } from './collectBy.ts';

export interface ParsedPlan {
  departure_place: string | null;
  departure_time_local: string | null;
  departure_day?: 'today' | 'tomorrow' | 'unspecified' | null;
  relative_minutes?: number | null;
  transport: Transport | null;
  bags: number | null;
  stops: { name: string; time_local?: string | null }[];
  language: string | null;
  missing: string[];
  question?: string | null;
}

const NUM_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, ein: 1, eine: 1, zwei: 2, drei: 3, vier: 4, un: 1, une: 1, deux: 2, trois: 3, do: 2, teen: 3 };

/** Regex parser used when both AI providers fail. Handles the demo sentences in en/de/fr/hi/ta. */
export function parseInCode(sentence: string): ParsedPlan {
  const s = sentence;
  const lower = s.toLowerCase();
  let bags: number | null = null;
  const bm = /(\d+|one|two|three|four|ein|eine|zwei|drei|vier|un|une|deux|trois)\s*(bags?|taschen|koffer|gepäck|sacs?|valises?|बैग|पை|பை|பைகள்|suitcases?|backpacks?)/i.exec(s);
  if (bm) bags = /\d/.test(bm[1]) ? parseInt(bm[1], 10) : NUM_WORDS[bm[1].toLowerCase()] ?? null;

  let time: string | null = null;
  const tm =
    /(\d{1,2})[:.](\d{2})\s*(am|pm|uhr|h)?/i.exec(s) ||
    /(?:at|um|à|ab|बजे|மணிக்கு)?\s*(\d{1,2})\s*(am|pm|a\.m\.|p\.m\.|uhr|h\b|बजे|மணி)/i.exec(s);
  if (tm) {
    let h = parseInt(tm[1], 10);
    const hasMin = tm.length > 3 && /^\d{2}$/.test(tm[2] ?? '');
    const min = hasMin ? parseInt(tm[2], 10) : 0;
    const suffix = (hasMin ? tm[3] : tm[2]) ?? '';
    if (/pm|p\.m\./i.test(suffix) && h < 12) h += 12;
    if (/am|a\.m\./i.test(suffix) && h === 12) h = 0;
    const night = /रात|शाम|இரவு|மாலை|tonight|evening|night|abends|nachts|soir/i.test(s);
    if (!/am|a\.m\./i.test(suffix) && night && h < 12) h += 12;
    if (h <= 23) time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }

  let transport: Transport | null = null;
  if (/international|internationale?n?\s*flug|international flight|vol international|अंतरराष्ट्रीय|சர்வதேச/i.test(lower)) transport = 'international_flight';
  else if (/flight|flug|vol\b|avion|उड़ान|फ्लाइट|விமான|airport|flughafen|aéroport/i.test(lower)) transport = 'domestic_flight';
  else if (/train|zug|bahn|ट्रेन|ரயில்|station|gare/i.test(lower)) transport = 'train';
  else if (/\bbus\b|\bcoach\b|autobus|reisebus|बस|பேருந்து/i.test(lower)) transport = 'bus';

  const segments = s.split(/,|;|\bthen\b|\bdann\b|\bpuis\b|\bensuite\b|\berst\b|\bfirst\b|फिर|பிறகு|பின்னர்/i).map((x) => x.trim()).filter(Boolean);
  let departure: string | null = null;
  const stops: { name: string }[] = [];
  for (const seg of segments) {
    if (/airport|flughafen|aéroport|station|bahnhof|gare|bus stand|central|egmore|koyambedu|हवाई|விமான/i.test(seg) && !departure) {
      departure = seg.replace(/.*?(from|ab|von|de|depuis|से|இருந்து)\s+/i, '').replace(/\s+(at|um|à)\s+.*$/i, '').trim();
      continue;
    }
    if (/\d+\s*(bags?|taschen|sacs?|बैग|பை)/i.test(seg)) continue;
    const name = seg.replace(/^(visiting|visit|besuch\w*|visite\w*|and|und|et)\s+/i, '').replace(/-tempel/i, ' temple').trim();
    if (name.length > 2) stops.push({ name });
  }
  const missing: string[] = [];
  if (!departure) missing.push('departure_place');
  if (!time) missing.push('departure_time');
  const lang = /[஀-௿]/.test(s) ? 'ta' : /[ऀ-ॿ]/.test(s) ? 'hi' : /\b(uhr|taschen|und|dann|erst|flug)\b/i.test(s) ? 'de' : /\b(vol|sacs|puis|à|depuis)\b/i.test(s) ? 'fr' : 'en';
  return { departure_place: departure, departure_time_local: time, departure_day: 'unspecified', relative_minutes: null, transport, bags, stops, language: lang, missing, question: null };
}

