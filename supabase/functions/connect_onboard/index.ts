// connect_onboard: "Get paid with Stripe" for hosts. Creates the host's Stripe Express connected account
// (once) and returns a Stripe-hosted onboarding link, where the host adds their bank account and Stripe
// verifies who they are. Stripe sends them back to the app (Earnings) when they finish or leave.
import { handler, HttpError, z } from '../_shared/http.ts';
import { connectCountry, connectReturnUrl, PREFIX, stripe } from '../_shared/stripe.ts';

const shape = { return_url: z.string().max(300) };

Deno.serve(
  handler({ name: 'connect_onboard', shape }, async ({ body, user, db }) => {
    const { data: spots } = await db.from('spots').select('id, name').eq('owner_id', user.id).limit(1);
    if (!spots?.length) throw new HttpError(403, 'not_host', 'Add your spot first.');
    const { data: prof } = await db.from('profiles').select('name, stripe_account_id').eq('user_id', user.id).single();
    let account = prof?.stripe_account_id as string | null;
    if (!account) {
      const a = await stripe().accounts.create(
        {
          type: 'express',
          country: await connectCountry(),
          capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
          business_profile: {
            name: `${PREFIX}${spots[0].name}`.slice(0, 100),
            product_description: 'Luggage storage for travellers, booked through Halt',
            mcc: '4225', // public warehousing and storage
          },
          metadata: { app: 'halt', halt_user_id: user.id },
        },
        { idempotencyKey: `halt:connect:account:${user.id}` },
      );
      account = a.id;
      await db.from('profiles').update({ stripe_account_id: account }).eq('user_id', user.id);
    }
    const back = connectReturnUrl(body.return_url);
    const link = await stripe().accountLinks.create({ account, type: 'account_onboarding', refresh_url: back, return_url: back });
    return { url: link.url, account };
  }),
);
