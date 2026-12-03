// Slot counting. One bag = one slot.

export const SLOT_HOLDING_STATUSES = [
  'pending_payment',
  'reserved',
  'confirmed',
  'checked_in',
  'partially_released',
  'overstay',
] as const;

export interface SlotBooking {
  status: string;
  bag_count: number; // bags still held (for partially released bookings, the remaining count)
  drop_at: number;
  collect_by: number;
}

export function overlaps(aFrom: number, aTo: number, bFrom: number, bTo: number): boolean {
  return aFrom < bTo && bFrom < aTo;
}

/**
 * Free slots = capacity − bags held outside Halt − bags in slot-holding bookings
 * whose window overlaps [from, to]. Bookings already checked in hold their slots until released,
 * so their window is treated as open-ended.
 */
export function freeSlots(
  capacity: number,
  heldOutside: number,
  bookings: SlotBooking[],
  from: number,
  to: number,
): number {
  let used = 0;
  for (const b of bookings) {
    if (!(SLOT_HOLDING_STATUSES as readonly string[]).includes(b.status)) continue;
    const inside = b.status === 'checked_in' || b.status === 'partially_released' || b.status === 'overstay';
    const end = inside ? Number.MAX_SAFE_INTEGER : b.collect_by;
    if (overlaps(b.drop_at, end, from, to)) used += b.bag_count;
  }
  return Math.max(0, capacity - Math.max(0, heldOutside) - used);
}
