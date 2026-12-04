// team_status: the signed-in user's Halt for Teams company. Members get the name and status (to show
// "Bill my company"). The admin also gets the invite code, bag-hours this month, the upcoming invoice
// preview from Stripe and the last 10 team bookings. Meter events are processed asynchronously, so the
// app shows "Updating…" while the preview is behind the usage we have sent.
import { handler } from '../_shared/http.ts';
import { stripe } from '../_shared/stripe.ts';
import { memberTeam, teamMonthUsage } from '../_shared/teams.ts';

const PRICE_PER_BAG_HOUR_CENTS = 50; // must match scripts/stripe-setup.mjs

Deno.serve(
  handler({ name: 'team_status', shape: {}, mutating: false }, async ({ user, db }) => {
    const team = await memberTeam(db, user.id);
    if (!team) return { team: null };
    const isAdmin = team.admin_user_id === user.id;
    const base = { id: team.id, name: team.name, status: team.status, role: isAdmin ? 'admin' : 'member', cap: team.monthly_cap_bag_hours };
    if (!isAdmin) return { team: base };

    const bagHours = await teamMonthUsage(db, team.id);
    const { count: members } = await db.from('team_members').select('user_id', { count: 'exact', head: true }).eq('team_id', team.id);
    const { data: recent } = await db
      .from('bookings')
      .select('id, booking_code, status, bag_count, drop_at, released_at, team_bag_hours, traveller_first_name, spots!bookings_spot_id_fkey(name)')
      .eq('billed_to_team_id', team.id)
      .order('created_at', { ascending: false })
      .limit(10);

    let preview: null | { total: number; currency: string; period_end: number | null; quantity: number | null } = null;
    if (team.stripe_customer_id && team.stripe_subscription_id && team.status !== 'canceled') {
      try {
        const inv = await stripe().invoices.createPreview({ customer: team.stripe_customer_id, subscription: team.stripe_subscription_id });
        const line: any = inv.lines?.data?.[0];
        preview = {
          total: inv.total,
          currency: inv.currency,
          period_end: line?.period?.end ?? inv.period_end ?? null,
          quantity: line?.quantity ?? null,
        };
      } catch (e) {
        console.warn('invoice preview', (e as Error).message);
      }
    }

    return {
      team: {
        ...base,
        invite_code: team.invite_code,
        members: members ?? 1,
        bag_hours_month: bagHours,
        expected_cents: Math.round(bagHours * PRICE_PER_BAG_HOUR_CENTS),
        preview,
        recent: (recent ?? []).map((r: any) => ({
          id: r.id, code: r.booking_code, status: r.status, bags: r.bag_count, drop_at: r.drop_at, released_at: r.released_at,
          bag_hours: r.team_bag_hours, first_name: r.traveller_first_name, spot: r.spots?.name ?? null,
        })),
      },
    };
  }),
);
