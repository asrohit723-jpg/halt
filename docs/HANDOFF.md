# Halt: status and handoff

Read this first when you pick the project up in a new session (Claude Code on desktop, web or phone, or any other tool). Then read `AGENTS.md` for the coding rules and `README.md` for setup and the demo script. The product spec is `docs/PRD.md`.

_Last updated: Fri 4 Dec 2026, afternoon IST._

## Dates

- **Working build due:** Fri 4 Dec 2026, 9 PM IST.
- **Demo:** Sat 5 Dec 2026, 10 AM IST. The data is already laid out for 10 AM. If the time moves, run `npm run demo:refresh` (about a minute) rather than `demo:reset`, which overloads the hosted database. Script: `docs/DEMO.md`.

## What works today

- **Traveller:** one-sentence trip planning (Gemini, Groq fallback, regex fallback), spot results with map, reserve and pay, live booking timeline, QR check-in, pickup code, reviews, running late / extend / move.
- **Host:** Today list, accept or reject requests, scan QR, AI bag-photo check, release with pickup code, Earnings, My spot.
- **Sign in / sign up:** email and password (`src/app/sign-in.tsx`). Supabase email confirmation is **off**, so a new account works immediately and no email is sent. Emailed one-time codes were tried and dropped: the built-in Supabase mailer can't send codes without custom SMTP and allows only about 2 emails an hour.
- **Payments:** Stripe Checkout with manual capture is the main and default way to pay. Hold at booking, exact capture at pickup.
- **Halt Coins wallet** (`src/app/credits.tsx`): reward points, with 50 on sign-up and 5% back on card stays. You can also buy packs through Stripe. Optionally pay a booking with coins (all of it if the balance covers the hold, otherwise coins first at pickup).
- **Halt for Teams** (`src/app/teams.tsx`; functions `team_create`, `team_join`, `team_status`): a company subscribes through Checkout in subscription mode to a metered USD price (US$0.50 per bag-hour, `npm run stripe:setup`). Members book with "Bill my company" (no card hold); each released bag sends a meter event to the company's Stripe Customer (identifier = bag ID); the admin sees usage and Stripe's upcoming invoice preview. The cap is 200 bag-hours a month. `npm run teams:check` verifies the Stripe path. README → "Halt for Teams".
- **Host earnings:** recorded in the ledger; Halt is the seller in the hackathon. **Real payouts to cafés (Stripe Connect) are not built**; see "Host payouts: how we'd launch" in `ONE_PAGER.md`.
- **Hackathon rules (Make it Count):** no Radar, UPI, wallet, Adaptive Pricing or stablecoin claims. Every Stripe object Halt creates is prefixed `HALT · ` with `metadata.app = halt`. Customers are synthetic (no email). Never change Stripe objects that aren't Halt's. The judge demo script is `docs/DEMO.md`.
- **Maps:** OpenStreetMap fallback. There are no Google Maps keys, and that is a deliberate choice, not a to-do.
- **Over-the-air updates, self-hosted (no Expo account; the owner refused one):**
  - `expo-updates` talks to our `app_update` Edge Function (Expo Updates protocol v1), with files in the public `app-updates` bucket.
  - The app (`src/lib/updates.tsx`) checks on open and on foreground, shows a "new version ready · Restart" bar, and has **Profile → App version → Check for updates**.
  - Publish with `npm run release -- "message"`: typecheck and tests, then the Android and iPhone updates and the website, in one go (`update:android`, `update:ios` and `web:publish` still work on their own).
  - Tested on an Android 15 emulator: the update applied without a reinstall.
- **Android APK:** `npm run android:apk` builds it locally (Java 17 + Android SDK in Homebrew paths) and uploads `apk/halt-latest.apk` plus a QR code. Guide: `docs/INSTALL-ANDROID.md`.
- **iPhone:** free Apple ID install with `npm run ios:device` (`docs/INSTALL-IOS.md`). **Don't install to the owner's iPhone unless they ask.**
- **Explore and guests:** Home is Airbnb style: search sheet (Where, When, Bags, or Ask Halt AI), category chips, map preview, full-screen map (`/explore-map`: locate me, zoom, card carousel) and photo cards. Spots without a host photo show a stand-in photo of their type (`src/lib/stockPhotos.ts`, free Unsplash images). Guests can browse and search without an account; Bookings, Profile and checkout ask them to sign in (`GuestPrompt`, sign-in returns to `next`). This needs migration `…11_guest_browse.sql` and the `plan` function (now accepts guests, rate-limited per IP) deployed.
- **Website (7 Dec):** the same app is the website at https://asrohit723-jpg.github.io/halt/ (GitHub Pages, `gh-pages` branch, built by `npm run web:publish`). In a browser window at least 960 px wide (`useWide()` in `src/lib/layout.ts`) it gets a top navigation bar (`components/web/WebNav.tsx`) instead of the tab bar, a site footer (`WebFooter`), wider pages, a two-column layout wherever a screen has an action bar (`Screen` puts the footer in a sticky card on the right: store, checkout, booking…), a desktop Home (`components/web/HomeWide.tsx`: welcome section for guests, card grid, map beside the list) and a split sign-in page. Phones and phone-sized windows are unchanged. The full-screen map uses Leaflet on the web (`ExploreMapView.web.tsx`). Every change ships to all three with `npm run release -- "message"`.
- **Nearby stores on Home (7 Dec):** the `nearby` Edge Function replaces the app's old `.limit(300)` query. PostGIS (`spots.geog`, GiST index, `spots_near()` nearest-first, service role only; migration `…019_spots_near.sql`) finds approved stores within 10 km, widening to 25 and 40 km when fewer than 5 come back. Each store gets `fits` and a reason (`closes_before_pickup`, `full`, `closed`) from the same `hardFilter` as the planner when the traveller sets Home's **Bags** or **Until** filter, plus an "about N min walk/drive" estimate (roads × 1.4, never a straight-line km). Sorted open → fits → distance → featured → rating, at most 30, guest-safe fields only, rate-limited (20/min per IP, 30/min per user). `spots.city` is filled by reverse geocoding in `spot_upsert` (Google with `GOOGLE_MAPS_KEY_SERVER`, else Photon); the migration backfills Chennai and London. Location off: Home asks for a city (chips; the pick is remembered) and never guesses; location on with nothing within 40 km: "Nearest Halt city: Chennai, 330 km". Rules in `_shared/logic/nearby.ts`, tests in `tests/nearby.test.ts`. **Deploy order:** `db push` (019) → `functions deploy nearby spot_upsert` → then publish the app update (older apps keep working; the new app needs `nearby`).

## Stripe build (5 Dec, after the demo)

- **Stripe account moved to "Halt US" (US sandbox, USD settlement).** The India account (`acct_1UiaFDSl7OXEGr8p`) refused every payout-capable connected account ("card_payments … not supported for … IN"; platform-liable accounts need Accounts v2). On the US account the whole flow was tested with the API: hold $9 → capture $5.50 → transfer $4.40 to a test host (from the charge) → host balance → $2 payout → $2.75 refund with a $2.20 transfer reversal. Travellers are still charged in ₹ (presentment currency); it settles in USD, and host transfers use the settled amount. `npm run stripe:setup` re-created the meter, Teams price, webhook endpoint (secret saved in `.env`), FIRSTBAG and the portal configuration, and writes `.env.stripe` (git-ignored) for `supabase secrets set --env-file .env.stripe`. The 3 profiles' old India `stripe_customer_id`s were cleared. Hosts onboard as US Express accounts (test data); paying real Indian hosts would need Stripe Connect for India or cross-border payouts.

- **Host payouts, Stripe Connect (Express):** `connect_onboard` creates the host's connected account and returns Stripe's onboarding link; `connect_status` refreshes it and returns balance, payouts and an Express dashboard login link (Earnings → "Payouts with Stripe", `src/components/PayoutsCard.tsx`). The scheduler (step 8b) and `connect_status` call `payHost` (`_shared/stripe.ts`): every *available* host ledger line becomes a Transfer (separate charges and transfers, `source_transaction` = the booking's charge, in the currency it settled in). **Connect must be switched on in the Stripe dashboard (test mode)** or account creation fails with "You can only create new accounts if you've signed up for Connect".
- **Commission:** host keeps 80 % of the price before tax (`HALT_COMMISSION = 0.2` in `logic/pricing.ts`), never below the market's per-bag minimum.
- **Refunds:** `refund_booking` (host booking screen: 25 %, half, all) refunds the card and takes the host's share back (from the unpaid ledger line, or a transfer reversal if already paid).
- **Promo codes and saved cards:** Checkout has `allow_promotion_codes` (FIRSTBAG, 20 % off once, created by `npm run stripe:setup`; Halt covers the discount) and shows saved cards.
- **Teams Customer Portal:** `team_portal` (Teams → Manage billing and invoices); configuration created by `stripe:setup`.
- **Late travellers / no-shows:** no auto-cancel. Bills start at the booked drop-off time if the traveller is late (`billingStart`). Only when the pick-up time passes with no check-in: `chargeNoShow` captures the first block per bag and releases the rest.
- **AI on bags removed:** no AI tag reading, description or photo comparison at drop-off/pickup; the tag comes from its QR or is typed; photos in and out stay.
- **Lost-phone ID check:** host records ID type + last 4 characters and sees the drop-off photos (`manual_release`).
- **Walk-in bags:** the "Walk-in bags" counter on host Today is gone; only Halt bookings count against capacity.
- **Worldwide markets:** migration `…017` adds 27 country markets (local currency) and `XX` (USD) for the rest; `marketFor` finds country and time zone offline from the coordinates.
- **Deploy order:** `db push` (migrations 016 and 017) → `functions deploy` → then publish the app update. The app's ID-check form needs the new `manual_release`.

## Demo data

`npm run demo:reset` (`scripts/demo-data.mjs`, needs Node ≥ 22.13) fills **only** the account in `OWNER_EMAIL`. That value is in the git-ignored `.env`, never in the repo. The account must be created first by signing up in the app.

It first removes every booking marked `is_demo`, then builds:
- **As a traveller:** 16 trips in Chennai and London, reviews and a coin wallet.
- **As the host of Marina Café:** about 3 months of guests, reviews and payouts. Today it has 3 bags stored and 2 arrivals coming, and no open requests.

The other 14 spots belong to seeded demo host accounts (`*@demo.halt.app`), which must stay. `scripts/run-eval.mjs` and `scripts/test-realtime.mjs` sign in as `anna@demo.halt.app` with `DEMO_PASSWORD`.

## Services and where settings live

| Service | Used for | Settings |
|---|---|---|
| Supabase (free plan) | Postgres, Auth, Storage, Realtime, Edge Functions, pg_cron | URL and keys in `.env`; function secrets set with `npx supabase secrets set` |
| Stripe (sandbox) | Checkout, holds, coin packs, Teams subscription + metered price + meter + invoice preview | keys in `.env` and Supabase secrets; webhook → `stripe_webhook` |
| Gemini, Groq | trip planning, re-planning, bag photo checks | Supabase secrets |
| Halt update server | over-the-air updates for installed apps | `app_update` function, `app-updates` bucket; URL from `app.config.js`; `runtimeVersion` = app version |

`.env.example` lists every variable. **Never commit `.env` or any key.** A pre-commit hook in `scripts/git-hooks` scans for secrets.

## Commands

```bash
npm run ios:device             # build + install a Release copy on the plugged-in iPhone (free Apple ID, 7 days) — only when the owner asks
npm run android:apk            # build the Android APK locally and upload the download link + QR
npm run release -- "msg"        # publish every change: iPhone + Android (over the air) + website
npm run update:android -- "msg" # only one platform (also update:ios, web:publish)
npm run ios                    # dev build on the simulator
npm run lint && npm run typecheck && npm test   # run all three before calling a task done
npm run check:functions        # type-check the Edge Functions
npm run demo:reset             # rebuild the owner's demo data (slow; not on demo day)
npm run demo:refresh           # re-time today's demo around now (or -- --at 10:00), add fresh requests
npm run stripe:setup           # Teams: meter, product, metered price, webhook events (test mode, idempotent)
npm run teams:check            # Teams: 2 bags × 6 h → meter → US$6.00 upcoming invoice (test mode)
npx supabase db push --remote  # apply new migrations (project owner runs this)
npx supabase functions deploy --use-api   # deploy Edge Functions (project owner runs this)
```

Hosted changes (`db push`, `functions deploy`, `secrets set`) are run by the project owner in their own terminal, not by an agent.

## Deploying changes

- **New migrations** (`supabase/migrations/`): `npx -y supabase@3.5.0 db push --remote`. The latest are `20261205000012_spot_prices_demo.sql` (hosts set their own price; the made-up demo spots show only to guests and the demo account) and `20261205000013_messages.sql` (booking chat between traveller and host).
- **Changed Edge Functions:** `npx -y supabase@3.5.0 functions deploy --use-api`. The latest change: per-spot prices (`_shared/logic/pricing.ts` `spotPricing`, used by `plan`, `start_checkout`, `release_bag` and settlement), `spot_upsert` (price, up to 5 new stores a day), `checkin_scan` (returns the booking's store).
- **App code only:** `npm run release -- "message"` (iPhone, Android and the website). Native changes need a new APK (`npm run android:apk`).
- The project owner runs the first two in their own terminal.

## Open items

1. **Tonight:** the owner's iPhone has a Release build installed with a free Apple ID (`npm run ios:device`, `docs/INSTALL-IOS.md` A; app ID `com.haltconcierge.app`). Re-run it after code changes and every 7 days. Test camera scanning on the real phone. The owner chose **not** to use an Expo account; over-the-air updates come from Halt's own `app_update` function (`npm run update:ios`). Print the bag tags (`npm run tags`, then open `scripts/print-tags.html`).
2. **Optional:** an Android APK (`npx eas-cli@latest build -p android --profile preview`); re-run the planner eval (`EVAL_GAP_MS=20000 npm run eval`) and update the pass rate in the README.
3. **After the demo:** Stripe Connect payouts to cafés; TestFlight for other iPhones (needs the Apple Developer Program); rotate `CRON_SECRET`; consider deleting the `anna@demo.halt.app` account once the eval no longer needs it.

## Repo map

```
src/app/                 screens (expo-router): (traveller) tabs, (host) tabs, booking, reserve, sign-in, credits (wallet)
src/components/          UI kit (ui.tsx), map, cameras, timeline
src/lib/                 supabase client, auth, queries, api helper, updates, theme, i18n setup
src/i18n/                en, de, hi, ta (tests check every key exists in all four)
supabase/migrations/     schema, functions and triggers, RLS, storage, demo purge, wallet coins
supabase/functions/      Edge Functions; shared logic in _shared/logic (pricing, hours, QR, state machine)
scripts/                 seed, demo-data, eval, tags, update publishing, Expo env push
tests/                   Vitest: logic, parser, i18n, database (real migrations in PGlite)
docs/                    PRD, INSTALL-IOS, this file
```

### Email code on sign-up (5 Dec)
Sign-up asks for a 6-digit code emailed to the new address (`src/app/sign-in.tsx`, `CodeStep`). It needs, in the Supabase dashboard:
1. Authentication → Emails → SMTP Settings: a custom SMTP sender (Supabase's built-in sender only mails the project's team members and about 2 emails an hour).
2. Authentication → Sign In / Providers → Email: "Confirm email" on, Email OTP length 6.
3. Authentication → Emails → Templates → Confirm signup: subject `Your Halt code: {{ .Token }}`, body from `supabase/templates/confirm-signup.html`.
4. Authentication → Rate Limits: emails per hour 30 or more.
With "Confirm email" off, sign-up signs in straight away as before.
Steps 2 and 3 are also done by `npm run auth:template` (template + 6-digit codes; `-- --check` reads them back). Changes take a few minutes to apply. Live since 5 Dec 3:40 AM IST with Gmail SMTP.
