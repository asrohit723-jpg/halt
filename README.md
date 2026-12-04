# Halt

**Pause your bags, not your day.**

Halt is an AI bag concierge. A traveller types one sentence about their day ("2 bags, flight at 9 PM from Chennai airport, visiting Mylapore then Marina beach"). Halt works out when they must collect their bags to make the departure, picks a verified café, restaurant, shop or hotel to hold them, and charges only for the hours used. Hosts with spare space earn per bag and get extra visitors. Every hand-off is recorded: a signed QR code, a numbered tag on each bag, AI-checked photos, and a pickup code that only the traveller's phone shows.

One codebase runs on **iOS**, **Android** and the **web** (Expo SDK 58).

## Who pays and how much

- **Primary customer: international travellers.** Foreign tourists and business travellers with a gap between hotel checkout and departure. They pay by card in the city they visit. Launch cities are Chennai (INR) and London (GBP); every new city is a `markets` row.
- **Price, per bag:**
  - **Chennai:** ₹49 for the first 2 hours, then ₹25 an hour, capped at ₹199 a day (about US$2.40).
  - **London:** £3 for the first 2 hours, then £1.50 an hour, capped at £9 a day.
- **Business customer: Halt for Teams.** A company abroad whose staff travel subscribes once. Its staff store bags without paying each time, and the company gets one monthly invoice at US$0.50 per bag-hour.
- All bookings, reviews and earnings in the demo are **simulated** data (`is_demo`), and all payments use Stripe test mode.

## Architecture in ten lines

1. **App:** Expo + expo-router + TypeScript (`src/`). TanStack Query for server data, Zustand for small local state, i18next (`en`, `de`, `hi`, `ta`).
2. **Backend:** Supabase — Postgres with Row Level Security on every table, Auth, Storage (private bucket), Realtime, pg_cron.
3. **All writes go through Edge Functions** (`supabase/functions/*`, Deno). The app can only read what RLS allows.
4. **Shared logic** (`supabase/functions/_shared/logic`): pricing, collect-by, opening hours with midnight spill, slots, QR signing, pickup codes, state machine, ranking. Used by the functions, the app and the tests.
5. **Atomic reservation** in one Postgres function (`reserve_booking`) that locks the spot row and re-checks hours and slots.
6. **State machine** enforced by a trigger on `bookings.status`; `custody_events` is append-only.
7. **Payments:** Stripe-hosted Checkout with manual capture (hold at booking, exact capture at pickup), webhooks, saved card for overages, the Halt Coins wallet, Billing meter events.
8. **AI:** Gemini (text + images) with Groq as text fallback and a code fallback for every AI step; every output validated with zod.
9. **Maps:** one `maps` module per side. Google when keys exist, otherwise OpenStreetMap (Photon geocoding, straight-line × 1.4 travel time, Leaflet/Apple Maps display).
10. **Scheduler** (`scheduler` function, every 5 min via pg_cron, or opportunistically from the app) expires holds, completes idle check-ins, clears flags, releases payouts and deletes old photos.

```
src/app/            screens (traveller tabs, host tabs, booking, reserve, scan, check-in, release, …)
src/components/     UI kit, map (native / Android WebView / web), cameras, chips, timeline
src/lib/            Supabase client, API helper (request IDs), queries, planner, formatting, secure storage
supabase/migrations schema, functions/triggers, RLS, storage
supabase/functions  29 Edge Functions + _shared modules
scripts/            seed, eval runner, tag sheet, Realtime RLS test, secret-scanning pre-commit hook
tests/              Vitest: logic, sentence parser, database (real migrations in PGlite)
evals/              10 planner sentences in en/de/fr/hi/ta
```

## Setup

You need: Node 22.13+ (`nvm use` reads `.nvmrc`), a free Supabase project, a Stripe **sandbox**, a Google AI Studio key (Gemini), a Groq key, optionally Google Maps keys, and a free Expo account.

```bash
npm install
cp .env.example .env    # fill in the values (never commit .env)
```

> **Terminal encoding for CocoaPods.** `npm run ios` runs `pod install`, which crashes unless the terminal uses UTF-8. Add `export LANG=en_US.UTF-8` to `~/.zprofile` if it isn't there.

> **Keep the project outside iCloud Drive.** Don't put it in `~/Documents` or `~/Desktop` when "Desktop & Documents" sync is on. iCloud adds file metadata that makes Xcode's code signing fail ("resource fork, Finder information, or similar detritus not allowed"), and it makes Metro and git very slow. Use a folder such as `~/Developer/Halt`.

### 1. Supabase

1. Create a project. In **Authentication → Providers → Email**, turn **Confirm email off**.
2. Link and push the schema (the CLI runs via npx; no Docker needed for a remote push):
   ```bash
   npx supabase link --project-ref <PROJECT_REF>
   npx supabase db push
   ```
3. Set the function secrets (values from your `.env`):
   ```bash
   npx supabase secrets set STRIPE_SECRET_KEY=... STRIPE_WEBHOOK_SECRET=... GEMINI_API_KEY=... GEMINI_MODEL=gemini-3.5-flash-lite GROQ_API_KEY=... GROQ_MODEL=openai/gpt-oss-20b QR_SIGNING_SECRET=... CODE_PEPPER=... CRON_SECRET=...
   ```
   Generate the random secrets with `openssl rand -hex 32`. Add `GOOGLE_MAPS_KEY_SERVER` if you have one.
4. Deploy the functions:
   ```bash
   npx supabase functions deploy
   ```
5. Seed markets, demo users, 15 spots, reviews and 200 tags:
   ```bash
   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... DEMO_PASSWORD=... npm run seed
   ```
6. Schedule the jobs: paste `supabase/cron.sql` into the SQL editor (fill in the project ref and `CRON_SECRET`).

### 2. Stripe (sandbox)

Add a webhook endpoint `https://<PROJECT_REF>.supabase.co/functions/v1/stripe_webhook` with these events: `checkout.session.completed`, `checkout.session.expired`, `payment_intent.amount_capturable_updated`, `payment_intent.succeeded`, `payment_intent.canceled`, `payment_intent.payment_failed`. Put its signing secret in `STRIPE_WEBHOOK_SECRET`. The bag-hours Billing meter is created automatically on first use.

### 3. Run the app

```bash
npx expo start            # dev server for the simulator (npm run ios) or the web (press w)
```

**Install on iPhone and iPad, and update without reinstalling:** see [docs/INSTALL-IOS.md](docs/INSTALL-IOS.md).
- **Your own iPhone, free Apple ID (no Expo account):** plug it in and run `npm run ios:device`. It builds a Release copy, signs it with your Personal Team and installs it. Lasts 7 days; free teams get no remote push.
- **Any iPhone or iPad:** TestFlight through `eas build` + `eas submit`. Needs the Apple Developer Program.
- **Updates (no Expo account):** installed apps check Halt's own update server (`app_update` Edge Function + the `app-updates` bucket) when they open and when they return to the foreground, then show **"A new version of Halt is ready · Restart"**. **Profile → App version → Check for updates** does it on demand. Publish with `npm run update:android -- "What changed"` (or `update:ios`). Native changes (new native packages, `app.json` permissions or icons) need a version bump and a new build.
- **Android APK:** `npm run android:apk` builds it locally and uploads a download link and QR code. See [docs/INSTALL-ANDROID.md](docs/INSTALL-ANDROID.md).

**Payment return:** Stripe Checkout opens in an in-app secure browser and returns to the `checkout_return` Edge Function, which redirects straight back into the app (`halt://booking/<id>`, or `exp://…` in Expo Go). No web hosting is needed.

Before demo day, open the Supabase dashboard so a paused free project wakes up.

## Design

Marketplace-style visual language, in Halt's own brand: white canvas, near-black type (`#222`), soft greys, one deep maroon (`#5E1224`) used only for primary actions, large rounded photo cards with soft shadows, section dividers, settings-style list rows, pill filters and a sticky "price + action" bar on listing pages. Tokens live in `src/lib/theme.ts`; building blocks in `src/components/ui.tsx` (`SpotPhoto`, `Rating`, `Section`, `ListRow`, `StickyBar`, `PillTabs`, `Toggle`, …). Maps show price pills. Spots without a storefront photo get a tinted placeholder with a type icon.

### Preview with sample data

Until the Supabase keys are in `.env`, the sign-in screen offers **Preview as a traveller** and **Preview as a host**. Every screen then runs on realistic Chennai sample data (`src/lib/preview.ts`): the one-sentence search, results with the mode toggle and map, a spot page, Confirm and pay, live booking pages, the host's Today, Scan → release with a pickup code (`482913`), Earnings and My spot. Nothing is sent anywhere and nothing is charged. The option disappears once the app is connected to Supabase.

## Running the demo

**Sign in:** email and password. **Sign up** asks for a name, an email, a password (at least 8 characters) and the terms; the account works straight away because email confirmation is turned off in the Supabase project (Authentication → Sign In / Providers → Email → *Confirm email* off), so no email is ever sent. Print tags with `npm run tags` and open `scripts/print-tags.html`.

**Demo data, for one account only:** set `OWNER_EMAIL` in `.env` and run `npm run demo:reset` on demo morning and after every rehearsal, **before** opening the app. Nobody else gets demo data. It removes every demo booking in the database and rebuilds the stage for the owner's account. **Sign up in the app with that email first**, then run the script; if the account does not exist yet, the script creates it without a password and says so:

- **As a traveller:** 16 past trips in Chennai and London with bags, timelines, receipts and reviews, and a Halt Coins wallet (welcome bonus, a bought pack, 5 % rewards, two stays paid partly with coins).
- **As a host:** the owner hosts Marina Café, with about three months of guests, reviews and payouts (paid, available, on hold), three guests storing bags today, guests arriving later, and no open requests, so the live booking is the one to accept.

The owner's profile is a demo profile, so rehearsal bookings are cleared by the next run and **Demo: move check-in back 6 hours** works. Use two phones signed in to the same account: one in traveller mode, one in host mode (Profile → Switch to hosting). Times are relative to when you run it.

1. The traveller types: *"2 bags, domestic flight from Chennai airport at 9 pm, first Kapaleeshwarar temple, then Marina Beach"* (or the same in German, Hindi or Tamil).
2. The chips fill in; **Collect bags by** shows the breakdown. Results pick "near last stop" with Marina Café first.
3. **See all nearby** → the beach shop that closes at 7 PM shows the warning.
4. **Reserve**: choose **Card** (default) and pay with `4242 4242 4242 4242`; the Stripe dashboard shows an uncaptured hold. Or choose **Halt Coins**: if the wallet covers the hold, no card is needed.
5. Host phone: **Accept** on Today. The traveller's card flips to Confirmed.
6. Host: **Scan** the traveller's QR, point the camera at each tagged bag (auto-capture, AI description). The traveller's timeline updates live.
7. On the booking: **Demo: move check-in back 6 hours** → running price ₹298.
8. Traveller: **Show pickup code**. Host scans, types the code, points the camera at both bags (AI compare).
9. Stripe captures ₹298 (or coins pay it); host sees "Released. You earned ₹149." A card stay earns 5 % back in coins.
10. The traveller rates and tags "careful"; the café's summary updates.

Second run: Profile → Halt Wallet → buy 525 coins for ₹500, book again with **Halt Coins**, host taps **Reject**, the traveller taps **Move my booking here**, release, and the receipt shows the coins used and the unused coins come back.

**What to show the judges (Make it Count):** the full script is in [docs/DEMO.md](docs/DEMO.md).
1. Lead with the overseas traveller and the price.
2. Make one London booking in GBP with `4000 0082 6000 0000`.
3. Show a declined card, `4000 0000 0000 0002`: the booking stays unpaid and the slots are freed.
4. Show the webhook flipping the booking to Reserved on its own.
5. Show Halt for Teams, from one release to the meter event to the upcoming invoice.

## Halt for Teams (usage billing that ends in an invoice)

A company abroad subscribes once, its staff store bags without paying each time, and the company gets one monthly invoice at **US$0.50 per bag-hour**.

**Flow:**

1. **Create:** Profile → Halt for Teams → company name → **Start**. Stripe Checkout runs in subscription mode with the metered price; the card is saved and usage is billed in arrears. The webhook (`checkout.session.completed`) makes the team active and shows its 8-character invite code.
2. **Join:** Profile → Halt for Teams → invite code → **Join**.
3. **Book:** members see **Bill my company (Acme Ltd)**, on by default. There's no card hold: the slots are reserved and the booking is confirmed at once. Card, coins and team billing are mutually exclusive.
4. **Release:** nothing is captured. Each released bag sends one meter event to the **team's** Stripe Customer, with `value` set to that bag's hours and `identifier` set to `halt:bag:<bag id>`, so a retried release never counts twice. The host's share goes to the ledger as usual.
5. **Admin view:** bag-hours this month against the cap, Stripe's **upcoming invoice preview** (`invoices.createPreview`), the invite code and the last 10 team bookings. Meter events are processed asynchronously, so the total shows **Updating…** until the preview catches up with the usage sent.

**Rules:**

- Only an `active` team can be billed.
- `customer.subscription.updated` / `.deleted` and `invoice.payment_failed` set the team to `past_due` or `canceled`, which turns off team billing for new bookings. A cancelled team never comes back, even if events arrive out of order.
- The meter does not enforce limits, so the backend caps each team at **200 bag-hours a month** (released usage plus open team bookings). Over the cap, the member pays by card.

**Setup (test mode):**

1. `npm run stripe:setup` (`scripts/stripe-setup.mjs`, safe to run again) checks or creates:
   - the bag-hours meter (`halt_bag_hours`, sum of `value` per `stripe_customer_id`);
   - the product `HALT · Teams bag storage`;
   - the metered USD price (lookup key `halt_teams_bag_hour_usd`).

   It also adds the subscription and invoice events to Halt's webhook endpoint, and prints the price ID.
2. Set that price ID as the `STRIPE_TEAMS_PRICE_ID` function secret.
3. Check the Stripe side end to end with `npm run teams:check`. It uses a throwaway test customer: 2 bags × 6 h gives meter events totalling 12, a retried event changes nothing, and the preview shows US$6.00.

**Code:**

- Tables: `teams` and `team_members` (RLS: members read the name and status only; the invite code and Stripe IDs come from `team_status`), plus `bookings.billed_to_team_id`.
- Functions: `team_create`, `team_join` and `team_status`.
- The team path is in `start_checkout`, and metering at release is in `settleBooking`.

## How we use AI

AI is the product, not a feature. Three deep jobs and one light one, each with a fallback so the app never fails because the AI did:

| Job | Where | Model | Fallback |
| --- | --- | --- | --- |
| Understand the day: departure, time, transport, bags, stops from one sentence in any language; asks one follow-up question if something is missing | `plan` | Gemini, JSON schema | Groq → regex parser in code |
| Decide: near departure vs. near last stop, top 3 spots, reason codes, one-sentence explanation in the traveller's language | `plan`, `replan` | Gemini | Groq → code ranking |
| Re-plan by itself when a host rejects, closes or is full, or the traveller is late or extends | `replan`, `host_respond`, `spot_upsert`, `running_late` | Gemini | Groq → code ranking |
| Check bags: read the tag, describe the bag, refuse photos with people/documents; compare drop-off vs. pickup photos | `check_bag`, `release_bag` | Gemini vision | "AI check unavailable" (never blocks a release) |
| Summarise reviews in one line, warnings first | `submit_review` | Gemini | Groq → summary from tag counts |

Safety rules stay in code: the AI chooses among candidates that already passed the hard filters (hours, slots, closures), reason lines are built in code from validated reason codes, explanation sentences containing numbers not in the inputs are replaced, and the AI can never set a price, trigger a payment, a release or a database write. Inputs are length-capped, stripped of links and wrapped as data. No names, phone numbers or emails are sent to AI providers; only bag photos are sent. Every AI call is logged to `ai_runs` with latency and outcome.

**Eval:** `evals/plan_cases.json` has 10 sentences in English, German, French, Hindi and Tamil. `npm run eval` runs them against the deployed `plan` function. **Pass rate:** 7–9 of 10 across runs on 4 Dec 2026 while Gemini was overloaded (4/10 with the code-only fallback). Most misses were Groq answers rejected for writing a stop as `place` instead of `name`; that is now accepted (Groq alone: 10/10 answers valid), so re-measure after deploying. On Groq's free tier run it as `EVAL_GAP_MS=20000 npm run eval`. The code-only fallback parser is unit-tested on the same set (`tests/parse.test.ts`): it parses both demo sentences fully and gets time, bags and transport right on at least 7 of 10.

> Free-tier AI providers may use inputs to improve their models. Halt therefore sends no personal data — only the traveller's sentence (not stored), anonymised candidate numbers, and bag photos framed to the bag.

## How we use Stripe

| Stripe product | Job in Halt |
| --- | --- |
| Checkout with manual capture | Hold at booking (`daily cap × bags × days`, max 3 days), exact usage charge at pickup |
| Saved payment method | Extensions, overnight stays and overstays beyond the hold (off-session charge) |
| Webhooks | Confirm bookings, reconcile every payment and keep Teams subscriptions in step (signature verified with the async method, event IDs stored, forward-only) |
| Customers | One per traveller (and one per Teams company); named `HALT · …` with `metadata.app = halt` |
| Checkout (Halt Coins packs) | Prepaid credit for Halt's own service |
| Billing meter (sum) | Every bag-hour as usage (`halt_bag_hours`, named `HALT · bag-hours`); for Teams, one event per released bag on the company's Customer |
| Metered price + subscription | Halt for Teams: `HALT · Teams bag storage`, US$0.50 per bag-hour, monthly, started through Checkout in subscription mode |
| Upcoming invoice preview + invoices | The Teams admin sees the running total (`invoices.createPreview`); Stripe issues the monthly invoice |

**Abuse protection** is our own: per-user (3 a minute) and per-IP (10 an hour) limits on Checkout creation, at most 3 open pending payments per user, and Supabase Auth sign-up limits.

**Host payouts:** in the hackathon Halt is the seller. The traveller pays Halt for a storage service, and each host's share is tracked in Halt's ledger: on hold for 24 hours after pickup, then available. At launch we confirm the model with Stripe before paying hosts through the platform. The options are Connect where it is available to us, or paying hosts as Halt's contracted storage partners outside the customer payment flow. Connect is not built.

**About Halt Coins:** the wallet is reward points, not the main way to pay. Card through Stripe Checkout is the default and always available. Travellers get 50 coins on sign-up and 5 % back in coins on what they pay by card, and can buy packs through Stripe Checkout (100 / 525 / 1100 coins). One coin is worth ₹1 in India and 1p in the UK (`markets.coin_value`). When a traveller picks **Halt Coins** at booking and the wallet covers the hold, the coins are held and no card is needed; otherwise the card hold is placed as usual and coins are used first at pickup. Unused coins return at pickup, and all held coins return on cancel, reject, expiry or no-show. Coins live in `credit_balances` / `credit_transactions` under the pseudo-currency `HLC`; every change goes through a locked SQL function (`hold_booking_coins`, `settle_booking_coins`, `refund_booking_coins`, `reward_booking_coins`). The café's share is the same whichever way the traveller pays.

## Tests

```bash
npm test                 # 42 tests (incl. i18n completeness): pricing, collect-by, hours (midnight spill), slots, QR signing, pickup codes,
                         # state machine, ranking, webhook ordering, parser, and DB tests (RLS, transitions,
                         # append-only custody, atomic reservation, duplicate Stripe events) on the real migrations
npm run typecheck        # app
npm run check:functions  # Deno type-check of every Edge Function
npm run eval             # AI eval against the deployed planner
node scripts/test-realtime.mjs   # Realtime respects RLS (against a real project)
```

A pre-commit hook (`scripts/git-hooks/pre-commit`, enabled with `git config core.hooksPath scripts/git-hooks`) blocks commits that contain anything shaped like a Stripe, Google, Groq, JWT or private key.

See also: [ONE_PAGER.md](ONE_PAGER.md), [POLICIES.md](POLICIES.md), [DECISIONS.md](DECISIONS.md), [SECURITY_CHECK.md](SECURITY_CHECK.md).
