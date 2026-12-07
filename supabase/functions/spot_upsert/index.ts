// spot_upsert: create (pending until approved by the Halt team) or edit a spot.
// Closing today or shortening hours while bags are inside or bookings are arriving needs a
// handover time, or (for bookings not yet checked in) moving them to another spot via AI re-planning.
import { handler, HttpError, must, rateLimit, z, cleanUserText } from '../_shared/http.ts';
import { addEvent, getMarket, transition } from '../_shared/booking.ts';
import { marketFor, reverseCity } from '../_shared/maps.ts';
import { decodePhoto, signedUrls, uploadPhoto } from '../_shared/photos.ts';
import { computeReplan } from '../_shared/replan.ts';
import { approximate } from '../_shared/logic/geo.ts';
import { isOpenThroughout, type HoursRow } from '../_shared/logic/hours.ts';
import { localDateString } from '../_shared/logic/ranking.ts';

const Hours = z.object({ weekday: z.number().int().min(0).max(6), opens: z.string().regex(/^\d{2}:\d{2}$/), closes: z.string().regex(/^\d{2}:\d{2}$/) });

const shape = {
  spot_id: z.uuid().optional(),
  name: z.string().min(1).max(60).optional(),
  type: z.enum(['cafe', 'restaurant', 'hotel', 'shop', 'other']).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  address: z.string().min(3).max(200).optional(),
  landmark: z.string().max(80).nullable().optional(),
  hours: z.array(Hours).max(21).optional(),
  is_24h: z.boolean().optional(),
  capacity: z.number().int().min(1).max(500).optional(),
  phone: z.string().regex(/^\+[1-9]\d{6,14}$/).optional(),
  offer_text: z.string().max(80).nullable().optional(),
  storefront_photo: z.string().max(3_000_000).optional(),
  storage_photo: z.string().max(3_000_000).optional(),
  closed_today: z.boolean().optional(),
  handover_until: z.iso.datetime({ offset: true }).optional(),
  move_bookings: z.boolean().optional(),
  /** The host's own price for the first block, per bag, in minor units. Null goes back to the market price. */
  price_first_block: z.number().int().positive().nullable().optional(),
};

/** Hosts price their own spot, within half to three times the market price, so nobody is shocked. */
async function checkedPrice(db: Parameters<typeof getMarket>[0], market: string, price: number | null | undefined) {
  if (price == null) return price;
  const m = await getMarket(db, market);
  const min = Math.ceil(m.first_block_price / 2);
  const max = m.first_block_price * 3;
  if (price < min || price > max) throw new HttpError(400, 'price_out_of_range', `Price must be between ${min} and ${max}.`, { min, max });
  return price;
}

Deno.serve(
  handler({ name: 'spot_upsert', shape }, async ({ body, user, db }) => {
    if (body.offer_text && /https?:|www\.|\.[a-z]{2,4}\//i.test(body.offer_text)) throw new HttpError(400, 'offer_has_link', 'Offers cannot contain links.');

    // ------------------------------------------------ create
    if (!body.spot_id) {
      for (const k of ['name', 'type', 'lat', 'lng', 'address', 'capacity', 'phone'] as const) {
        if (body[k] === undefined) throw new HttpError(400, 'invalid_input', `${k} is required`);
      }
      if (!body.is_24h && !body.hours?.length) throw new HttpError(400, 'invalid_input', 'hours are required');
      // A host may run several places; a few new listings a day is plenty and still stops spam.
      await rateLimit(db, `spot_create:${user.id}`, 5, 86_400);
      const mk = marketFor({ lat: body.lat!, lng: body.lng! });
      const approx = approximate({ lat: body.lat!, lng: body.lng! }, Math.floor(Math.random() * 7));
      const city = await reverseCity({ lat: body.lat!, lng: body.lng! });
      const spot = must(
        await db
          .from('spots')
          .insert({
            owner_id: user.id, market_code: mk.code, name: cleanUserText(body.name, 60), type: body.type, lat_approx: approx.lat, lng_approx: approx.lng,
            landmark: cleanUserText(body.landmark, 80) || null, timezone: mk.tz, capacity: body.capacity, status: 'pending', city,
            offer_text: cleanUserText(body.offer_text, 80) || null, is_24h: !!body.is_24h,
            price_first_block: (await checkedPrice(db, mk.code, body.price_first_block)) ?? null,
          })
          .select('*')
          .single(),
      ) as any;
      await db.from('spot_private').insert({ spot_id: spot.id, address: cleanUserText(body.address, 200), lat: body.lat, lng: body.lng, phone: body.phone });
      const hours = body.is_24h ? [0, 1, 2, 3, 4, 5, 6].map((w) => ({ weekday: w, opens: '00:00', closes: '24:00' })) : body.hours!;
      await db.from('spot_hours').insert(hours.map((h) => ({ ...h, spot_id: spot.id })));
      const patch: Record<string, string> = {};
      if (body.storefront_photo) patch.storefront_photo = await uploadPhoto(db, `spots/${spot.id}/storefront.jpg`, decodePhoto(body.storefront_photo));
      if (body.storage_photo) {
        const p = await uploadPhoto(db, `spots/${spot.id}/storage.jpg`, decodePhoto(body.storage_photo));
        await db.from('spot_private').update({ storage_photo: p }).eq('spot_id', spot.id);
      }
      if (patch.storefront_photo) await db.from('spots').update(patch).eq('id', spot.id);
      await db.from('profiles').update({ last_mode: 'host' }).eq('user_id', user.id);
      return { spot_id: spot.id, status: 'pending' };
    }

    // ------------------------------------------------ edit
    const spot = must(await db.from('spots').select('*, spot_hours(weekday, opens, closes)').eq('id', body.spot_id).maybeSingle()) as any;
    if (!spot || spot.owner_id !== user.id) throw new HttpError(404, 'not_found');
    const today = localDateString(Date.now(), spot.timezone);

    const closing = body.closed_today === true || body.hours !== undefined || body.is_24h === false;
    if (closing) {
      const newHours: HoursRow[] = body.is_24h ? [] : (body.hours ?? spot.spot_hours);
      const is24 = body.is_24h ?? spot.is_24h;
      const { data: active } = await db
        .from('bookings')
        .select('id, status, collect_by, drop_at, handover_until, bag_count, traveller_id')
        .eq('spot_id', spot.id)
        .in('status', ['reserved', 'confirmed', 'checked_in', 'partially_released', 'overstay']);
      const affected = (active ?? []).filter((b) => {
        const end = Math.max(Date.parse(b.collect_by), Date.now());
        if (body.closed_today && localDateString(Date.parse(b.drop_at), spot.timezone) <= today) return true;
        return !isOpenThroughout(newHours, spot.timezone, Math.max(Date.now(), Date.parse(b.drop_at)), end, is24);
      });
      const inside = affected.filter((b) => ['checked_in', 'partially_released', 'overstay'].includes(b.status));
      const arriving = affected.filter((b) => ['reserved', 'confirmed'].includes(b.status));
      if (affected.length && !body.handover_until && !body.move_bookings) {
        throw new HttpError(409, 'active_bookings', 'You have bags inside or bookings arriving.', {
          bags_inside: inside.reduce((a, b) => a + b.bag_count, 0),
          bookings_arriving: arriving.length,
        });
      }
      if (inside.length && !body.handover_until) {
        throw new HttpError(409, 'cant_close', 'A spot with bags inside cannot close until they are collected or a handover time is set.', {
          bags_inside: inside.reduce((a, b) => a + b.bag_count, 0),
        });
      }
      if (body.handover_until) {
        const ids = (body.move_bookings ? inside : affected).map((b) => b.id);
        if (ids.length) await db.from('bookings').update({ handover_until: body.handover_until }).in('id', ids);
        for (const id of ids) await addEvent(db, id, 'handover_set', user.id, { until: body.handover_until });
      }
      if (body.move_bookings) {
        for (const b of arriving) {
          await transition(db, b.id, 'rejected');
          await db.from('bookings').update({ host_response: 'rejected' }).eq('id', b.id);
          await addEvent(db, b.id, 'rejected', user.id, { reason: 'host_closed' });
          await computeReplan(db, b.id, 'closed').catch(() => null);
        }
      }
    }

    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) patch.name = cleanUserText(body.name, 60);
    if (body.type !== undefined) patch.type = body.type;
    if (body.landmark !== undefined) patch.landmark = cleanUserText(body.landmark, 80) || null;
    if (body.capacity !== undefined) patch.capacity = body.capacity;
    if (body.offer_text !== undefined) patch.offer_text = cleanUserText(body.offer_text, 80) || null;
    if (body.is_24h !== undefined) patch.is_24h = body.is_24h;
    if (body.price_first_block !== undefined) patch.price_first_block = await checkedPrice(db, spot.market_code, body.price_first_block);
    if (body.closed_today !== undefined) patch.closed_today_date = body.closed_today ? today : null;
    if (body.lat !== undefined && body.lng !== undefined) {
      const a = approximate({ lat: body.lat, lng: body.lng }, 3);
      patch.lat_approx = a.lat;
      patch.lng_approx = a.lng;
      const city = await reverseCity({ lat: body.lat, lng: body.lng });
      if (city) patch.city = city;
    }
    if (body.storefront_photo) patch.storefront_photo = await uploadPhoto(db, `spots/${spot.id}/storefront.jpg`, decodePhoto(body.storefront_photo));
    if (Object.keys(patch).length) must(await db.from('spots').update(patch).eq('id', spot.id).select('id'));
    const priv: Record<string, unknown> = {};
    if (body.address !== undefined) priv.address = cleanUserText(body.address, 200);
    if (body.phone !== undefined) priv.phone = body.phone;
    if (body.lat !== undefined && body.lng !== undefined) {
      priv.lat = body.lat;
      priv.lng = body.lng;
    }
    if (body.storage_photo) priv.storage_photo = await uploadPhoto(db, `spots/${spot.id}/storage.jpg`, decodePhoto(body.storage_photo));
    if (Object.keys(priv).length) await db.from('spot_private').update(priv).eq('spot_id', spot.id);
    if (body.hours !== undefined || body.is_24h === true) {
      const hours = body.is_24h ? [0, 1, 2, 3, 4, 5, 6].map((w) => ({ weekday: w, opens: '00:00', closes: '24:00' })) : body.hours!;
      await db.from('spot_hours').delete().eq('spot_id', spot.id);
      await db.from('spot_hours').insert(hours.map((h) => ({ ...h, spot_id: spot.id })));
    }
    // Each booking keeps its closes_at_snapshot, so this change never breaks an active booking.
    // Search results are cached for up to an hour; a store's change (hours, price, closed today…) must
    // show to travellers at once, so drop the cache. It is small and rebuilds on the next search.
    await db.from('plan_cache').delete().gt('expires_at', '1970-01-01');
    const fresh = must(await db.from('spots').select('*, spot_hours(weekday, opens, closes), spot_private(*)').eq('id', spot.id).single()) as any;
    const urls = await signedUrls(db, [fresh.storefront_photo, fresh.spot_private?.storage_photo]);
    return { spot: fresh, urls };
  }),
);
