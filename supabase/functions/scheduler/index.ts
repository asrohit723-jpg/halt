// scheduler: every 5 minutes from pg_cron (x-cron-secret header). Signed-in clients may also trigger it,
// throttled to once a minute, so the checks still run when pg_cron is unavailable.
import { corsHeaders, json } from '../_shared/http.ts';
import { serviceClient } from '../_shared/db.ts';
import { addEvent, cancelHold, chargeNoShow, getMarket, meterTeamBag, transition } from '../_shared/booking.ts';
import { BUCKET } from '../_shared/photos.ts';
import { payHost } from '../_shared/stripe.ts';

// Supabase Edge Runtime global: keeps the worker alive until the promise settles.
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const db = serviceClient();
const iso = (t: number) => new Date(t).toISOString();

async function run() {
  const now = Date.now();
  const out: Record<string, number> = {};

  // 1. Expire pending_payment bookings older than 10 minutes and cancel their holds.
  const { data: pend } = await db.from('bookings').select('id').eq('status', 'pending_payment').lt('expires_at', iso(now));
  for (const b of pend ?? []) {
    await transition(db, b.id, 'expired');
    await cancelHold(db, b.id, 'abandoned');
    await addEvent(db, b.id, 'expired', null, { reason: 'payment_not_completed' });
  }
  out.expired_pending = pend?.length ?? 0;

  // 2. Late-arrival reminder (drop + 15 min). A late traveller keeps the booking and pays from the booked
  //    drop-off time; only when the pick-up time has passed without a check-in is it a no-show, charged
  //    the first block per bag (chargeNoShow).
  const { data: waiting } = await db
    .from('bookings')
    .select('*')
    .in('status', ['reserved', 'confirmed'])
    .lt('drop_at', iso(now - 15 * 60_000));
  let noShows = 0;
  for (const b of waiting ?? []) {
    const deadline = Math.max(Date.parse(b.collect_by), b.drop_window_until ? Date.parse(b.drop_window_until) : 0);
    if (now > deadline) {
      await chargeNoShow(db, b);
      noShows++;
    } else if (!(b.reminders as any)?.late) {
      await db.from('bookings').update({ reminders: { ...(b.reminders as object), late: iso(now) } }).eq('id', b.id);
      await addEvent(db, b.id, 'late_reminder', null, {});
    }
  }
  out.no_shows = noShows;

  // 3. Host reminder 30 minutes before drop-off for unanswered requests.
  const { data: soon } = await db
    .from('bookings')
    .select('id, reminders')
    .eq('status', 'reserved')
    .eq('host_response', 'none')
    .lt('drop_at', iso(now + 30 * 60_000))
    .gt('drop_at', iso(now));
  for (const b of soon ?? []) {
    if ((b.reminders as any)?.host) continue;
    await db.from('bookings').update({ reminders: { ...(b.reminders as object), host: iso(now) } }).eq('id', b.id);
    await addEvent(db, b.id, 'host_reminder', null, {});
  }

  // 4. Auto-complete check-ins idle for 5 minutes.
  const { data: idle } = await db
    .from('bookings')
    .select('id, bag_count')
    .eq('status', 'checked_in')
    .is('checkin_completed_at', null)
    .lt('last_activity_at', iso(now - 5 * 60_000));
  for (const b of idle ?? []) {
    const { count } = await db.from('bags').select('id', { count: 'exact', head: true }).eq('booking_id', b.id);
    const patch: Record<string, unknown> = { checkin_completed_at: iso(now), pending_bag_count: null };
    if ((count ?? 0) > 0 && count !== b.bag_count) patch.bag_count = count;
    await db.from('bookings').update(patch).eq('id', b.id);
    await addEvent(db, b.id, 'checkin_complete', null, { bags: count, auto: true });
  }
  out.auto_completed = idle?.length ?? 0;

  // 5. Overstay at 72 hours after check-in.
  const { data: over } = await db.from('bookings').select('id').in('status', ['checked_in', 'partially_released']).lt('checked_in_at', iso(now - 72 * 3_600_000));
  for (const b of over ?? []) {
    await transition(db, b.id, 'overstay');
    await addEvent(db, b.id, 'overstay', null, {});
  }

  // 6. Cancel holds of rejected bookings the traveller did not move within 30 minutes.
  const { data: rej } = await db.from('bookings').select('id, created_at').eq('status', 'rejected');
  for (const b of rej ?? []) {
    const { data: ev } = await db.from('custody_events').select('created_at').eq('booking_id', b.id).eq('type', 'rejected').order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (ev && Date.parse(ev.created_at) < now - 30 * 60_000) await cancelHold(db, b.id, 'requested_by_customer');
  }

  // 7. Clear AI flags after 24 hours where no report exists.
  const { data: flags } = await db.from('bookings').select('id').eq('flagged', true).eq('flag_reason', 'ai_photo_mismatch').lt('flag_clears_at', iso(now));
  for (const b of flags ?? []) {
    const { count } = await db.from('reports').select('id', { count: 'exact', head: true }).eq('booking_id', b.id);
    if (!count) {
      await db.from('bookings').update({ flagged: false, flag_reason: null, flag_clears_at: null }).eq('id', b.id);
      await db.from('ledger_entries').update({ available_at: iso(now) }).eq('booking_id', b.id).is('available_at', null);
      await addEvent(db, b.id, 'flag_cleared', null, {});
    }
  }

  // 8. Ledger: on_hold -> available (24 h after release, never while flagged).
  const { data: due } = await db.from('ledger_entries').select('id, booking_id').eq('status', 'on_hold').lt('available_at', iso(now));
  for (const e of due ?? []) {
    const { data: b } = await db.from('bookings').select('flagged').eq('id', e.booking_id).maybeSingle();
    if (!b?.flagged) await db.from('ledger_entries').update({ status: 'available' }).eq('id', e.id);
  }

  // 8b. Pay hosts: every available host share goes to the host's Stripe connected account (Transfer);
  //     Stripe then pays it out to their bank. Hosts who haven't finished Stripe onboarding keep it
  //     as "available" until they do.
  const { data: owed } = await db.from('ledger_entries').select('host_id').eq('party', 'host').eq('status', 'available').is('stripe_transfer_id', null).gt('amount', 0).limit(500);
  let transfers = 0;
  for (const hostId of new Set((owed ?? []).map((r) => r.host_id).filter(Boolean))) {
    transfers += (await payHost(db, hostId as string)).paid;
  }
  out.host_transfers = transfers;

  // 9. Delete bag photos past retention (30 days; 90 for flagged bookings).
  const { data: old } = await db
    .from('bags')
    .select('id, checkin_photo, pickup_photo, released_at, bookings!inner(flagged, market_code)')
    .not('released_at', 'is', null)
    .lt('released_at', iso(now - 30 * 86_400_000))
    .or('checkin_photo.not.is.null,pickup_photo.not.is.null')
    .limit(200);
  let removed = 0;
  for (const g of (old ?? []) as any[]) {
    const m = await getMarket(db, g.bookings.market_code);
    const days = g.bookings.flagged ? 90 : m.photo_retention_days;
    if (Date.parse(g.released_at) > now - days * 86_400_000) continue;
    await db.storage.from(BUCKET).remove([g.checkin_photo, g.pickup_photo].filter(Boolean));
    await db.from('bags').update({ checkin_photo: null, pickup_photo: null }).eq('id', g.id);
    removed++;
  }
  out.photos_deleted = removed;

  // 10. Expired request_log, plan cache and rate events.
  await db.from('request_log').delete().lt('expires_at', iso(now));
  await db.from('plan_cache').delete().lt('expires_at', iso(now));
  await db.from('rate_events').delete().lt('created_at', iso(now - 86_400_000));

  // 11. Halt for Teams: resend meter events that failed at release (released team bookings in the last
  //     7 days, bags with meter_sent_at null). Same identifier halt:bag:<bag id>, so Stripe never counts
  //     a bag twice. Cancelled teams are not metered (those bookings are flagged 'team_canceled').
  const { data: teamDone } = await db
    .from('bookings')
    .select('id, billed_to_team_id, flag_reason')
    .not('billed_to_team_id', 'is', null)
    .eq('status', 'released')
    .gte('released_at', iso(now - 7 * 86_400_000));
  let resent = 0;
  const teams = new Map<string, { status: string; stripe_customer_id: string | null } | null>();
  for (const b of teamDone ?? []) {
    if (b.flag_reason === 'team_canceled') continue;
    const { data: pendingBags } = await db.from('bags').select('id, checked_in_at, released_at').eq('booking_id', b.id).is('meter_sent_at', null).not('released_at', 'is', null);
    if (!pendingBags?.length) continue;
    if (!teams.has(b.billed_to_team_id)) {
      const { data: t } = await db.from('teams').select('status, stripe_customer_id').eq('id', b.billed_to_team_id).maybeSingle();
      teams.set(b.billed_to_team_id, t ?? null);
    }
    const team = teams.get(b.billed_to_team_id);
    if (!team || team.status === 'canceled') continue;
    for (const g of pendingBags) if (await meterTeamBag(db, team.stripe_customer_id, g)) resent++;
  }
  out.team_meter_resent = resent;
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const secret = Deno.env.get('CRON_SECRET');
  const viaCron = !!secret && req.headers.get('x-cron-secret') === secret;
  if (!viaCron) {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data } = token ? await db.auth.getUser(token) : { data: { user: null } };
    if (!data.user) return json({ error: 'unauthorized' }, 401);
    const { data: ok } = await db.rpc('rate_hit', { p_bucket: 'scheduler', p_limit: 1, p_window_seconds: 60 });
    if (!ok) return json({ skipped: true });
  }
  // pg_cron's HTTP call gives up after 5 s, and a cold start alone can take that long. So for cron we
  // answer at once and finish the work in the background; signed-in clients still wait for the result.
  if (viaCron && typeof EdgeRuntime !== 'undefined') {
    EdgeRuntime.waitUntil(run().catch((e) => console.error('scheduler', (e as Error).message)));
    return json({ accepted: true }, 202);
  }
  try {
    return json(await run());
  } catch (e) {
    console.error('scheduler', (e as Error).message);
    return json({ error: 'scheduler_failed' }, 500);
  }
});
