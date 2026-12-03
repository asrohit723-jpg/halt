// pickup_start: host scans the QR (or types the booking code) and enters the 6-digit pickup code.
// 3 wrong entries invalidate the code.
import { handler, HttpError, z, env } from '../_shared/http.ts';
import { addEvent, bookingForHost } from '../_shared/booking.ts';
import { hashPickupCode, timingSafeEqual } from '../_shared/logic/codes.ts';

const shape = {
  qr: z.string().max(200).optional(),
  code: z.string().max(12).optional(),
  pickup_code: z.string().regex(/^\d{6}$/),
};

Deno.serve(
  handler({ name: 'pickup_start', shape }, async ({ body, user, db }) => {
    const b = await bookingForHost(db, user.id, { qr: body.qr, code: body.code });
    if (!['checked_in', 'partially_released', 'overstay'].includes(b.status)) throw new HttpError(409, 'not_stored');
    const { data: pc } = await db
      .from('pickup_codes')
      .select('*')
      .eq('booking_id', b.id)
      .is('invalidated_at', null)
      .is('used_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!pc) throw new HttpError(409, 'no_active_code', 'There is no active pickup code. Ask the traveller to tap "New code".');
    const hash = await hashPickupCode(body.pickup_code, b.id, env('CODE_PEPPER'));
    if (!timingSafeEqual(hash, pc.code_hash)) {
      const attempts = pc.attempts + 1;
      const patch: Record<string, unknown> = { attempts };
      if (attempts >= 3) patch.invalidated_at = new Date().toISOString();
      await db.from('pickup_codes').update(patch).eq('id', pc.id);
      await addEvent(db, b.id, 'pickup_code_wrong', user.id, { attempts });
      if (attempts >= 3) throw new HttpError(403, 'code_locked', 'Code blocked after 3 wrong tries.');
      throw new HttpError(403, 'wrong_code', 'Wrong code.', { left: 3 - attempts });
    }
    await db.from('bookings').update({ release_verified_until: new Date(Date.now() + 30 * 60_000).toISOString() }).eq('id', b.id);
    await addEvent(db, b.id, 'pickup_verified', user.id, {});
    return { verified: true, booking_id: b.id };
  }),
);
