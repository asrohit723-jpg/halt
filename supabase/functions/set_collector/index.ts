// set_collector (P1): "Someone else is collecting". The host sees the collector's name on the booking.
// The booker shares the pickup code with them directly.
import { handler, HttpError, z, cleanUserText } from '../_shared/http.ts';
import { addEvent, bookingForTraveller } from '../_shared/booking.ts';

Deno.serve(
  handler({ name: 'set_collector', shape: { booking_id: z.uuid(), name: z.string().min(1).max(60) } }, async ({ body, user, db }) => {
    const b = await bookingForTraveller(db, user.id, body.booking_id);
    if (!['reserved', 'confirmed', 'checked_in', 'partially_released', 'overstay'].includes(b.status)) throw new HttpError(409, 'not_active');
    const name = cleanUserText(body.name, 60);
    await db.from('bookings').update({ collector_name: name }).eq('id', b.id);
    await addEvent(db, b.id, 'collector_set', user.id, {});
    return { collector_name: name };
  }),
);
