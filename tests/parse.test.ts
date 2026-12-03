import { describe, expect, it } from 'vitest';
import cases from '../evals/plan_cases.json';
import { parseInCode } from '../supabase/functions/_shared/logic/parseText.ts';

// The code parser is only the last-resort fallback; the AI handles the full eval set.
// It must get the two demo sentences fully right and most fields of the rest.
const norm = (s: string | null | undefined) => (s ?? '').toLowerCase();

describe('code fallback parser', () => {
  it('parses the English and German demo sentences fully', () => {
    for (const id of ['en-demo', 'de-demo']) {
      const c = cases.find((x) => x.id === id)!;
      const p = parseInCode(c.sentence);
      expect(p.bags).toBe(c.expected.bags);
      expect(p.departure_time_local).toBe(c.expected.time);
      expect(p.transport).toBe(c.expected.transport);
      expect(norm(p.departure_place)).toMatch(/airport|flughafen/);
      for (const s of c.expected.stops) expect(p.stops.some((x) => norm(x.name).includes(norm(s).slice(0, 5)))).toBe(true);
    }
  });
  it('gets time, bags and transport right on most of the eval set', () => {
    let ok = 0;
    for (const c of cases) {
      const p = parseInCode(c.sentence);
      if (p.bags === c.expected.bags && p.departure_time_local === c.expected.time && p.transport === c.expected.transport) ok++;
    }
    expect(ok).toBeGreaterThanOrEqual(7);
  });
});
