// my_spot: the host's spot with private data and signed photo URLs.
import { handler, z } from '../_shared/http.ts';
import { signedUrls } from '../_shared/photos.ts';

Deno.serve(
  handler({ name: 'my_spot', shape: { spot_id: z.uuid().optional() }, mutating: false }, async ({ body, user, db }) => {
    let q = db.from('spots').select('*, spot_hours(weekday, opens, closes), spot_private(*)').eq('owner_id', user.id);
    if (body.spot_id) q = q.eq('id', body.spot_id);
    const { data } = await q.order('created_at').limit(1).maybeSingle();
    if (!data) return { spot: null };
    const priv = Array.isArray(data.spot_private) ? data.spot_private[0] : data.spot_private;
    const urls = await signedUrls(db, [data.storefront_photo, priv?.storage_photo]);
    return { spot: { ...data, spot_private: priv }, urls };
  }),
);
