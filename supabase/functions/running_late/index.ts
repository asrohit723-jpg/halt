// running_late: one tap. Sends the host the traveller's ETA. Before check-in it extends the drop-off
// window (at most 2 hours). If the spot will close first, an AI re-plan is prepared.
import { handler, HttpError, z } from '../_shared/http.ts';
import { addEvent, bookingForTraveller } from '../_shared/booking.ts';
import { computeReplan } from '../_shared/replan.ts';

Deno.serve(
  handler({ name: 'running_late', shape: { booking_id: z.uuid(), eta: z.iso.datetime({ offset: true }) } }, async ({ body, user, db }) => {
    const b = await bookingForTraveller(db, user.id, body.booking_id);
    const eta = Math.max(Date.parse(body.eta), Date.now());
    const patch: Record<string, unknown> = { late_eta: new Date(eta).toISOString(), host_wait_reply: null, host_wait_until: null };
    let phase: 'dropoff' | 'pickup';
    if (['reserved', 'confirmed'].includes(b.status)) {
      phase = 'dropoff';
      const max = Date.parse(b.drop_at) + 2 * 3_600_000;
      patch.drop_window_until = new Date(Math.min(max, eta + 15 * 60_000)).toISOString();
    } else if (['checked_in', 'partially_released', 'overstay'].includes(b.status)) {
      phase = 'pickup';
    } else throw new HttpError(409, 'not_active');
    await db.from('bookings').update(patch).eq('id', b.id);
    await addEvent(db, b.id, 'running_late', user.id, { eta: new Date(eta).toISOString(), phase });
    const { data: closes } = await db.rpc('spot_closing_after', { p_spot: b.spot_id, p_at: new Date().toISOString() });
    const closesFirst = !!closes && Date.parse(closes as string) < eta;
    const suggestion = closesFirst && phase === 'dropoff' ? await computeReplan(db, b.id, 'late').catch(() => null) : null;
    return { eta: new Date(eta).toISOString(), phase, spot_closes_at: closes ?? null, closes_first: closesFirst, suggestion };
  }),
);
