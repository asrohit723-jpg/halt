// delete_account: blocked while bags are stored or a payment is unpaid. Otherwise deletes the profile
// and photos, anonymises bookings and reviews, and removes the auth user.
import { handler, HttpError, z } from '../_shared/http.ts';
import { BUCKET } from '../_shared/photos.ts';

Deno.serve(
  handler({ name: 'delete_account', shape: { confirm: z.literal(true).optional() } }, async ({ user, db }) => {
    const { data: prof } = await db.from('profiles').select('blocked_reason').eq('user_id', user.id).maybeSingle();
    const { data: active } = await db
      .from('bookings')
      .select('id, status')
      .eq('traveller_id', user.id)
      .in('status', ['checked_in', 'partially_released', 'overstay', 'payment_failed']);
    if (prof?.blocked_reason || active?.length) throw new HttpError(409, 'blocked', 'Collect your bags and settle any unpaid charge first.');
    const { data: spots } = await db.from('spots').select('id').eq('owner_id', user.id);
    const spotIds = (spots ?? []).map((s) => s.id);
    if (spotIds.length) {
      const { data: hosted } = await db
        .from('bookings')
        .select('id')
        .in('spot_id', spotIds)
        .in('status', ['reserved', 'confirmed', 'checked_in', 'partially_released', 'overstay']);
      if (hosted?.length) throw new HttpError(409, 'blocked', 'Your spot has active bookings. Finish or move them first.');
      await db.from('spots').update({ status: 'suspended' }).in('id', spotIds);
    }
    // Cancel any open reservations (holds are released by the scheduler).
    await db.from('bookings').update({ status: 'cancelled' }).eq('traveller_id', user.id).in('status', ['pending_payment', 'reserved', 'confirmed']);

    const { data: mine } = await db.from('bookings').select('id').eq('traveller_id', user.id);
    const ids = (mine ?? []).map((b) => b.id);
    if (ids.length) {
      const { data: bags } = await db.from('bags').select('checkin_photo, pickup_photo').in('booking_id', ids);
      const { data: reps } = await db.from('reports').select('photos').in('booking_id', ids);
      const paths = [...(bags ?? []).flatMap((g) => [g.checkin_photo, g.pickup_photo]), ...(reps ?? []).flatMap((r) => r.photos as string[])].filter(Boolean) as string[];
      for (let i = 0; i < paths.length; i += 100) await db.storage.from(BUCKET).remove(paths.slice(i, i + 100));
      await db.from('bags').update({ checkin_photo: null, pickup_photo: null }).in('booking_id', ids);
      await db.from('booking_private').delete().in('booking_id', ids);
      await db.from('bookings').update({ traveller_first_name: null, collector_name: null }).in('id', ids);
    }
    await db.from('reviews').update({ comment: null }).eq('author_id', user.id);
    // Deleting the auth user cascades the profile and sets traveller_id / author_id to null elsewhere.
    const { error } = await db.auth.admin.deleteUser(user.id);
    if (error) throw new HttpError(500, 'delete_failed', error.message);
    return { deleted: true };
  }),
);
