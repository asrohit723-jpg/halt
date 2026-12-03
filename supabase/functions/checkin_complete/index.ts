// checkin_complete: host taps Done (or the scheduler auto-completes after 5 idle minutes).
// Also handles "More bags than booked" (needs the traveller's one-tap approval and free slots).
import { handler, HttpError, must, z } from '../_shared/http.ts';
import { addEvent } from '../_shared/booking.ts';

const shape = {
  booking_id: z.uuid(),
  action: z.enum(['complete', 'request_more']).optional(),
  count: z.number().int().min(1).max(20).optional(),
};

Deno.serve(
  handler({ name: 'checkin_complete', shape }, async ({ body, user, db }) => {
    const b = must(await db.from('bookings').select('*, spots!bookings_spot_id_fkey(owner_id)').eq('id', body.booking_id).maybeSingle()) as any;
    if (!b || b.spots.owner_id !== user.id) throw new HttpError(404, 'not_found');
    if (body.action === 'request_more') {
      if (!body.count || body.count <= b.bag_count) throw new HttpError(400, 'invalid_input');
      await db.from('bookings').update({ pending_bag_count: body.count }).eq('id', b.id);
      await addEvent(db, b.id, 'bag_count_changed', user.id, { requested: body.count, from: b.bag_count });
      return { pending_bag_count: body.count };
    }
    if (b.status !== 'checked_in') throw new HttpError(409, 'no_bags_linked', 'Link at least one bag first.');
    if (b.checkin_completed_at) return { completed: true };
    const { count } = await db.from('bags').select('id', { count: 'exact', head: true }).eq('booking_id', b.id);
    const linked = count ?? 0;
    const patch: Record<string, unknown> = { checkin_completed_at: new Date().toISOString(), pending_bag_count: null };
    if (linked !== b.bag_count) patch.bag_count = linked; // "Fewer bags than booked" frees the extra slots
    await db.from('bookings').update(patch).eq('id', b.id);
    if (linked !== b.bag_count) await addEvent(db, b.id, 'bag_count_changed', user.id, { from: b.bag_count, to: linked });
    await addEvent(db, b.id, 'checkin_complete', user.id, { bags: linked, auto: false });
    return { completed: true, bags: linked };
  }),
);
