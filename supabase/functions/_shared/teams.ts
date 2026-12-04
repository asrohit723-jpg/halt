// Halt for Teams helpers: membership, monthly usage and the backend cap.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';

import { HttpError } from './http.ts';
import { estimateBagHours } from './logic/teams.ts';

export { estimateBagHours, extensionExtraBagHours } from './logic/teams.ts';

export interface Team {
  id: string;
  name: string;
  admin_user_id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  status: 'pending' | 'active' | 'past_due' | 'canceled';
  invite_code: string;
  monthly_cap_bag_hours: number;
}

/** The team this user belongs to (one per person), or null. */
export async function memberTeam(db: SupabaseClient, userId: string): Promise<Team | null> {
  const { data: m } = await db.from('team_members').select('team_id').eq('user_id', userId).maybeSingle();
  if (!m) return null;
  const { data: t } = await db.from('teams').select('*').eq('id', m.team_id).maybeSingle();
  return (t as Team) ?? null;
}

/** A team by ID (for bookings already billed to it). */
export async function getTeam(db: SupabaseClient, teamId: string): Promise<Team | null> {
  const { data } = await db.from('teams').select('*').eq('id', teamId).maybeSingle();
  return (data as Team) ?? null;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0, 1
export function inviteCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

export function monthStartUtc(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

/** Bag-hours billed to the team since the start of this calendar month (UTC). */
export async function teamMonthUsage(db: SupabaseClient, teamId: string): Promise<number> {
  const { data } = await db
    .from('bookings')
    .select('team_bag_hours')
    .eq('billed_to_team_id', teamId)
    .gte('released_at', monthStartUtc());
  return (data ?? []).reduce((a: number, r: any) => a + Number(r.team_bag_hours ?? 0), 0);
}

/** Bag-hours still reserved on open team bookings (not yet released), estimated from their window. */
export async function teamOpenEstimate(db: SupabaseClient, teamId: string): Promise<number> {
  const { data } = await db
    .from('bookings')
    .select('bag_count, drop_at, collect_by')
    .eq('billed_to_team_id', teamId)
    .in('status', ['reserved', 'confirmed', 'checked_in', 'partially_released']);
  return (data ?? []).reduce((a: number, r: any) => a + estimateBagHours(r.bag_count, Date.parse(r.drop_at), Date.parse(r.collect_by)), 0);
}


/** Throws unless this team can be billed for another `extra` bag-hours this month. */
export async function assertTeamCanBill(db: SupabaseClient, team: Team, extra: number) {
  if (team.status !== 'active') throw new HttpError(409, 'team_not_active', 'Your company account is not active. Pay by card instead.');
  const used = (await teamMonthUsage(db, team.id)) + (await teamOpenEstimate(db, team.id));
  if (used + extra > team.monthly_cap_bag_hours) {
    throw new HttpError(409, 'team_cap', `Your company has reached its monthly limit of ${team.monthly_cap_bag_hours} bag-hours. Pay by card instead.`);
  }
}
