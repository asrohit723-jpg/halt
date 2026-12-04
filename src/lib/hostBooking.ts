// Small helpers shared by the host's Today cards and the host booking detail screen.
import type { TFunction } from 'i18next';

import { durationMin } from '@/lib/format';
import type { Booking } from '@/lib/queries';

export const STORED_STATUSES = ['checked_in', 'partially_released', 'overstay'];
export const BEFORE_STATUSES = ['reserved', 'confirmed'];

/** A new request the host still has to accept or decline. */
export const isNewRequest = (b: Pick<Booking, 'status' | 'host_response'>) => b.status === 'reserved' && b.host_response === 'none';

/** "Arrives in 45 min" / "Collect in 1 h 30 min" / "Overdue by 20 min", with a tone for the colour. */
export function untilLine(b: Booking, now: number, t: TFunction): { text: string; tone: 'neutral' | 'warning' | 'danger' } | null {
  const mins = (ms: number) => durationMin(Math.max(1, Math.round(Math.abs(ms) / 60_000)));
  if (STORED_STATUSES.includes(b.status)) {
    const d = Date.parse(b.collect_by) - now;
    return d > 0 ? { text: t('hostToday.collectIn', { d: mins(d) }), tone: 'neutral' } : { text: t('hostToday.overdueBy', { d: mins(d) }), tone: 'danger' };
  }
  if (BEFORE_STATUSES.includes(b.status)) {
    const d = Date.parse(b.drop_at) - now;
    if (d > 60_000)
      return {
        text: t('hostToday.arrivesIn', { d: mins(d) }),
        tone: 'neutral',
      };
    if (d > -15 * 60_000) return { text: t('hostToday.arrivingNow'), tone: 'neutral' };
    return {
      text: t('hostToday.expectedAgo', { d: mins(d) }),
      tone: 'warning',
    };
  }
  return null;
}
