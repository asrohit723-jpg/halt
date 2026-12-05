import { useQuery } from '@tanstack/react-query';

import { callFn } from './api';
import { useAuth } from './auth';
import { isConfigured, supabase } from './supabase';
import { useApp } from './store';
import {
  isPreview,
  PREVIEW_BOOKINGS,
  PREVIEW_EVENTS,
  PREVIEW_HOST_BOOKINGS,
  PREVIEW_HOST_BOOKINGS_2,
  PREVIEW_HOST_SPOTS,
  PREVIEW_MARKETS,
} from './preview';

export interface CoinTx {
  id: string;
  amount: number;
  reason: string;
  booking_id: string | null;
  created_at: string;
}

/** Halt for Teams: the signed-in user's company (members get name and status; the admin gets usage too). */
export interface TeamStatus {
  id: string;
  name: string;
  status: 'pending' | 'active' | 'past_due' | 'canceled';
  role: 'admin' | 'member';
  cap: number;
  invite_code?: string;
  members?: number;
  bag_hours_month?: number;
  expected_cents?: number;
  preview?: { total: number; currency: string; period_end: number | null; quantity: number | null } | null;
  recent?: { id: string; code: string; status: string; bags: number; drop_at: string; released_at: string | null; bag_hours: number | null; first_name: string | null; spot: string | null }[];
}

export function useTeam() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['team', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      if (isPreview()) return null;
      const r = await callFn<{ team: TeamStatus | null }>('team_status', {}, { mutating: false });
      return r.team;
    },
  });
}

/** Halt Coins: the wallet balance and its latest movements. */
export function useWallet() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['wallet', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      if (isPreview()) {
        const at = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
        return {
          coins: 320,
          history: [
            { id: 'p3', amount: 15, reason: 'reward', booking_id: null, created_at: at(4) },
            { id: 'p2', amount: 255, reason: 'top_up', booking_id: null, created_at: at(12) },
            { id: 'p1', amount: 50, reason: 'welcome', booking_id: null, created_at: at(40) },
          ] as CoinTx[],
        };
      }
      const [bal, tx] = await Promise.all([
        supabase.from('credit_balances').select('amount').eq('currency', 'HLC').maybeSingle(),
        supabase.from('credit_transactions').select('id, amount, reason, booking_id, created_at').eq('currency', 'HLC').order('created_at', { ascending: false }).limit(60),
      ]);
      if (bal.error) throw bal.error;
      if (tx.error) throw tx.error;
      return { coins: (bal.data?.amount as number | undefined) ?? 0, history: (tx.data ?? []) as CoinTx[] };
    },
  });
}

export const BOOKING_SELECT =
  '*, spots!bookings_spot_id_fkey(id, name, type, timezone, lat_approx, lng_approx, landmark, offer_text, is_24h, owner_id, market_code, price_first_block), bags(id, position, tag_code, description, checked_in_at, released_at, amount, ai_check, meter_sent_at)';

export interface Booking {
  id: string;
  traveller_id: string | null;
  traveller_first_name: string | null;
  spot_id: string;
  market_code: string;
  booking_code: string;
  bag_count: number;
  drop_at: string;
  drop_window_until: string | null;
  collect_by: string;
  departure_at: string | null;
  transport_type: string | null;
  closes_at_snapshot: string | null;
  handover_until: string | null;
  status: string;
  host_response: string;
  checked_in_at: string | null;
  checkin_completed_at: string | null;
  released_at: string | null;
  hold_amount: number;
  final_amount: number | null;
  currency: string;
  credits_used: number;
  use_coins?: boolean;
  coins_held?: number;
  coins_used?: number;
  coins_earned?: number;
  billed_to_team_id?: string | null;
  team_bag_hours?: number | null;
  collector_name: string | null;
  late_eta: string | null;
  host_wait_until: string | null;
  host_wait_reply: string | null;
  pending_bag_count: number | null;
  flagged: boolean;
  flag_reason: string | null;
  manual_release: boolean;
  created_at: string;
  spots: {
    id: string;
    name: string;
    type: string;
    timezone: string;
    lat_approx: number;
    lng_approx: number;
    landmark: string | null;
    offer_text: string | null;
    is_24h: boolean;
    owner_id: string | null;
    market_code: string;
    price_first_block?: number | null;
  };
  bags: {
    id: string;
    position: number;
    tag_code: string | null;
    description: string | null;
    checked_in_at: string;
    released_at: string | null;
    amount: number | null;
    ai_check: any;
    meter_sent_at?: string | null; // Halt for Teams: set once the bag reached the company's Stripe meter
  }[];
}

/** Opportunistic scheduler run (covers projects without pg_cron). Throttled server-side. */
let lastTick = 0;
export function tickScheduler() {
  if (!isConfigured || isPreview() || Date.now() - lastTick < 60_000) return;
  lastTick = Date.now();
  supabase.functions.invoke('scheduler', { body: {} }).catch(() => {});
}

export function useMyBookings() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['bookings', 'mine', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      if (isPreview()) return PREVIEW_BOOKINGS as Booking[];
      tickScheduler();
      const { data, error } = await supabase
        .from('bookings')
        .select(BOOKING_SELECT)
        .eq('traveller_id', session!.user.id)
        .neq('status', 'pending_payment')
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data ?? []) as unknown as Booking[];
    },
  });
}

export function useBooking(id: string | undefined) {
  return useQuery({
    queryKey: ['booking', id],
    enabled: !!id,
    refetchInterval: 30_000,
    queryFn: async () => {
      if (isPreview()) return [...PREVIEW_BOOKINGS, ...PREVIEW_HOST_BOOKINGS, ...PREVIEW_HOST_BOOKINGS_2].find((b) => b.id === id) as Booking;
      tickScheduler();
      const { data, error } = await supabase.from('bookings').select(BOOKING_SELECT).eq('id', id!).single();
      if (error) throw error;
      return data as unknown as Booking;
    },
  });
}

export function useBookingExtras(id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['booking', id, 'extras'],
    enabled: !!id && enabled,
    queryFn: async () => {
      if (isPreview()) {
        const b = PREVIEW_BOOKINGS.find((x) => x.id === id);
        return {
          events: PREVIEW_EVENTS(id!),
          plan: {},
          address: b && b.status !== 'released' ? { address: `12 Kamarajar Salai, Chennai 600005`, lat: b.spots.lat_approx, lng: b.spots.lng_approx, phone: '+919840012345' } : null,
          payments: [],
        };
      }
      const [ev, priv, addr, pay] = await Promise.all([
        supabase.from('custody_events').select('id, type, detail, created_at, bag_id').eq('booking_id', id!).order('created_at'),
        supabase.from('booking_private').select('plan_context').eq('booking_id', id!).maybeSingle(),
        supabase.from('bookings').select('spot_id').eq('id', id!).single().then(async (r) => {
          if (!r.data) return null;
          const p = await supabase.from('spot_private').select('address, lat, lng, phone').eq('spot_id', r.data.spot_id).maybeSingle();
          return p.data;
        }),
        supabase.from('payments').select('kind, status, held_amount, captured_amount, currency').eq('booking_id', id!),
      ]);
      return {
        events: (ev.data ?? []) as { id: string; type: string; detail: any; created_at: string; bag_id: string | null }[],
        plan: (priv.data?.plan_context ?? {}) as any,
        address: addr as { address: string; lat: number; lng: number; phone: string } | null,
        payments: (pay.data ?? []) as any[],
      };
    },
  });
}

export function useQr(bookingId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['qr', bookingId],
    enabled: !!bookingId && enabled,
    staleTime: Infinity,
    gcTime: Infinity,
    queryFn: () => callFn<{ qr: string; booking_code: string }>('booking_qr', { booking_id: bookingId }, { mutating: false }),
  });
}

export function useMarkets() {
  return useQuery({
    queryKey: ['markets'],
    staleTime: 3_600_000,
    queryFn: async () => {
      if (isPreview()) return PREVIEW_MARKETS;
      const { data, error } = await supabase.from('markets').select('*');
      if (error) throw error;
      return data as any[];
    },
  });
}

/** One of the host's stores, as listed in the store switcher. */
export interface HostSpotItem {
  id: string;
  name: string;
  type: string;
  status: 'pending' | 'approved' | 'suspended';
  storefront_photo: string | null;
  capacity: number;
  market_code: string;
  timezone: string;
  rating_avg: number | null;
  rating_count: number;
}

/** Every store the signed-in host owns, oldest first (RLS lets an owner read their own rows). */
export function useHostSpots() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['host', 'spots', session?.user.id],
    enabled: !!session,
    queryFn: async (): Promise<HostSpotItem[]> => {
      if (isPreview()) return PREVIEW_HOST_SPOTS as unknown as HostSpotItem[];
      const { data, error } = await supabase
        .from('spots')
        .select('id, name, type, status, storefront_photo, capacity, market_code, timezone, rating_avg, rating_count')
        .eq('owner_id', session!.user.id)
        .order('created_at');
      if (error) throw error;
      return (data ?? []) as HostSpotItem[];
    },
  });
}

/** The store the host is working in: the saved choice if it still exists, else the first one. */
export function useSelectedSpotId(): string | undefined {
  const saved = useApp((s) => s.hostSpotId);
  const list = useHostSpots().data;
  if (!list?.length) return undefined;
  return list.some((x) => x.id === saved) ? (saved as string) : list[0].id;
}

/** Open and stored guests per store, for the switcher ("3 guests today"). One cheap query. */
export function useHostSpotGuests(spotIds: string[]) {
  return useQuery({
    queryKey: ['host', 'guests', spotIds.join(',')],
    enabled: spotIds.length > 1,
    refetchInterval: 30_000,
    queryFn: async (): Promise<Record<string, number>> => {
      const counts: Record<string, number> = {};
      if (isPreview()) {
        counts['s-marina'] = PREVIEW_HOST_BOOKINGS.length;
        counts['s-seaview'] = PREVIEW_HOST_BOOKINGS_2.length;
        return counts;
      }
      const { data, error } = await supabase
        .from('bookings')
        .select('spot_id')
        .in('spot_id', spotIds)
        .in('status', ['reserved', 'confirmed', 'checked_in', 'partially_released', 'overstay']);
      if (error) throw error;
      for (const r of data ?? []) counts[r.spot_id] = (counts[r.spot_id] ?? 0) + 1;
      return counts;
    },
  });
}

/** The selected store in full (private data, signed photo URLs). Follows the store switcher. */
export function useHostSpot() {
  const { session } = useAuth();
  const spots = useHostSpots();
  const spotId = useSelectedSpotId();
  // No store list yet: wait. A failed list falls back to the oldest store (my_spot's default).
  const ready = spots.isSuccess || spots.isError;
  return useQuery({
    queryKey: ['host', 'spot', session?.user.id, spotId ?? null],
    enabled: !!session && ready,
    queryFn: () =>
      spotId || spots.isError
        ? callFn<{ spot: any; urls: Record<string, string> }>('my_spot', spotId ? { spot_id: spotId } : {}, { mutating: false })
        : Promise.resolve({ spot: null, urls: {} }),
  });
}

export function useHostBookings(spotId: string | undefined) {
  return useQuery({
    queryKey: ['host', 'bookings', spotId],
    enabled: !!spotId,
    refetchInterval: 30_000,
    queryFn: async () => {
      if (isPreview()) return (spotId === 's-seaview' ? PREVIEW_HOST_BOOKINGS_2 : spotId === 's-marina' ? PREVIEW_HOST_BOOKINGS : []) as Booking[];
      tickScheduler();
      const { data, error } = await supabase
        .from('bookings')
        .select(BOOKING_SELECT)
        .eq('spot_id', spotId!)
        .in('status', ['reserved', 'confirmed', 'checked_in', 'partially_released', 'overstay'])
        .order('drop_at');
      if (error) throw error;
      return (data ?? []) as unknown as Booking[];
    },
  });
}
