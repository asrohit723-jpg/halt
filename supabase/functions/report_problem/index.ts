// report_problem: within 24 hours of the last release. Creates a report, flags the booking and keeps
// the host's payout on hold until the Halt team resolves it (POLICIES.md).
import { handler, HttpError, z, cleanUserText } from '../_shared/http.ts';
import { addEvent, bookingForTraveller } from '../_shared/booking.ts';
import { decodePhoto, uploadPhoto } from '../_shared/photos.ts';

const shape = {
  booking_id: z.uuid(),
  type: z.enum(['damaged', 'missing_item', 'wrong_bag', 'host_behaviour', 'other']),
  description: z.string().min(3).max(2000),
  photos: z.array(z.string().max(3_000_000)).max(3).optional(),
};

Deno.serve(
  handler({ name: 'report_problem', shape }, async ({ body, user, db }) => {
    const b = await bookingForTraveller(db, user.id, body.booking_id);
    if (!b.released_at || Date.now() - Date.parse(b.released_at) > 24 * 3_600_000) {
      throw new HttpError(409, 'window_closed', 'Problems must be reported within 24 hours of pickup.');
    }
    const reportId = crypto.randomUUID();
    const paths: string[] = [];
    for (const [i, p] of (body.photos ?? []).entries()) {
      const photo = decodePhoto(p);
      paths.push(await uploadPhoto(db, `reports/${b.id}/${reportId}-${i}.${photo.mime === 'image/png' ? 'png' : 'jpg'}`, photo));
    }
    const ins = await db.from('reports').insert({
      id: reportId, booking_id: b.id, reporter_id: user.id, type: body.type, description: cleanUserText(body.description, 2000), photos: paths,
    });
    if (ins.error) throw new HttpError(500, 'report_failed');
    await db.from('bookings').update({ flagged: true, flag_reason: 'report', flag_clears_at: null }).eq('id', b.id);
    await db.from('ledger_entries').update({ status: 'on_hold', available_at: null }).eq('booking_id', b.id).neq('status', 'paid');
    await addEvent(db, b.id, 'reported', user.id, { type: body.type });
    return { report_id: reportId };
  }),
);
