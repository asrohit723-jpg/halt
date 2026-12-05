// check_bag: one bag at drop-off: a photo of it, numbered Bag 1, Bag 2… in the booking. No tags are needed;
// a tag code is still accepted (and checked) from older app versions.
// Metering starts at the first linked bag.
import { handler, HttpError, must, z } from '../_shared/http.ts';
import { addEvent, transition } from '../_shared/booking.ts';
import { decodePhoto, uploadPhoto, BUCKET } from '../_shared/photos.ts';
import { isTagCode } from '../_shared/logic/codes.ts';

const shape = {
  booking_id: z.uuid(),
  photo: z.string().max(3_000_000),
  tag_code: z.string().max(12).nullable().optional(), // read from the tag's QR by the camera
  typed_code: z.string().max(12).nullable().optional(), // manual fallback
};

const norm = (s?: string | null) => (s ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '').replace(/^HT(?!-)/, 'HT-');

Deno.serve(
  handler({ name: 'check_bag', shape }, async ({ body, user, db }) => {
    const b = must(await db.from('bookings').select('*, spots!bookings_spot_id_fkey(owner_id)').eq('id', body.booking_id).maybeSingle()) as any;
    if (!b || b.spots.owner_id !== user.id) throw new HttpError(404, 'not_found');
    if (!['reserved', 'confirmed', 'checked_in'].includes(b.status) || b.checkin_completed_at) throw new HttpError(409, 'not_checking_in');
    const { count } = await db.from('bags').select('id', { count: 'exact', head: true }).eq('booking_id', b.id);
    const position = (count ?? 0) + 1;
    const allowed = Math.max(b.bag_count, b.pending_bag_count ?? 0);
    if (position > allowed) throw new HttpError(409, 'too_many_bags', 'All booked bags are linked. Use "More bags than booked".');

    const photo = decodePhoto(body.photo);
    const expected = norm(body.tag_code) || norm(body.typed_code) || null;

    const tag = expected;
    if (tag) {
      if (!isTagCode(tag)) throw new HttpError(400, 'tag_unreadable', 'Could not read the tag. Type the code printed on it.');
      const { data: tagRow } = await db.from('tags').select('code, used_by_bag_id').eq('code', tag).maybeSingle();
      if (!tagRow) throw new HttpError(400, 'unknown_tag', 'This is not a Halt tag code.');
      if (tagRow.used_by_bag_id) throw new HttpError(409, 'tag_in_use', 'This tag is already on another bag. Use a new tag.');
    }

    const path = `bags/${b.id}/${position}-in.${photo.mime === 'image/png' ? 'png' : 'jpg'}`;
    await uploadPhoto(db, path, photo);
    const now = new Date().toISOString();
    const bagId = crypto.randomUUID();
    const ins = await db.from('bags').insert({
      id: bagId, booking_id: b.id, position, tag_code: tag, description: null,
      checkin_photo: path, checked_in_at: now,
    });
    if (ins.error) {
      await db.storage.from(BUCKET).remove([path]);
      throw new HttpError(409, 'bag_conflict', 'This bag was just linked. Refresh and try again.');
    }
    if (tag) {
      const claim = await db.from('tags').update({ used_by_bag_id: bagId }).eq('code', tag).is('used_by_bag_id', null).select('code');
      if (!claim.data?.length) {
        await db.from('bags').delete().eq('id', bagId);
        throw new HttpError(409, 'tag_in_use', 'This tag is already on another bag. Use a new tag.');
      }
    }
    if (b.status !== 'checked_in') {
      await transition(db, b.id, 'checked_in');
      await db.from('bookings').update({ checked_in_at: now }).eq('id', b.id);
    }
    await db.from('bookings').update({ last_activity_at: now }).eq('id', b.id);
    await addEvent(db, b.id, 'bag_linked', user.id, { position, tag }, bagId);
    return {
      bag: { id: bagId, position, tag_code: tag, description: null },
      linked: position,
      total: b.bag_count,
    };
  }),
);
