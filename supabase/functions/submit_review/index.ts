// submit_review: one review per released booking, only by the booker, never by the spot's owner.
// Updates the rating, the AI summary and the Featured badge.
import { handler, HttpError, z, cleanUserText } from '../_shared/http.ts';
import { addEvent, bookingForTraveller } from '../_shared/booking.ts';
import { summariseReviews } from '../_shared/reviews.ts';
import { REVIEW_TAGS } from '../_shared/logic/ranking.ts';

const shape = {
  booking_id: z.uuid(),
  stars: z.number().int().min(1).max(5),
  tags: z.array(z.enum(REVIEW_TAGS)).max(8).optional(),
  comment: z.string().max(1000).optional(),
  language: z.string().max(5).optional(),
};

Deno.serve(
  handler({ name: 'submit_review', shape }, async ({ body, user, db }) => {
    const b = await bookingForTraveller(db, user.id, body.booking_id);
    if (!['released', 'payment_failed'].includes(b.status) || !b.released_at) throw new HttpError(409, 'not_released', 'You can review after pickup.');
    if (b.spots.owner_id === user.id) throw new HttpError(403, 'own_spot', 'You cannot review your own spot.');
    const stay = b.checked_in_at ? Math.round((Date.parse(b.released_at) - Date.parse(b.checked_in_at)) / 60_000) : null;
    const ins = await db.from('reviews').insert({
      booking_id: b.id, spot_id: b.spot_id, author_id: user.id, stars: body.stars, tags: [...new Set(body.tags ?? [])],
      comment: cleanUserText(body.comment, 1000) || null, language: body.language ?? null, stay_minutes: stay,
    });
    if (ins.error) throw new HttpError(409, 'already_reviewed', 'You have already reviewed this booking.');
    await db.rpc('refresh_spot_rating', { p_spot: b.spot_id });
    const summary = await summariseReviews(db, b.spot_id).catch(() => null);
    await addEvent(db, b.id, 'reviewed', user.id, { stars: body.stars });
    const { data: spot } = await db.from('spots').select('rating_avg, rating_count, is_featured, ai_summary').eq('id', b.spot_id).single();
    return { ok: true, summary, spot };
  }),
);
