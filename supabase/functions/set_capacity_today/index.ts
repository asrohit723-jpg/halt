// set_capacity_today: "We're full" (hides the spot for new bookings today) and "In use outside Halt".
import { handler, HttpError, must, z } from '../_shared/http.ts';
import { localDateString } from '../_shared/logic/ranking.ts';

const shape = { spot_id: z.uuid(), full: z.boolean().optional(), held_outside: z.number().int().min(0).max(500).optional() };

Deno.serve(
  handler({ name: 'set_capacity_today', shape }, async ({ body, user, db }) => {
    const s = must(await db.from('spots').select('id, owner_id, timezone, capacity').eq('id', body.spot_id).maybeSingle()) as any;
    if (!s || s.owner_id !== user.id) throw new HttpError(404, 'not_found');
    const today = localDateString(Date.now(), s.timezone);
    const patch: Record<string, unknown> = {};
    if (body.full !== undefined) patch.full_today_date = body.full ? today : null;
    if (body.held_outside !== undefined) {
      patch.held_outside_halt = Math.min(body.held_outside, s.capacity);
      patch.held_outside_date = today;
    }
    if (!Object.keys(patch).length) throw new HttpError(400, 'invalid_input', 'Nothing to change.');
    const out = must(await db.from('spots').update(patch).eq('id', s.id).select('full_today_date, held_outside_halt, held_outside_date').single());
    await db.from('plan_cache').delete().gt('expires_at', '1970-01-01'); // "We're full" shows to travellers at once
    return out;
  }),
);
