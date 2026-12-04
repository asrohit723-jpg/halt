// Halt for Teams: pure bag-hour arithmetic (shared by the functions and the tests).

const HOUR = 3_600_000;

/** Bags × whole hours of the booking window (any part of an hour counts as an hour, minimum 1). */
export function estimateBagHours(bags: number, dropMs: number, collectMs: number): number {
  return bags * Math.max(1, Math.ceil((collectMs - dropMs) / HOUR));
}

/**
 * Extra bag-hours an extension adds to a team booking: the new window (drop → new collect-by)
 * minus the old one (drop → current collect-by), for the bags still stored. Never negative.
 */
export function extensionExtraBagHours(bags: number, dropMs: number, currentCollectMs: number, newCollectMs: number): number {
  if (bags <= 0) return 0;
  return Math.max(0, estimateBagHours(bags, dropMs, newCollectMs) - estimateBagHours(bags, dropMs, currentCollectMs));
}
