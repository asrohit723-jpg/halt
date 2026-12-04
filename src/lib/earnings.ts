// Host earnings: loads the host's ledger rows with their bookings and builds the numbers the Earnings screen shows
// (totals, bars per day or week, per-store split). Everything is computed on the phone from the rows.
import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/lib/auth';
import { isPreview, PREVIEW_EARNINGS } from '@/lib/preview';
import { useHostSpots } from '@/lib/queries';
import { supabase } from '@/lib/supabase';

export type EarningStatus = 'on_hold' | 'available' | 'paid';

export type EarningBooking = {
  id: string;
  spot_id: string;
  traveller_first_name: string | null;
  bag_count: number;
  drop_at: string | null;
  checked_in_at: string | null;
  released_at: string | null;
  final_amount: number | null;
  currency: string;
  booking_code: string | null;
};

export type EarningRow = {
  id: string;
  amount: number; // the host's share, in minor units
  currency: string;
  status: EarningStatus;
  available_at: string | null;
  created_at: string;
  booking_id: string | null;
  booking: EarningBooking | null;
};

const DAY = 86_400_000;
/** How far back the screen can look (the longest period chip). */
export const MAX_DAYS = 90;

export function useEarnings() {
  const { session } = useAuth();
  const spotIds = (useHostSpots().data ?? []).map((s) => s.id);
  return useQuery({
    queryKey: ['host', 'earnings', 'v2', session?.user.id, spotIds.join(',')],
    enabled: spotIds.length > 0 && !!session,
    queryFn: async (): Promise<EarningRow[]> => {
      if (isPreview()) {
        const { ledger, bookings } = PREVIEW_EARNINGS;
        return ledger.map((l: any) => ({
          ...l,
          booking: bookings[l.booking_id] ?? null,
        }));
      }
      const since = new Date(Date.now() - (MAX_DAYS + 7) * DAY).toISOString();
      const ledger = await supabase
        .from('ledger_entries')
        .select('id, amount, currency, status, available_at, created_at, booking_id')
        .eq('party', 'host')
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(400);
      if (ledger.error) throw ledger.error;
      const rows = ledger.data ?? [];
      const ids = [...new Set(rows.map((e) => e.booking_id).filter(Boolean))] as string[];
      const byId = new Map<string, EarningBooking>();
      for (let i = 0; i < ids.length; i += 80) {
        const r = await supabase
          .from('bookings')
          .select('id, spot_id, traveller_first_name, bag_count, drop_at, checked_in_at, released_at, final_amount, currency, booking_code')
          .in('id', ids.slice(i, i + 80));
        for (const b of (r.data ?? []) as EarningBooking[]) byId.set(b.id, b);
      }
      return rows.map((e) => ({
        ...e,
        status: e.status as EarningStatus,
        booking: e.booking_id ? (byId.get(e.booking_id) ?? null) : null,
      }));
    },
  });
}

const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

export type Bucket = {
  start: number;
  end: number;
  amount: number;
  count: number;
};

/** Bars for the chart: one per day (7 and 30 days) or per week (90 days), oldest first, ending today. */
export function buildBuckets(rows: EarningRow[], days: number, now: number): Bucket[] {
  const size = days > 31 ? 7 : 1;
  const n = Math.ceil(days / size);
  const today = startOfDay(now);
  const out: Bucket[] = Array.from({ length: n }, (_, i) => {
    const back = n - 1 - i;
    return {
      start: today - (back * size + size - 1) * DAY,
      end: today - back * size * DAY + DAY,
      amount: 0,
      count: 0,
    };
  });
  for (const r of rows) {
    const idx = Math.round((today - startOfDay(Date.parse(r.created_at))) / DAY);
    if (idx < 0) continue;
    const back = Math.floor(idx / size);
    if (back >= n) continue;
    const b = out[n - 1 - back];
    b.amount += r.amount;
    b.count += 1;
  }
  return out;
}

/** Rows that fall inside the last `days` days (today included). */
export function inPeriod(rows: EarningRow[], days: number, now: number): EarningRow[] {
  const from = startOfDay(now) - (days - 1) * DAY;
  return rows.filter((r) => Date.parse(r.created_at) >= from);
}

/** The currency with the most earnings: the chart and tiles are shown in it (currencies are never added together). */
export function mainCurrency(rows: EarningRow[], fallback: string): string {
  const t = new Map<string, number>();
  for (const r of rows) t.set(r.currency, (t.get(r.currency) ?? 0) + r.amount);
  let best = fallback;
  let max = -1;
  for (const [c, v] of t) if (v > max) [best, max] = [c, v];
  return best;
}

export const sum = (rows: EarningRow[]) => rows.reduce((a, r) => a + r.amount, 0);
