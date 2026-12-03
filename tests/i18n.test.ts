// Every t('…') key used in the app exists in English, and every language has every English key.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import de from '../src/i18n/de';
import en from '../src/i18n/en';
import hi from '../src/i18n/hi';
import ta from '../src/i18n/ta';

const SRC = join(__dirname, '..', 'src');
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
const leaves = (o: any, pre = ''): string[] =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? leaves(v, `${pre}${k}.`) : [`${pre}${k}`]));
const get = (o: any, key: string) => key.split('.').reduce((a, p) => a?.[p] ?? a?.[`${p}_one`], o);

describe('i18n', () => {
  it('has every key the app uses', () => {
    const missing: string[] = [];
    for (const f of walk(SRC)) {
      for (const m of readFileSync(f, 'utf8').matchAll(/\bt\(\s*['"]([a-zA-Z0-9_.]+)['"]/g)) {
        if (get(en, m[1]) === undefined) missing.push(m[1]);
      }
    }
    expect(missing).toEqual([]);
  });
  it.each([
    ['de', de],
    ['hi', hi],
    ['ta', ta],
  ])('%s translates every English key with the same placeholders', (_l, dict) => {
    for (const k of leaves(en)) {
      const v = get(dict, k);
      expect(v, k).toBeTypeOf('string');
      const ph = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort().join();
      expect(ph(v), k).toBe(ph(get(en, k)));
    }
  });
});
