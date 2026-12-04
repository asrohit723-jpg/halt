# Decisions

Choices made where the PRD left room, in build order. Each one keeps the demo script (PRD §14) working.

## Platform and libraries

- **Expo SDK 58** (`create-expo-app@latest`, React Native 0.88, React 19.3, expo-router 58). Source under `src/`, routes in `src/app`.
- **Expo Go check** for every dependency (no custom native modules, no Stripe RN SDK):
  | Package | In Expo Go? |
  | --- | --- |
  | expo-camera, expo-location, expo-image-manipulator, expo-secure-store, expo-localization, expo-notifications (local only), expo-web-browser, expo-crypto, expo-clipboard, expo-linking | Yes (Expo SDK modules) |
  | react-native-maps | Yes (Apple Maps on iOS) |
  | react-native-svg, react-native-webview, @react-native-community/datetimepicker, @react-native-async-storage/async-storage | Yes (bundled in Expo Go) |
  | react-native-qrcode-svg, @supabase/supabase-js, @tanstack/react-query, zustand, zod, i18next | Pure JS |
  | leaflet, react-leaflet | Web only (loaded in `.web.tsx` files) |
- **JavaScript tabs** (`expo-router` `Tabs`) rather than native tabs, so the same tab bar works on iOS, Android and web.
- **Supabase key naming:** new projects issue `sb_publishable_…` keys. The app reads `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and falls back to `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
- **Money in minor units.** Every amount in the database and in code is an integer in paise/pence. Stripe also takes minor units, so no conversion at the boundary.
- **Shared logic.** Pricing, collect-by, hours, slots, QR signing, codes, state machine and ranking live in `supabase/functions/_shared/logic/*.ts` with no runtime-specific imports. Edge Functions (Deno), the app (Metro) and the tests (Vitest) import the same files.

## Database

- **Host privacy.** Hosts may read booking rows for their spots (needed for Realtime), so personal data on `bookings` is limited to `traveller_first_name` and `collector_name`. The parsed plan lives in `booking_private`, readable by the traveller only.
- **State machine** is enforced by a trigger on `bookings.status` (any role, any path). The one exception is `move_booking_to()`, which revives a `rejected` booking as `reserved` at a new spot because a move reuses the same hold; it sets a transaction-local flag the trigger checks.
- **Opening hours** are implemented twice with the same rules: TypeScript (`hours.ts`) for ranking, and SQL (`spot_open_throughout`) inside the atomic reservation. Both have midnight-spill tests.
- **Slot counting** treats checked-in bags as holding their slot until released, regardless of collect-by (bags physically there).
- **"In use outside Halt"** resets daily: `held_outside_date` must equal the local date for the stepper value to count.
- **Seed users** are created with the Supabase Admin API (`scripts/seed.mjs`), not raw SQL into `auth.users`. Seeded reviews each have a past released booking so the Featured rule is computed honestly.
- **Tag codes** are generated from a fixed PRNG seed (`scripts/tags.mjs`), so `scripts/print-tags.html` always matches the seeded `tags` table.
- **DB tests** run the real migrations in PGlite (WASM Postgres) with a stand-in `auth` schema, because Docker is not available on the build machine.

## Backend

- **Stripe SDK** `npm:stripe@23.2.0` (API `2026-11-18`) with the fetch HTTP client and SubtleCrypto provider in Deno. Checkout uses `payment_intent_data.capture_method = 'manual'` and `setup_future_usage = 'off_session'`; names checked against the SDK's type definitions.
- **Checkout return without a website.** Stripe needs an https success URL, so it returns to the `checkout_return` Edge Function (no JWT), which 302-redirects into the app. It only redirects to `halt://`, `exp://`, `exps://` or `http://localhost` and a UUID booking id; anything else gets a plain "go back to the app" page. This replaces the PRD's web-build return page.
- **Checkout session expiry** is 31 minutes (Stripe's minimum is 30). The booking's own 10-minute `pending_payment` window is enforced by the scheduler, which expires the session and the booking; a payment that completes later is cancelled by the webhook.
- **Rejected bookings keep their hold** for 30 minutes so "Move my booking here" needs no second payment; after that the scheduler cancels the hold.
- **Pickup codes are not request-logged.** `issue_pickup_code` runs without a stored `request_id` response so the plaintext never lands in the database; retries just issue a new code (rate-limited).
- **Release verification window:** a correct pickup code or a logged ID check opens a 30-minute window (`bookings.release_verified_until`) in which bags can be released one by one.
- **AI models:** default `GEMINI_MODEL=gemini-3.5-flash-lite` (stable, free tier, accepts images, `thinkingLevel: minimal`), default `GROQ_MODEL=openai/gpt-oss-20b` (production, JSON mode). Both overridable by env. If Gemini rejects the JSON schema the call is retried in plain JSON mode; zod validates either way.
- **Gazetteer before geocoding:** well-known demo landmarks (Chennai airport, Central, Egmore, Koyambedu, Marina, Kapaleeshwarar/Mylapore, T Nagar, Santhome, King's Cross, Victoria, Heathrow, British Museum) resolve from a built-in table with real coordinates, so the demo never depends on a geocoder. Everything else goes to Google Geocoding (if keyed) or Photon.
- **Maps provider:** OpenStreetMap is used until Google keys are supplied (none were at build time). Server: Photon + straight-line × 1.4 at 20 km/h. App: Apple Maps on iOS, Leaflet in a WebView on Android (no Google key needed for the APK), react-leaflet on web, Photon autocomplete. Switching to Google is setting `GOOGLE_MAPS_KEY_SERVER` / `EXPO_PUBLIC_GOOGLE_MAPS_KEY_APP`.
- **Time zone of relative times:** the AI returns local wall-clock times ("21:00", "today/tomorrow", or minutes from now); the server resolves them in the departure market's time zone after geocoding.
- **Plan cache key** includes the normalised sentence, the corrected fields, the language, a rounded origin and the current hour; the raw sentence is never stored, only its hash and the parsed result.
- **Ranking:** score = minutes from the anchor (detour for "near last stop", travel to departure otherwise) + 6 per rating point below 5 + 40 × share of reviews with a penalty tag + a tiny price weight − 25 for 24/7 spots after 10 PM + 10 if the spot closes within 2 hours of collect-by. Featured only breaks ties.
- **Manual pick warning threshold:** the PRD's rule ("closes before collect-by + 30 min") would not show the banner in its own demo example (collect 5:40 PM, closes 7 PM). The app warns when a spot closes less than **90 minutes** after collect-by, and disables Reserve (offering "Collect by X instead") when it closes less than 30 minutes after.
- **"See all nearby"** lists every spot open at drop-off with free slots, including those that close too early (so the warning can be shown), sorted by distance to the anchor.
- **Scheduler without pg_cron:** the app calls `scheduler` (throttled to once a minute server-side) whenever bookings are read, per the PRD's fallback rule.
- **Overstay billing** uses the per-24-hour cap for every day in storage; the 7-day billing limit in POLICIES.md is applied manually by the Halt team (refund runbook), not in code.

## App

- **Host location pin:** set from GPS or by searching an address; dragging the pin was skipped (time) — the search covers the same need.
- **Payout statuses** show as chips (On hold / Available / Paid).
- **Collector sharing (P1)** is built: `set_collector` and the host sees the name.
- **Stripe Connect (P1)** is not built; host earnings stay in the in-app ledger.
- **Captcha (P1)**, **remote push (P2)** and **data export (P2)** are not built.

## Not verified at build time (needs the owner's keys)

- Verified live on 3 Dec 2026 (iOS simulator, Stripe sandbox): plan → reserve → Checkout → back in the app as `reserved`, with an INR manual-capture hold in `requires_capture`. That run found and fixed `new_booking_code()` calling `gen_random_bytes` without the `extensions` schema. Still to confirm: Billing meters in the sandbox and the AI eval pass rate (no Gemini/Groq keys yet).

## Design pass (marketplace style)

- **Look and feel** follows a marketplace/rental-app pattern (white canvas, big rounded photos, bold headings, coral primary action, sticky price bar, price pills on the map, list-row settings, floating "Switch to hosting" pill) while keeping Halt's own name, mark and colour. No third-party logos, fonts or assets are used; the system font stays.
- **Coral is for actions only.** Selection, toggles, timeline dots and secondary buttons use near-black, so the one primary action per screen stands out.
- **Photo placeholders:** seeded spots have no storefront photos, so cards show a soft tint per spot type with an outline icon instead of an empty box.
- **Map tiles:** OpenStreetMap standard tiles with attribution (CARTO basemaps now require an API key).
- **Mode toggle** is a two-option segmented control on the results screen ("Near Marina beach" / "Near Chennai Airport") instead of a text link; the plan chips moved behind a search-summary pill in the results header.
- **Preview mode** (sample data, no network) is offered only when Supabase is not configured, so the UI can be reviewed before keys exist. It is clearly labelled on every main screen and never available in a connected build.

## Halt for Teams: billing safeguards

- **Extensions respect the team cap:** extending a team booking checks the company's monthly bag-hour cap and active status. If it fails, the traveller is told to pay by card; the booking is never switched to card silently.
- **Cancelled teams are not metered:** a release for a cancelled team sends no meter events. It writes `team_unbilled` and flags the booking `team_canceled` (host share on hold) for follow-up. `past_due` teams are still metered, because Stripe retries the invoice.
- **Failed meter events are retried:**
  - `bags.meter_sent_at` records each bag that reached Stripe.
  - The scheduler resends unsent bags of released team bookings from the last 7 days, with the same `halt:bag:<bag id>` identifier.
  - The receipt shows "Billing to company pending" until every bag is sent.
