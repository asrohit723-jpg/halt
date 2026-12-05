// release_bag: releases one bag after a verified pickup code (or a logged ID check) and a
// photo of the bag going out (kept next to the drop-off photo). On the last bag the payment is captured.
import { handler, HttpError, must, z } from '../_shared/http.ts';
import { addEvent, bagPrice, billingStart, getSpotMarket, settleBooking, transition } from '../_shared/booking.ts';
import { decodePhoto, signedUrls, uploadPhoto } from '../_shared/photos.ts';

const shape = {
  booking_id: z.uuid(),
  bag_id: z.uuid(),
  tag_code: z.string().max(12).optional(), // only from older app versions that used bag tags
  photo: z.string().max(3_000_000),
};

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9-]/g, '').replace(/^HT(?!-)/, 'HT-');

Deno.serve(
  handler({ name: 'release_bag', shape }, async ({ body, user, db }) => {
    const b = must(await db.from('bookings').select('*, spots!bookings_spot_id_fkey(owner_id)').eq('id', body.booking_id).maybeSingle()) as any;
    if (!b || b.spots.owner_id !== user.id) throw new HttpError(404, 'not_found');
    if (!['checked_in', 'partially_released', 'overstay'].includes(b.status)) throw new HttpError(409, 'not_stored');
    if (!b.release_verified_until || Date.parse(b.release_verified_until) < Date.now()) {
      throw new HttpError(403, 'not_verified', 'Enter the pickup code (or check the ID) first.');
    }
    const bag = must(await db.from('bags').select('*').eq('id', body.bag_id).eq('booking_id', b.id).maybeSingle()) as any;
    if (!bag) throw new HttpError(404, 'bag_not_found');
    if (bag.released_at) {
      // A retry after a failed settlement: every bag is out but the booking was never settled.
      const { data: left } = await db.from('bags').select('id').eq('booking_id', b.id).is('released_at', null);
      if (!left?.length) {
        const receipt = await settleBooking(db, b.id, user.id);
        await addEvent(db, b.id, 'released', user.id, { total: receipt.total, retry: true });
        return { already_released: true, bag_id: bag.id, receipt };
      }
      return { already_released: true, bag_id: bag.id };
    }
    if (body.tag_code && bag.tag_code && norm(body.tag_code) !== bag.tag_code) {
      throw new HttpError(409, 'tag_mismatch', `This tag does not belong to bag ${bag.position}. Expected ${bag.tag_code}.`);
    }

    const photo = decodePhoto(body.photo);
    const path = `bags/${b.id}/${bag.position}-out.${photo.mime === 'image/png' ? 'png' : 'jpg'}`;
    await uploadPhoto(db, path, photo);

    const now = Date.now();
    const m = await getSpotMarket(db, b.market_code, b.spot_id);
    // Billed from the booked drop-off time when the traveller came late (the space was held for them),
    // from check-in when they came early.
    const amount = bagPrice(m, billingStart(bag.checked_in_at, b.drop_at), now);
    await db
      .from('bags')
      .update({
        released_at: new Date(now).toISOString(),
        amount,
        pickup_photo: path,
      })
      .eq('id', bag.id);
    if (bag.tag_code) await db.from('tags').update({ used_by_bag_id: null }).eq('code', bag.tag_code).eq('used_by_bag_id', bag.id); // tag can be reused
    await addEvent(db, b.id, 'bag_released', user.id, { position: bag.position, tag: bag.tag_code, amount }, bag.id);

    const { data: rest } = await db.from('bags').select('id').eq('booking_id', b.id).is('released_at', null);
    const remaining = rest?.length ?? 0;
    let receipt = null;
    if (remaining === 0) {
      await db.from('pickup_codes').update({ used_at: new Date().toISOString() }).eq('booking_id', b.id).is('used_at', null);
      receipt = await settleBooking(db, b.id, user.id);
      await addEvent(db, b.id, 'released', user.id, { total: receipt.total });
    } else if (b.status === 'checked_in') {
      await transition(db, b.id, 'partially_released');
    }

    const urls = await signedUrls(db, [bag.checkin_photo, path]);
    return {
      bag: { id: bag.id, position: bag.position, amount, checkin_url: urls[bag.checkin_photo] ?? null, pickup_url: urls[path] ?? null },
      remaining,
      receipt,
    };
  }),
);
