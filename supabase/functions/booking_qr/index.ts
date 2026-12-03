// booking_qr: the signed QR payload for the traveller's booking (cached on the phone for offline use).
import { handler, z } from '../_shared/http.ts';
import { bookingForTraveller, qrFor } from '../_shared/booking.ts';

Deno.serve(
  handler({ name: 'booking_qr', shape: { booking_id: z.uuid() }, mutating: false }, async ({ body, user, db }) => {
    const b = await bookingForTraveller(db, user.id, body.booking_id);
    return { qr: await qrFor(b.id), booking_code: b.booking_code };
  }),
);
