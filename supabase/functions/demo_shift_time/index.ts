// demo_shift_time: moves a demo booking's check-in back by N hours. Only for travellers with is_demo = true.
import { handler, HttpError, must, z } from '../_shared/http.ts';
import { addEvent } from '../_shared/booking.ts';

Deno.serve(
  handler({ name: 'demo_shift_time', shape: { booking_id: z.uuid(), hours: z.number().int().min(1).max(72) } }, async ({ body, user, db }) => {
    const b = must(await db.from('bookings').select('*, spots!bookings_spot_id_fkey(owner_id)').eq('id', body.booking_id).maybeSingle()) as any;
    if (!b || (b.traveller_id !== user.id && b.spots.owner_id !== user.id)) throw new HttpError(404, 'not_found');
    const { data: p } = await db.from('profiles').select('is_demo').eq('user_id', b.traveller_id).maybeSingle();
    if (!p?.is_demo) throw new HttpError(403, 'not_demo', 'Only demo bookings can be time-shifted.');
    if (!b.checked_in_at) throw new HttpError(409, 'not_checked_in');
    const shift = body.hours * 3_600_000;
    const back = (t: string | null) => (t ? new Date(Date.parse(t) - shift).toISOString() : t);
    await db
      .from('bookings')
      .update({ checked_in_at: back(b.checked_in_at), drop_at: back(b.drop_at), checkin_completed_at: back(b.checkin_completed_at), created_at: back(b.created_at) })
      .eq('id', b.id);
    const { data: bags } = await db.from('bags').select('id, checked_in_at').eq('booking_id', b.id);
    for (const g of bags ?? []) await db.from('bags').update({ checked_in_at: back(g.checked_in_at) }).eq('id', g.id);
    await addEvent(db, b.id, 'demo_time_shift', user.id, { hours: body.hours });
    return { shifted_hours: body.hours };
  }),
);
