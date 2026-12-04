// team_create: Halt for Teams. Creates the company's team (pending) and a Stripe Customer for it, then
// starts Stripe Checkout in subscription mode with the metered US$0.50 per bag-hour price. The card is
// saved; usage is billed in arrears on a monthly invoice. The webhook makes the team active.
import { cleanUserText, env, handler, HttpError, rateLimit, z } from '../_shared/http.ts';
import { PREFIX, returnPageUrl, safeAppReturn, stripe } from '../_shared/stripe.ts';
import { inviteCode, memberTeam } from '../_shared/teams.ts';

const shape = { name: z.string().trim().min(2).max(80), return_base: z.string().max(300) };

Deno.serve(
  handler({ name: 'team_create', shape }, async ({ body, user, db, ip }) => {
    await rateLimit(db, `pay:${user.id}`, 3, 60);
    await rateLimit(db, `pay-ip:${ip}`, 10, 3600);
    const priceId = env('STRIPE_TEAMS_PRICE_ID');
    const name = cleanUserText(body.name, 80);
    if (name.length < 2) throw new HttpError(400, 'bad_name');
    const returnBase = safeAppReturn(body.return_base);

    // One team per person. An admin may retry Checkout for their own team while it is still pending.
    let team = await memberTeam(db, user.id);
    if (team && !(team.admin_user_id === user.id && team.status === 'pending')) {
      throw new HttpError(409, 'already_in_team', 'You are already in a company account.');
    }
    if (team) {
      await db.from('teams').update({ name }).eq('id', team.id);
    } else {
      for (let i = 0; i < 5 && !team; i++) {
        const { data, error } = await db
          .from('teams')
          .insert({ name, admin_user_id: user.id, invite_code: inviteCode() })
          .select('*')
          .single();
        if (!error) team = data as any;
        else if (!/duplicate|unique/i.test(error.message)) throw new HttpError(500, 'team_failed', error.message);
      }
      if (!team) throw new HttpError(500, 'team_failed');
      await db.from('team_members').insert({ team_id: team.id, user_id: user.id });
    }

    // The company's own Stripe Customer (synthetic details; the sandbox may be shared).
    let customer = team.stripe_customer_id;
    if (!customer) {
      const c = await stripe().customers.create(
        { name: `${PREFIX}team ${name}`, description: `${PREFIX}Halt for Teams company`, metadata: { app: 'halt', team_id: team.id } },
        { idempotencyKey: `halt:team-customer:${team.id}` },
      );
      customer = c.id;
      await db.from('teams').update({ stripe_customer_id: customer }).eq('id', team.id);
    }

    const page = returnPageUrl();
    const back = (extra: string) => `${page}?team=1${extra}&app=${encodeURIComponent(returnBase)}`;
    const session = await stripe().checkout.sessions.create({
      mode: 'subscription',
      customer,
      line_items: [{ price: priceId }], // metered: no quantity, usage comes from the meter
      billing_address_collection: 'required',
      subscription_data: { metadata: { app: 'halt', team_id: team.id }, description: `${PREFIX}Teams bag storage · ${name}` },
      metadata: { app: 'halt', kind: 'team_subscription', team_id: team.id },
      success_url: back(''),
      cancel_url: back('&cancelled=1'),
    });
    return { url: session.url, team_id: team.id };
  }),
);
