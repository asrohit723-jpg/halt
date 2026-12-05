// checkout_return: the https page Stripe Checkout returns to. It immediately redirects back into
// the Halt app (halt://booking/<id> in the installed app, exp://…/--/booking/<id> in Expo Go),
// which closes the in-app browser. No website is needed. Only Halt deep links are allowed.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function allowed(app: string) {
  return /^(halt|exp|exps):\/\//.test(app) || /^http:\/\/localhost(:\d+)?\//.test(app);
}

Deno.serve((req) => {
  const u = new URL(req.url);
  const app = u.searchParams.get('app') ?? '';
  const booking = u.searchParams.get('booking') ?? '';
  // Coin packs, Teams (Checkout or billing portal) and Stripe Connect onboarding return to their own screen.
  const credits = ['credits', 'team', 'connect'].some((k) => u.searchParams.get(k) === '1');
  if (!allowed(app) || (!credits && !UUID.test(booking))) {
    return new Response('Done. You can go back to the Halt app.', { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  const target = credits ? `${app}?from=checkout` : `${app}${booking}?from=checkout`;
  return new Response(null, { status: 302, headers: { Location: target, 'Cache-Control': 'no-store' } });
});
