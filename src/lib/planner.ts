import { useRef, useState } from 'react';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

import i18n from '@/i18n';
import { callFn } from './api';
import { useApp } from './store';

export interface PlanPlace {
  name: string;
  lat: number;
  lng: number;
}

export interface PlanFields {
  departure?: PlanPlace | { name: string };
  departure_at?: string;
  transport?: string;
  bags?: number;
  stops?: (PlanPlace | { name: string })[];
  collect_by?: string;
  drop_at?: string;
}

export interface SpotCardData {
  id: string;
  name: string;
  type: string;
  lat_approx: number;
  lng_approx: number;
  landmark: string | null;
  rating_avg: number;
  rating_count: number;
  is_24h: boolean;
  is_featured: boolean;
  offer_text: string | null;
  ai_summary: string | null;
  price: number;
  /** This spot's first-block price per bag (host-set, or the city standard). Missing from older servers. */
  first_block_price?: number;
  hold: number;
  free_slots: number;
  closes_at: number | null;
  collect_by: number;
  to_departure_min: number;
  from_last_stop_min: number;
  detour_min: number;
  reasons: string[];
  timezone: string;
  storefront_url: string | null;
  relaxed: boolean;
  closes_too_early?: boolean;
}

export interface PlanResult {
  status: 'ok';
  parsed: {
    departure: PlanPlace;
    departure_at: string;
    rolled_tomorrow: boolean;
    transport: string;
    bags: number;
    stops: PlanPlace[];
    language: string;
    drop_at: string;
  };
  market: { code: string; currency: string; tax_rate: number; first_block_price: number; daily_cap: number; valuables_limit: number; timezone: string };
  breakdown: { departure_at: string; buffer_min: number; travel_min: number; margin_min: number; collect_by: string; place: string };
  mode: 'near_departure' | 'near_last_stop';
  explanation: string | null;
  last_stop: { name: string } | null;
  relaxed: boolean;
  /** Set when there are no results: 'too_late' = no time left to store bags before the departure. Missing on older cached plans. */
  empty_reason?: 'too_late' | 'none' | null;
  results: { near_departure: SpotCardData[]; near_last_stop: SpotCardData[] };
  all: SpotCardData[];
  ai: { understand: string; decide: string; maps: string };
}

export interface PlanQuestion {
  status: 'question';
  question: string | null;
  missing: string[];
}

/** Resolves to undefined if the promise takes longer than ms. */
function within<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  return Promise.race([p, new Promise<undefined>((r) => setTimeout(() => r(undefined), ms))]);
}

/** The traveller's position if it is quick to get; planning never waits more than ~3 s for GPS. */
async function currentOrigin(): Promise<{ lat: number; lng: number } | undefined> {
  return within(readOrigin(), 3000).catch(() => undefined);
}

async function readOrigin(): Promise<{ lat: number; lng: number } | undefined> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) {
      if (!perm.canAskAgain) return undefined;
      const r = await Location.requestForegroundPermissionsAsync();
      if (!r.granted) return undefined;
    }
    const last = Platform.OS !== 'web' ? await Location.getLastKnownPositionAsync() : null;
    const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch {
    return undefined;
  }
}

/** Fields that reproduce a plan without another AI call (used when a chip is corrected). */
export function fieldsFromPlan(p: PlanResult, patch: PlanFields = {}): PlanFields {
  return {
    departure: p.parsed.departure,
    departure_at: p.parsed.departure_at,
    transport: p.parsed.transport,
    bags: p.parsed.bags,
    stops: p.parsed.stops,
    ...patch,
  };
}

export function usePlanner() {
  const setDraft = useApp((s) => s.setDraft);
  const [phase, setPhase] = useState<'idle' | 'reading' | 'finding'>('idle');
  const [error, setError] = useState<unknown>(null);
  const [question, setQuestion] = useState<PlanQuestion | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function run(sentence: string | undefined, fields?: PlanFields): Promise<PlanResult | null> {
    setError(null);
    setQuestion(null);
    setPhase(sentence ? 'reading' : 'finding');
    timer.current = setTimeout(() => setPhase('finding'), 1600);
    try {
      const origin = await currentOrigin();
      const res = await callFn<PlanResult | PlanQuestion>(
        'plan',
        {
          ...(sentence ? { sentence } : {}),
          ...(fields ? { fields } : {}),
          language: i18n.language.slice(0, 2),
          device_tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
          ...(origin ? { origin } : {}),
        },
        { mutating: false },
      );
      if (res.status === 'question') {
        setQuestion(res);
        return null;
      }
      setDraft({ plan: res, mode: res.mode, sentence: sentence ?? '' });
      return res;
    } catch (e) {
      setError(e);
      return null;
    } finally {
      if (timer.current) clearTimeout(timer.current);
      setPhase('idle');
    }
  }

  return { run, phase, error, question, setQuestion, busy: phase !== 'idle' };
}
