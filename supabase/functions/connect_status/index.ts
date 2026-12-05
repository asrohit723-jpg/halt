// connect_status: the host's payout set-up and money as Stripe sees it. Refreshes the connected account
// (can it be paid out, does Stripe need anything else), sends any shares still waiting (payHost), and
// returns the Stripe balance, the last payouts to the bank and a one-time link to the Stripe Express
// dashboard.
import { handler } from '../_shared/http.ts';
import { payHost, refreshConnectAccount, stripe } from '../_shared/stripe.ts';

Deno.serve(
  handler({ name: 'connect_status', shape: {}, mutating: false }, async ({ user, db }) => {
    const acct = await refreshConnectAccount(db, user.id);
    const sent = acct?.payouts_enabled ? await payHost(db, user.id) : { paid: 0, failed: 0 };
    // What is still waiting after this round of transfers.
    const { data: waiting } = await db
      .from('ledger_entries')
      .select('amount, currency')
      .eq('host_id', user.id)
      .eq('party', 'host')
      .eq('status', 'available')
      .is('stripe_transfer_id', null);
    const owed = (waiting ?? []).reduce((a, l) => a + l.amount, 0);
    if (!acct) return { connected: false, waiting: owed, currency: waiting?.[0]?.currency ?? null };

    const opts = { stripeAccount: acct.id };
    const [balance, payouts] = acct.details_submitted
      ? await Promise.all([stripe().balance.retrieve({}, opts), stripe().payouts.list({ limit: 5 }, opts)])
      : [null, null];
    let dashboard: string | null = null;
    if (acct.details_submitted) {
      try {
        dashboard = (await stripe().accounts.createLoginLink(acct.id)).url;
      } catch (e) {
        console.warn('login link', (e as Error).message);
      }
    }
    return {
      connected: true,
      account: acct.id,
      details_submitted: !!acct.details_submitted,
      payouts_enabled: !!acct.payouts_enabled,
      needs: acct.requirements?.currently_due ?? [],
      waiting: owed,
      sent_now: sent.paid,
      balance: balance
        ? {
            available: balance.available.map((b) => ({ amount: b.amount, currency: b.currency })),
            pending: balance.pending.map((b) => ({ amount: b.amount, currency: b.currency })),
          }
        : null,
      payouts: (payouts?.data ?? []).map((p) => ({ id: p.id, amount: p.amount, currency: p.currency, status: p.status, arrival_date: p.arrival_date })),
      payout_schedule: acct.settings?.payouts?.schedule?.interval ?? null,
      dashboard_url: dashboard,
    };
  }),
);
