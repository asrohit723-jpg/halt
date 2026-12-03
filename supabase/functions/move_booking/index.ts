// move_booking: moves a booking (and its hold) to another spot. No second payment.
import { handler, HttpError, z } from '../_shared/http.ts';
import { bookingForTraveller } from '../_shared/booking.ts';
import { computeCollectBy, type Transport } from '../_shared/logic/collectBy.ts';
import { getMarket } from '../_shared/booking.ts';
import { travelMinutes } from '../_shared/maps.ts';

Deno.serve(
  handler({ name: 'move_booking', shape: { booking_id: z.uuid(), spot_id: z.uuid() } }, async ({ body, user, db }) => {
    const b = await bookingForTraveller(db, user.id, body.booking_id);
    if (!['reserved', 'confirmed', 'rejected'].includes(b.status)) throw new HttpError(409, 'not_movable');
    const { data: spot } = await db.from('spots').select('id, lat_approx, lng_approx, market_code').eq('id', body.spot_id).maybeSingle();
    if (!spot) throw new HttpError(404, 'not_found');
    const { data: priv } = await db.from('booking_private').select('plan_context').eq('booking_id', b.id).maybeSingle();
    const pc = (priv?.plan_context ?? {}) as any;
    let collect = Date.parse(b.collect_by);
    if (pc.departure && pc.departure_at) {
      const m = await getMarket(db, spot.market_code);
      const [mins] = await travelMinutes([{ lat: spot.lat_approx, lng: spot.lng_approx }], pc.departure);
      collect = computeCollectBy(Date.parse(pc.departure_at), (pc.transport ?? 'other') as Transport, mins, m.transport_buffers, m.safety_margin_min).collectBy;
    }
    const { data, error } = await db.rpc('move_booking_to', { p_booking: b.id, p_spot: body.spot_id, p_collect: new Date(collect).toISOString(), p_slack_min: 30 });
    if (error) {
      const code = /HALT:([a-z_]+)/.exec(error.message)?.[1] ?? 'move_failed';
      throw new HttpError(409, code, 'That spot is no longer available. Try re-planning again.');
    }
    if (pc.suggestion) {
      delete pc.suggestion;
      await db.from('booking_private').update({ plan_context: pc }).eq('booking_id', b.id);
    }
    return { status: (data as any).status, spot_id: body.spot_id, collect_by: new Date(collect).toISOString() };
  }),
);
