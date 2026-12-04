// checkin_scan: verifies the booking QR (HMAC) or typed booking code and that the host owns the spot.
// Used for both check-in and release.
import { handler, HttpError, z } from '../_shared/http.ts';
import { bookingForHost } from '../_shared/booking.ts';
import { signedUrls } from '../_shared/photos.ts';

const shape = {
  qr: z.string().max(200).optional(),
  code: z.string().max(12).optional(),
  purpose: z.enum(['checkin', 'release']),
};

Deno.serve(
  handler({ name: 'checkin_scan', shape, mutating: false }, async ({ body, user, db }) => {
    const b = await bookingForHost(db, user.id, { qr: body.qr, code: body.code });
    const checkinOk = ['reserved', 'confirmed', 'checked_in'].includes(b.status) && !b.checkin_completed_at;
    const releaseOk = ['checked_in', 'partially_released', 'overstay'].includes(b.status);
    if (body.purpose === 'checkin' && !checkinOk) {
      if (releaseOk) throw new HttpError(409, 'already_checked_in', 'These bags are already stored. Use release at pickup.');
      throw new HttpError(409, 'not_active', `This booking is ${b.status}.`);
    }
    if (body.purpose === 'release' && !releaseOk) throw new HttpError(409, 'not_stored', 'No bags are stored for this booking.');
    const { data: bags } = await db.from('bags').select('id, position, tag_code, description, checkin_photo, pickup_photo, released_at, ai_check').eq('booking_id', b.id).order('position');
    const urls = await signedUrls(db, (bags ?? []).flatMap((g) => [g.checkin_photo, g.pickup_photo]));
    return {
      booking: {
        id: b.id,
        booking_code: b.booking_code,
        first_name: b.traveller_first_name,
        collector_name: b.collector_name,
        bag_count: b.bag_count,
        pending_bag_count: b.pending_bag_count,
        status: b.status,
        collect_by: b.collect_by,
        drop_at: b.drop_at,
        release_verified: !!b.release_verified_until && Date.parse(b.release_verified_until) > Date.now(),
        timezone: b.spots.timezone,
        spot_id: b.spots.id,
        spot_name: b.spots.name,
      },
      bags: (bags ?? []).map((g) => ({
        ...g,
        checkin_url: g.checkin_photo ? urls[g.checkin_photo] ?? null : null,
        pickup_url: g.pickup_photo ? urls[g.pickup_photo] ?? null : null,
      })),
    };
  }),
);
