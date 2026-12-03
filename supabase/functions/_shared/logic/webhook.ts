// What the Stripe webhook does with a hold authorisation, given the booking's current status.
// Bookings only move forward: duplicates and late or out-of-order events never move one backward.
export type HoldAction = 'confirm' | 'cancel_late_payment' | 'ignore';

export function onHoldAuthorised(bookingStatus: string | null, piStatus: string): HoldAction {
  if (piStatus !== 'requires_capture') return 'ignore';
  if (bookingStatus === 'pending_payment') return 'confirm';
  if (bookingStatus === 'expired' || bookingStatus === 'cancelled') return 'cancel_late_payment';
  return 'ignore'; // already reserved/confirmed/checked in: a duplicate or an event that arrived late
}
