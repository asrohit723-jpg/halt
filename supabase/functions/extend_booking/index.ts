// extend_booking: new collect-by time, allowed only if the spot is open until then and slots are free.
// Anything beyond the original hold is charged to the saved card at release. A team booking must stay
// within the company's monthly bag-hour cap (and the team must be active); it is never switched to card.
import { handler, HttpError, z } from '../_shared/http.ts';
import { addEvent, bookingForTraveller } from '../_shared/booking.ts';
import { computeReplan } from '../_shared/replan.ts';
import { assertTeamCanBill, extensionExtraBagHours, getTeam } from '../_shared/teams.ts';

Deno.serve(
  handler({ name: 'extend_booking', shape: { booking_id: z.uuid(), collect_by: z.iso.datetime({ offset: true }) } }, async ({ body, user, db }) => {
    const b = await bookingForTraveller(db, user.id, body.booking_id);
    if (!['reserved', 'confirmed', 'checked_in', 'partially_released'].includes(b.status)) throw new HttpError(409, 'not_active');
    const next = Date.parse(body.collect_by);
    const cur = Date.parse(b.collect_by);
    if (next <= cur) throw new HttpError(400, 'not_later', 'Pick a time after your current collect-by time.');
    const from = new Date(Math.max(Date.now(), Date.parse(b.drop_at))).toISOString();
    const { data: open } = await db.rpc('spot_open_throughout', { p_spot: b.spot_id, p_from: from, p_to: new Date(next).toISOString() });
    if (!open) {
      const { data: closes } = await db.rpc('spot_closing_after', { p_spot: b.spot_id, p_at: from });
      const suggestion = ['reserved', 'confirmed'].includes(b.status) ? await computeReplan(db, b.id, 'extend').catch(() => null) : null;
      throw new HttpError(409, 'spot_closes', 'The spot closes before that time.', { closes_at: closes, suggestion });
    }
    const { data: free } = await db.rpc('spot_free_slots', { p_spot: b.spot_id, p_from: b.collect_by, p_to: new Date(next).toISOString(), p_exclude: b.id });
    const { count: released } = await db.from('bags').select('id', { count: 'exact', head: true }).eq('booking_id', b.id).not('released_at', 'is', null);
    const stored = b.bag_count - (released ?? 0);
    if ((free as number) < stored) throw new HttpError(409, 'no_slots', 'The spot is full later. Try a shorter extension.');
    if (b.billed_to_team_id) {
      const team = await getTeam(db, b.billed_to_team_id);
      if (!team) throw new HttpError(409, 'team_not_active', 'Your company account is not active.');
      // Throws team_cap / team_not_active; the app tells the traveller to pay by card instead.
      await assertTeamCanBill(db, team, extensionExtraBagHours(stored, Date.parse(b.drop_at), cur, next));
    }
    await db.from('bookings').update({ collect_by: new Date(next).toISOString() }).eq('id', b.id);
    await addEvent(db, b.id, 'extended', user.id, { from: b.collect_by, to: new Date(next).toISOString() });
    return { collect_by: new Date(next).toISOString() };
  }),
);
