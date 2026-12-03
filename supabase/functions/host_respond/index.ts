// host_respond: accept or reject in one tap. A reject triggers AI re-planning for the traveller.
import { handler, HttpError, must, z } from '../_shared/http.ts';
import { addEvent, transition } from '../_shared/booking.ts';
import { computeReplan } from '../_shared/replan.ts';

Deno.serve(
  handler(
    { name: 'host_respond', shape: { booking_id: z.uuid(), action: z.enum(['accept', 'reject']) } },
    async ({ body, user, db }) => {
      const b = must(await db.from('bookings').select('*, spots!bookings_spot_id_fkey(owner_id)').eq('id', body.booking_id).maybeSingle()) as any;
      if (!b || b.spots.owner_id !== user.id) throw new HttpError(404, 'not_found');
      if (body.action === 'accept') {
        if (b.status === 'confirmed') return { status: 'confirmed' };
        if (b.status !== 'reserved') throw new HttpError(409, 'not_pending');
        await transition(db, b.id, 'confirmed');
        await db.from('bookings').update({ host_response: 'accepted' }).eq('id', b.id);
        await addEvent(db, b.id, 'accepted', user.id, {});
        return { status: 'confirmed' };
      }
      if (!['reserved', 'confirmed'].includes(b.status)) throw new HttpError(409, 'not_pending');
      await transition(db, b.id, 'rejected');
      await db.from('bookings').update({ host_response: 'rejected' }).eq('id', b.id);
      await addEvent(db, b.id, 'rejected', user.id, {});
      // The hold stays so the traveller can move with one tap; the scheduler cancels it if they don't.
      const suggestion = await computeReplan(db, b.id, 'rejected').catch(() => null);
      return { status: 'rejected', suggestion: !!suggestion };
    },
  ),
);
