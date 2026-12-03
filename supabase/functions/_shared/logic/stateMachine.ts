// Booking state machine. Mirrored by the SQL function public.booking_transition().

export type BookingStatus =
  | 'pending_payment'
  | 'reserved'
  | 'confirmed'
  | 'checked_in'
  | 'partially_released'
  | 'released'
  | 'overstay'
  | 'rejected'
  | 'cancelled'
  | 'expired'
  | 'payment_failed';

export const TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  pending_payment: ['reserved', 'cancelled', 'expired'],
  reserved: ['confirmed', 'checked_in', 'rejected', 'cancelled', 'expired'],
  confirmed: ['checked_in', 'cancelled', 'expired', 'rejected'],
  checked_in: ['partially_released', 'released', 'overstay', 'payment_failed'],
  partially_released: ['released', 'overstay', 'payment_failed'],
  overstay: ['released', 'payment_failed'],
  payment_failed: ['released'],
  released: [],
  rejected: [],
  cancelled: [],
  expired: [],
};

/** Rank used so webhook events only move a booking forward. */
export const STATUS_RANK: Record<BookingStatus, number> = {
  pending_payment: 0,
  reserved: 1,
  confirmed: 2,
  checked_in: 3,
  partially_released: 4,
  overstay: 5,
  payment_failed: 6,
  released: 7,
  rejected: 8,
  cancelled: 8,
  expired: 8,
};

export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export const ACTIVE_STATUSES: BookingStatus[] = [
  'pending_payment',
  'reserved',
  'confirmed',
  'checked_in',
  'partially_released',
  'overstay',
  'payment_failed',
];

export const BAGS_INSIDE_STATUSES: BookingStatus[] = ['checked_in', 'partially_released', 'overstay'];
