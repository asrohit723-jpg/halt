// manual_release: dead-phone fallback. The host checks the traveller's photo ID against the booking
// (name, number of bags and the drop-off photos of each bag, which the app shows), and records the ID type
// and its last 4 characters, so two people with the same name can't be confused. The app never
// photographs or stores the ID itself. Logged, flagged, and the traveller is notified in the app.
import { handler, HttpError, z } from '../_shared/http.ts';
import { addEvent, bookingForHost } from '../_shared/booking.ts';

const shape = {
  qr: z.string().max(200).optional(),
  code: z.string().max(12).optional(),
  id_checked: z.literal(true),
  id_type: z.enum(['passport', 'national_id', 'driving_licence', 'other']),
  id_last4: z.string().regex(/^[A-Za-z0-9]{4}$/),
};

Deno.serve(
  handler({ name: 'manual_release', shape }, async ({ body, user, db }) => {
    const b = await bookingForHost(db, user.id, { qr: body.qr, code: body.code });
    if (!['checked_in', 'partially_released', 'overstay'].includes(b.status)) throw new HttpError(409, 'not_stored');
    await db
      .from('bookings')
      .update({
        manual_release: true,
        flagged: true,
        flag_reason: 'manual_release',
        flag_clears_at: null,
        release_verified_until: new Date(Date.now() + 30 * 60_000).toISOString(),
      })
      .eq('id', b.id);
    await addEvent(db, b.id, 'manual_release', user.id, { id_checked: true, id_type: body.id_type, id_last4: body.id_last4.toUpperCase() });
    await addEvent(db, b.id, 'flagged', null, { reason: 'manual_release' });
    return { verified: true, booking_id: b.id, name: b.traveller_first_name };
  }),
);
