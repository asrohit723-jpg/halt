// approve_bag_change: the traveller approves a higher bag count requested by the host (needs free slots).
import { handler, HttpError, z } from '../_shared/http.ts';
import { addEvent, bookingForTraveller } from '../_shared/booking.ts';

Deno.serve(
  handler({ name: 'approve_bag_change', shape: { booking_id: z.uuid(), approve: z.boolean() } }, async ({ body, user, db }) => {
    const b = await bookingForTraveller(db, user.id, body.booking_id);
    if (!b.pending_bag_count || b.pending_bag_count <= b.bag_count) throw new HttpError(409, 'nothing_to_approve');
    if (!body.approve) {
      await db.from('bookings').update({ pending_bag_count: null }).eq('id', b.id);
      await addEvent(db, b.id, 'bag_count_changed', user.id, { declined: b.pending_bag_count });
      return { bag_count: b.bag_count };
    }
    const { data: free } = await db.rpc('spot_free_slots', { p_spot: b.spot_id, p_from: new Date().toISOString(), p_to: b.collect_by, p_exclude: b.id });
    if ((free as number) < b.pending_bag_count) throw new HttpError(409, 'no_slots', 'The spot has no room for more bags.');
    await db.from('bookings').update({ bag_count: b.pending_bag_count, pending_bag_count: null }).eq('id', b.id);
    await addEvent(db, b.id, 'bag_count_changed', user.id, { from: b.bag_count, to: b.pending_bag_count, approved: true });
    return { bag_count: b.pending_bag_count };
  }),
);
