// issue_pickup_code: creates the 6-digit pickup code after check-in and returns it once to the booker.
// Only a peppered hash is stored. Not request_id-logged on purpose, so the plaintext is never stored.
// "New code" is limited to 3 per hour; after that the booking is flagged and only the ID-check fallback works.
import { handler, HttpError, z } from '../_shared/http.ts';
import { addEvent, bookingForTraveller } from '../_shared/booking.ts';
import { env } from '../_shared/http.ts';
import { generatePickupCode, hashPickupCode } from '../_shared/logic/codes.ts';

Deno.serve(
  handler({ name: 'issue_pickup_code', shape: { booking_id: z.uuid() }, mutating: false }, async ({ body, user, db }) => {
    const b = await bookingForTraveller(db, user.id, body.booking_id);
    if (!['checked_in', 'partially_released', 'overstay'].includes(b.status)) throw new HttpError(409, 'not_stored', 'Your bags are not stored yet.');
    const since = new Date(Date.now() - 3_600_000).toISOString();
    const { count } = await db.from('pickup_codes').select('id', { count: 'exact', head: true }).eq('booking_id', b.id).gt('created_at', since);
    if ((count ?? 0) >= 4) {
      await db.from('bookings').update({ flagged: true, flag_reason: 'too_many_codes' }).eq('id', b.id);
      await addEvent(db, b.id, 'flagged', user.id, { reason: 'too_many_codes' });
      throw new HttpError(429, 'too_many_codes', 'Too many new codes. The host can release your bags after checking your photo ID.');
    }
    await db.from('pickup_codes').update({ invalidated_at: new Date().toISOString() }).eq('booking_id', b.id).is('invalidated_at', null).is('used_at', null);
    const code = generatePickupCode();
    const hash = await hashPickupCode(code, b.id, env('CODE_PEPPER'));
    await db.from('pickup_codes').insert({ booking_id: b.id, code_hash: hash, expires_at: new Date(Date.now() + 72 * 3_600_000).toISOString() });
    await addEvent(db, b.id, 'pickup_code_issued', user.id, {});
    return { code };
  }),
);
