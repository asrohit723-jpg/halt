// cancel_booking: free until check-in. Cancels the hold in full and frees the slots.
import { handler, HttpError, z } from '../_shared/http.ts';
import { addEvent, bookingForTraveller, cancelHold, transition } from '../_shared/booking.ts';

Deno.serve(
  handler({ name: 'cancel_booking', shape: { booking_id: z.uuid() } }, async ({ body, user, db }) => {
    const b = await bookingForTraveller(db, user.id, body.booking_id);
    if (b.status === 'rejected') {
      await cancelHold(db, b.id, 'requested_by_customer');
      await addEvent(db, b.id, 'cancelled', user.id, {});
      return { status: 'rejected', hold_released: true };
    }
    if (!['pending_payment', 'reserved', 'confirmed'].includes(b.status)) {
      throw new HttpError(409, 'not_cancellable', 'Bags are already stored. Collect them to finish the booking.');
    }
    await transition(db, b.id, 'cancelled');
    await cancelHold(db, b.id, 'requested_by_customer');
    await addEvent(db, b.id, 'cancelled', user.id, {});
    return { status: 'cancelled', hold_released: true };
  }),
);
