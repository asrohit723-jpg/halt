// team_portal: opens the Stripe Customer Portal for a Halt for Teams admin: change the company card,
// update billing details, download every invoice, cancel the plan.
import { handler, HttpError, z } from '../_shared/http.ts';
import { portalConfiguration, returnPageUrl, safeAppReturn, stripe } from '../_shared/stripe.ts';
import { memberTeam } from '../_shared/teams.ts';

const shape = { return_url: z.string().max(300) };

Deno.serve(
  handler({ name: 'team_portal', shape, mutating: false }, async ({ body, user, db }) => {
    const team = await memberTeam(db, user.id);
    if (!team || team.admin_user_id !== user.id) throw new HttpError(403, 'not_admin', 'Only the company admin manages billing.');
    if (!team.stripe_customer_id) throw new HttpError(409, 'no_customer', 'Finish the Teams sign-up first.');
    const session = await stripe().billingPortal.sessions.create({
      customer: team.stripe_customer_id,
      configuration: await portalConfiguration(),
      return_url: `${returnPageUrl()}?team=1&app=${encodeURIComponent(safeAppReturn(body.return_url))}`,
    });
    return { url: session.url };
  }),
);
