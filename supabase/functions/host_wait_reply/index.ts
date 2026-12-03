// host_wait_reply: "I'll wait until X" or "I can't wait" in one tap.
import { handler, HttpError, must, z } from '../_shared/http.ts';
import { addEvent } from '../_shared/booking.ts';

const shape = { booking_id: z.uuid(), reply: z.enum(['wait', 'cant_wait']), until: z.iso.datetime({ offset: true }).optional() };

Deno.serve(
  handler({ name: 'host_wait_reply', shape }, async ({ body, user, db }) => {
    const b = must(await db.from('bookings').select('*, spots!bookings_spot_id_fkey(owner_id)').eq('id', body.booking_id).maybeSingle()) as any;
    if (!b || b.spots.owner_id !== user.id) throw new HttpError(404, 'not_found');
    if (!b.late_eta) throw new HttpError(409, 'not_late');
    if (body.reply === 'wait') {
      const until = body.until ? Date.parse(body.until) : Date.parse(b.late_eta) + 15 * 60_000;
      await db
        .from('bookings')
        .update({ host_wait_reply: 'wait', host_wait_until: new Date(until).toISOString(), handover_until: new Date(until).toISOString() })
        .eq('id', b.id);
      await addEvent(db, b.id, 'host_wait', user.id, { reply: 'wait', until: new Date(until).toISOString() });
      return { reply: 'wait', until: new Date(until).toISOString() };
    }
    await db.from('bookings').update({ host_wait_reply: 'cant_wait', host_wait_until: null }).eq('id', b.id);
    await addEvent(db, b.id, 'host_wait', user.id, { reply: 'cant_wait' });
    return { reply: 'cant_wait' };
  }),
);
