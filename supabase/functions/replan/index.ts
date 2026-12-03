// replan: AI re-planning on request (running late, extend, host closed, or "Re-plan my trip").
import { handler, rateLimit, z } from '../_shared/http.ts';
import { bookingForTraveller } from '../_shared/booking.ts';
import { computeReplan } from '../_shared/replan.ts';

Deno.serve(
  handler(
    { name: 'replan', shape: { booking_id: z.uuid(), reason: z.enum(['rejected', 'late', 'extend', 'closed', 'manual']) }, mutating: false },
    async ({ body, user, db }) => {
      await rateLimit(db, `plan:${user.id}`, 10, 60);
      const b = await bookingForTraveller(db, user.id, body.booking_id);
      const suggestion = await computeReplan(db, b.id, body.reason);
      return { suggestion };
    },
  ),
);
