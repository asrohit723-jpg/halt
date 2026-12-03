# Halt — Build PRD for Claude Code

**Tagline:** Pause your bags, not your day.
**Deadline:** a working, end-to-end demo by Friday 4 Dec, 9 PM IST. Demo day is Saturday 5 Dec, 10 AM.
**Builder:** one person with Claude Code. Budget: zero. Every service must stay on a free tier.
**Version:** 3 (includes fixes from the external review).

---

## 0. How to work (read first)

1. **Do not stop to ask questions.** Every product decision is made in this document. Where something is unspecified, pick the simplest option that keeps the demo script (section 14) working, write the choice in `DECISIONS.md`, and continue.
2. **Build in the milestone order in section 13.** Each milestone ends with a check you must run. Do not start the next one until the check passes.
3. **Verify library APIs against current documentation before using them.** Do this for Expo, Supabase, Stripe, Gemini, Groq and Google Maps. Do not rely on memory for SDK versions, model IDs, event names or method names.
4. **The repo will be public.** Never commit a secret. Keep keys in `.env` (git-ignored) and Supabase function secrets, and ship a `.env.example`.
5. **Commit after every milestone** with a clear message.
6. **If a P1 or P2 item blocks you for more than 45 minutes, skip it** and note it in `DECISIONS.md`. P0 items may not be skipped.
7. When you need something only the owner can supply (section 1), print one clear list of what is missing and carry on with everything that does not depend on it.
8. **Never hold a traveller's bags hostage to a system failure.** If payment, AI or the network fails at pickup, there is always a path that releases the bags and records what happened.

---

## 1. What the owner supplies before you start

Put these in `.env` and in Supabase function secrets:

| Key | Where it comes from | Used by |
| --- | --- | --- |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | New Supabase project (free tier) | App |
| `SUPABASE_SERVICE_ROLE_KEY` | Same project | Edge Functions only |
| `STRIPE_PUBLISHABLE_KEY` | Stripe hackathon **sandbox** | App |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Same sandbox | Edge Functions only |
| `GEMINI_API_KEY` | Google AI Studio, free tier | Edge Functions only |
| `GROQ_API_KEY` | Groq console, free tier | Edge Functions only |
| `GOOGLE_MAPS_KEY_APP` | Google Maps Platform, restricted to the app and the web domain | App (map display, place autocomplete) |
| `GOOGLE_MAPS_KEY_SERVER` | Same, restricted to the needed APIs | Edge Functions (geocoding, travel time) |
| `QR_SIGNING_SECRET`, `CODE_PEPPER` | Generate two random 32-byte strings | Edge Functions only |
| `EXPO_PUBLIC_DEMO_MODE` | `true` for the demo build | App |
| A Mac with Xcode, and the owner's free Apple ID | The owner | Installing the iOS build on the iPhone |
| A free Expo account | expo.dev | Android APK build (EAS) and optional web hosting |

Model IDs go in env too (`GEMINI_MODEL`, `GROQ_MODEL`). Use the current fastest free-tier Gemini model that accepts images (a "flash" or "flash-lite" model), and a current free text model on Groq.

**Maps fallback:** Google Maps needs a billing account with a card. If the owner has not supplied the Maps keys by the time you reach milestone 4, use OpenStreetMap instead (MapLibre or Leaflet for display, Photon or Nominatim for geocoding, straight-line distance × 1.4 for travel time). Keep all map calls behind one `maps` module so the switch is one file. Record which one you used.

**Before demo day:** free Supabase projects pause when idle. Open the project dashboard on Friday night.

---

## 2. Product in one paragraph

Halt is a mobile and web app with two personas. A **traveller** types one sentence about their day ("2 bags, flight at 9 PM from Chennai airport, visiting Mylapore then Marina beach"). The AI works out when they must collect their bags to make the departure, and picks a verified café, restaurant, shop or hotel to hold them. The traveller reserves in three taps and pays only for the hours used. A **host** with spare space earns money per bag and gets extra visitors. Every hand-off is recorded: a signed QR code, a numbered tag on each bag, photos checked by AI, and a pickup code that only the traveller's phone shows. Stripe holds the card at booking and charges the exact amount at pickup.

---

## 3. Non-negotiable principles

### 3.0 AI is the product, not a feature

The judges' first criterion is that AI is the core. Halt is an **AI bag concierge**. Three AI jobs are deep and P0, one is light:

1. **Understands the day and plans it (deep).** One sentence in any language becomes a departure, a "collect by" time, and a choice of where the bags should go (sections 8.2 and 8.3).
2. **Re-plans by itself (deep).** When a host rejects or closes, when the traveller is running late, or when the plan changes (section 8.4).
3. **Checks the bags (deep).** Reads the tag and describes each bag at drop-off, then compares it at pickup (sections 8.5 and 8.6).
4. **Reads reviews (light).** One summary line per spot, and the ranking uses review tags (section 8.7).

The hard safety rules (hours, slots, money, release) stay in code. The AI chooses and phrases; it never decides a fact, a price or a release.

### 3.1 Fewest taps

| Flow | Maximum taps after inputs are filled |
| --- | --- |
| Traveller: find and reserve a spot | 3 (Find spots → Reserve → Pay) |
| Traveller: pick up | 1 (Show pickup code) |
| Host: check in a booking | 1 (Scan) + 0 per bag (the camera captures each bag automatically when it sees the tag) + 1 (Done) |
| Host: release a booking | 1 (Scan) + 6 digits + 0 per bag (auto-capture) |
| Host: accept or reject | 1 |
| Traveller: I'm running late | 1 |
| Switch persona | 2 |

Rules that make this possible:
- One primary button per screen, at the bottom, full width.
- Never show a form field the app can fill itself (location from GPS, currency from market, language from device).
- Smart defaults everywhere: bags = 1, drop-off = now.
- No confirmation dialogs except for cancel, reject, close-with-bags and delete account.
- Steppers and chips instead of typing wherever possible.
- Every screen works one-handed. Minimum tap target 48 px.

### 3.2 Plain design

- Light theme, one accent colour, large type, generous spacing. System font.
- Status shown with a word and a colour, never colour alone.
- Empty, loading and error states on every screen. Errors say what happened and what to do next.
- Skeleton loaders for lists. For AI calls, a progress line ("Reading your day…", "Finding spots…").

### 3.3 Safety first

Section 10 is mandatory, not optional polish.

---

## 4. Tech stack and platforms (fixed)

| Layer | Choice |
| --- | --- |
| App | Expo (React Native, TypeScript, expo-router) |
| Platforms for the demo | **iOS first** (the owner demos on an iPhone), plus an **Android APK** and an **Expo web build** hosted on a free host (EAS Hosting, Vercel or Netlify). All three come from the same codebase. See "iOS without a paid Apple account" below. |
| State and data | TanStack Query + Supabase JS client; Zustand for small local state; expo-secure-store for the pickup code |
| Backend | Supabase: Postgres, Auth, Storage, Realtime, Edge Functions (Deno/TypeScript), pg_cron |
| Payments | Stripe sandbox, **Stripe-hosted Checkout** (section 9) |
| AI | Gemini free tier (text and image). Groq free tier as automatic text fallback |
| Maps | Google Maps (or the OpenStreetMap fallback in section 1), behind one `maps` module |
| Camera and QR | expo-camera with live barcode scanning |
| Validation | zod on every Edge Function input and every AI output |
| i18n | i18next, device language by default. Ship `en`, `hi`, `ta`, `de` |

**iOS without a paid Apple account (P0).** The owner has no $99 Apple Developer membership. Two ways to run on the iPhone, both free:

1. **Primary: Release build installed from Xcode.** On a Mac with Xcode, sign in with the owner's free Apple ID, run `npx expo prebuild` and then `npx expo run:ios --device --configuration Release`. The JavaScript is bundled inside the app, so it runs without the laptop or venue Wi-Fi. A free-account install expires after 7 days, which covers Saturday. On the iPhone, trust the developer profile under Settings → General → VPN & Device Management.
2. **Fallback: Expo Go.** Install Expo Go from the App Store and open the project from `npx expo start --tunnel`. This needs the laptop running and internet on both devices; use the phone's hotspot if the venue Wi-Fi blocks it.

**To keep both paths working, every library must run in Expo Go.** No custom native modules, no config plugins that Expo Go lacks, no Stripe React Native SDK. Check each new dependency against this rule before adding it, and record the check in `DECISIONS.md`.

iOS-specific requirements:
- Camera, photo library and location permission strings in `app.json` (`NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`, `NSLocationWhenInUseUsageDescription`), written in plain words.
- On iOS, the map uses the default Apple Maps provider in `react-native-maps` (works in Expo Go with no key). Places autocomplete, geocoding and travel time still use the Google APIs over HTTP, or the OpenStreetMap fallback.
- Respect the safe area, the notch and the home indicator on every screen. Test on the owner's iPhone, not only the simulator.
- Bundle identifier `com.halt.app` (or any unique ID the free Apple ID accepts).

**Web build scope:** the traveller persona must work fully on web. Host scanning must work on iOS and Android; on web it is best-effort. Use a platform-specific map component (native maps on iOS and Android, a JS map on web).

**Payments decision:** use Stripe-hosted Checkout as the only payment UI. On iOS and Android, open it with `expo-web-browser`'s auth session. Stripe needs an https success URL, so point it to a small return page on the web build (`/checkout-return?booking={id}`) that immediately redirects to the app's URL built with `Linking.createURL('booking/{id}')`. That URL is `exp://…` in Expo Go and `halt://…` in the installed build, so the same code works in both. On web, the return page simply opens the booking. Do not attempt Stripe's native payment sheet.

**Notifications:** Supabase Realtime plus local notifications for all in-app alerts (P0). Remote push is P2.

---

## 5. Personas and navigation

One account, two modes, like Airbnb. The app opens in the mode last used. New users start as travellers.

**Traveller mode: 3 tabs**
1. **Home**: the one-sentence box and, if there is an active booking, a large status card above it.
2. **Bookings**: active first, then past.
3. **Profile**: language, display currency, Halt Credits, "Switch to hosting", terms, delete account, sign out.

**Host mode: 4 tabs**
1. **Today**: pending requests, arrivals, bags held, pickups due, late travellers, and a "We're full" switch with an "In use outside Halt" stepper.
2. **Scan**: the centre tab, opens the camera immediately.
3. **Earnings**: this month's bags, earnings, Halt visitors, payout status.
4. **My spot**: hours, "Closed today" switch, capacity, offer, photos.

**Switching:** Profile → "Switch to hosting". If the user has no spot, this opens host onboarding (section 7.1). Host mode has "Switch to travelling" in My spot.

**Sign-up and sign-in:** one screen with email and password and one button, "Continue". It signs in if the account exists and creates it if not. Email confirmation is off in Supabase, so a judge can sign up in ten seconds. Under the button: one checkbox, "I agree to the Terms and Privacy Policy" (links to in-app pages built from `POLICIES.md`), which covers photo, location and AI processing. Required for new accounts only.

**Demo buttons:** only in builds where `EXPO_PUBLIC_DEMO_MODE=true`, show "Demo traveller (Anna)" and "Demo host (Marina Café)". They sign in to seeded accounts marked `is_demo = true`.

---

## 6. Traveller flows

### 6.1 Plan and reserve (P0)

**Home screen: one box.**
- Heading: "Tell Halt about your day".
- One large text box. Placeholder: "2 bags, flight from Chennai airport at 9 PM, visiting Mylapore temple then Marina beach". The keyboard microphone gives voice input for free.
- Button: **Find spots**. While working, show "Reading your day…" then "Finding spots…".
- The AI fills five chips under the box, each tappable to correct:
  - **Leaving from** (Places autocomplete)
  - **Departure**: time plus transport type, for example "9:00 PM · domestic flight" (time picker, type chips: domestic flight, international flight, train, bus, other)
  - **Collect bags by**: computed in code (section 8.3), for example "5:40 PM". Tapping it shows the breakdown: "9:00 PM flight − 2 h check-in − 50 min to the airport − 15 min margin". The traveller can move it earlier, never later than the computed time without a warning.
  - **Bags** (stepper)
  - **Stops** (editable list)
- If the AI cannot find the departure point or time, it asks one short question in the same box, for example "Where are you leaving from, and when?" It never shows an error for a vague sentence.
- If the stated time is already past today ("9 PM" when it is 10 PM), assume tomorrow and highlight the Departure chip so the traveller notices.
- A small "Fill in manually" link shows the five fields as a plain form, for users who prefer it and as a fallback if the AI is down.

**Results screen:**
- Top line, one sentence: which mode was chosen and why. Example: "Your last stop is far from the airport, so drop near Marina beach and go straight to your flight."
- A toggle under it: **"Near my departure instead"** (or "Near my last stop instead"). Switching re-ranks instantly from the cached candidates, with no new AI call needed for the ranking.
- Three spot cards, best first. Each card shows: name, type, storefront photo, travel time from the anchor point, open-until time, rating, reason line (section 8.2 step 5), review summary line, price estimate for this stay, free slots, any host offer, and a "Featured" badge if earned.
- A map above the cards with the three pins, the departure point and the stops. Before booking, pins are approximate (about 100 m); the exact address appears after booking.
- Each card has one button: **Reserve**.
- A "See all nearby" link opens a list and map of every spot that passes the hard filters.

**Manual pick warning:** if the traveller opens a spot that closes before their collect-by time plus 30 minutes, show a red banner: "Beware: this shop closes at 7:00 PM. You need to collect by 5:40 PM, which leaves little room if you're late." If it closes before the collect-by time itself, Reserve is disabled and two buttons appear: "Collect by 6:30 PM instead" and "Choose another spot".

**Reserve screen (one screen):**
- Summary: spot, bags, drop-off and collect-by times, estimated price.
- Hold explanation, in plain words: "We place a temporary hold of ₹597 on your card. You only pay for the hours you use, from ₹98 for 2 bags. Your bank releases the rest automatically, usually within a few days."
- One line above the button: "No weapons, drugs, perishables or valuables over ₹10,000. Hosts don't open bags. One bag = one slot, up to 23 kg." with a link to the full terms. Tapping Pay confirms this.
- Button: **Pay**. This creates a `pending_payment` booking that holds the slots for 10 minutes and opens Stripe Checkout (section 9.1).
- If Checkout is not completed within 10 minutes, the booking expires and the slots are freed.

**After payment, the booking card shows:**
- Status chip: Reserved / Confirmed / Rejected.
- If still Reserved (host has not answered): "The host hasn't confirmed yet. You can call them." with a **Call** button.
- The exact address and a **Directions** button.
- The booking QR code and a 6-character **booking code** (for example `K7M2QX`), both available offline. A hint: "Take a screenshot in case your phone dies."
- **Cancel** (free until check-in).

**If the host rejects or closes:** the AI re-plans (section 8.4) and shows one card with one button, "Move my booking here". The same hold moves with it. No second payment.

### 6.2 Drop-off (P0)

The traveller shows the QR code. The host does the rest. The traveller's screen updates live as each bag is tagged: "Bag 1 stored · HT-7K2M9Q · blue hard-shell suitcase". When check-in completes, the traveller app requests its **pickup code** (section 7.4) and saves it on the device.

### 6.3 While stored (P0)

The booking card shows: a live running price, the collect-by time, the spot's closing time for this booking, and the **custody timeline** (every event with its time).

- **Reminders** (local notifications): 3 hours, 1 hour and 30 minutes before the latest safe pickup time. Each says when to leave, using live travel time from the traveller's current location if location permission is granted, otherwise from their last planned stop.
- **I'm running late (1 tap):** sends the host the traveller's ETA. The host sees it on Today and can reply with one tap: "I'll wait until 11:45 PM" or "I can't wait". The traveller sees the reply.
- **Extend stay (P0):** pick a new collect-by time. Allowed only if the spot is open until then and slots are free. Any amount beyond the original hold is charged to the saved card at release (section 9.1).
- **Overnight rule:** if the spot closes with bags inside, the bags stay secured until the next opening. Billing continues but never exceeds the daily cap per bag per 24 hours. The card shows "Next pickup: tomorrow 8:00 AM", the host's number, and "Re-plan my trip".
- **Share with a collector (P1):** "Someone else is collecting" lets the booker enter the collector's name. The host sees it on the booking. The booker shares the pickup code with them directly.

### 6.4 Pickup (P0)

The traveller taps **Show pickup code**. The screen shows the booking QR and the 6-digit pickup code in large digits. This works offline: the code is in secure storage on the phone. The host scans the QR and types the code the traveller reads out. The host never sees the code until the traveller says it.

**Partial pickup:** the traveller can take some bags and leave the rest. Each bag is released and priced on its own. The booking stays open (`partially_released`) until the last bag leaves.

When the last bag is released, the screen shows "Paid ₹298 · Bags released · Hold of ₹597 released" with a receipt, then the review prompt.

### 6.5 Review (P0)

One screen: star rating (1 tap), optional tag chips, optional comment, Submit. Tags: `friendly`, `careful`, `easy_to_find`, `great_food`, `closed_early`, `refused_bag`, `kept_waiting`, `hard_to_find`.

Only one review per released booking, only by the booker, and never by the spot's owner.

### 6.6 Report a problem (P0)

On any receipt, for 24 hours after the last release: **Report a problem**. Choose a type (damaged, missing item, wrong bag, host behaviour, other), add a description and optional photos. This creates a report, flags the booking, and keeps the host's payout on hold. Resolution follows `POLICIES.md`.

### 6.7 Cancel, late arrival and no-show (P0)

- Cancel before check-in: the hold is cancelled in full and slots are freed.
- 15 minutes after the drop-off time with no check-in: a reminder with an "I'm running late" button.
- No-show: 60 minutes after the drop-off time with no check-in and no "running late", the booking becomes `expired`, slots are freed and the hold is cancelled. "Running late" extends the drop-off window up to 2 hours.

---

## 7. Host flows

### 7.1 Onboarding (P0), one screen

- Spot name (max 60 characters).
- Type chips: Café, Restaurant, Hotel, Shop, Other.
- Location: pin pre-set from GPS, draggable. Exact address. Landmark line (optional): "Next to the bus stand".
- Hours chips: "24/7", "9 AM–9 PM", "10 AM–10 PM", "Custom" (per-day editor).
- Capacity stepper: number of bags, default 10.
- Contact phone (international format).
- Storefront photo and storage-area photo (camera).
- Button: **Submit for review**.

Status is `pending` until approved. A pending spot is not shown to travellers. Approval is a flag set by the Halt team in the Supabase dashboard (seed data is already approved). One new spot per user per day.

### 7.2 Respond to a request (P0)

A new reservation appears at the top of Today with **Accept** and **Reject**. Doing nothing is allowed: the booking stays `reserved` and the traveller sees the host's phone number. A reminder goes to the host 30 minutes before the drop-off time.

### 7.3 Check-in (P0)

1. Scan tab → scan the traveller's booking QR (or type the booking code). The app shows the booker's first name and bag count.
2. For each bag: attach a numbered Halt tag and point the camera at the bag. When the camera detects the tag's QR, it captures the photo automatically. The server links the tag and runs the AI bag check (section 8.5), which confirms the tag text and writes a short description, for example "Blue hard-shell suitcase, red ribbon". The app shows "Bag 1 of 2 linked" and moves on.
3. If the tag QR cannot be detected, the host takes the photo manually and types the code. Both paths are equal.
4. After the last bag, tap **Done**.

**Metering starts at the first linked bag.** Each bag is its own custody event. If the host's phone dies or the app closes, check-in auto-completes 5 minutes after the last activity with the bags linked so far, and both sides are notified.

**Bag count changes:** the host can lower the count with "Fewer bags than booked". A higher count sends the traveller a one-tap approval and needs free slots.

### 7.4 Release (P0)

1. Scan tab → scan the booking QR (or type the booking code).
2. Enter the 6-digit pickup code the traveller reads out.
3. The app lists the bags. The host taps which bags are leaving (all are selected by default), then points the camera at each. Auto-capture on the tag QR, as at check-in. Each photo is matched to its tag and compared with the check-in photo (section 8.6). Both photos are shown side by side.
4. Each matched bag is released. When the last bag leaves, the server captures the payment and the screen shows "Released. You earned ₹149."

**Pickup code rules:**
- Created by the server when the traveller app requests it after check-in. Only its hash is stored. The plaintext is returned once to the booker's session and kept in secure storage on their phone.
- Valid until the last bag is released or 72 hours pass.
- After 3 wrong entries the code is invalidated. The traveller taps "New code" in the app. At most 3 new codes per hour; after that the booking is flagged and only the dead-phone fallback works.

**Dead-phone fallback (P0):** "Traveller can't open the app" → host types the booking code, checks that the name on the traveller's photo ID matches the booking name, and taps "ID checked". The app does not photograph or store the ID. The release proceeds with bag photos, is logged as a manual release, flags the booking, and notifies the traveller in the app.

**If payment capture fails:** release the bags anyway, mark the booking `payment_failed`, retry the charge with the saved card, and block the traveller from new bookings until it is settled. The host is paid from Halt's side regardless.

### 7.5 My spot (P0)

- Hours editor, capacity stepper, offer text (max 80 characters, no links), photos.
- **"Closed today" and hours changes while bags or bookings are active:** the app warns "You have 2 bags inside and 1 booking arriving." Choices: "I'll stay open until 11:30 PM" (sets a handover time on those bookings) or, for bookings not yet checked in, "Move them to another spot" (triggers AI re-planning for those travellers). A spot with bags inside cannot close until they are collected or a handover time is set.
- Each booking keeps a snapshot of the closing time it was made with, so a later hours change never breaks an active booking.

### 7.6 Today: capacity outside Halt (P0)

- **We're full:** one switch, hides the spot for new bookings for the rest of the day.
- **In use outside Halt:** a stepper for bags the host is holding for walk-in customers. These are subtracted from free slots.

### 7.7 Earnings (P0)

This month: bags stored, earnings, **Halt visitors** (distinct travellers who came to the spot). A list of payouts with status `on hold` (24 hours after release, longer if flagged) or `available`.

---

## 8. Core logic

### 8.1 Hard filters (code, never AI)

A spot can be shown or booked only if all of these are true:
1. It is `approved`, not closed today and not marked full today.
2. It is open at the drop-off time.
3. It is open at the collect-by time plus 60 minutes of slack. If no spot passes, relax to 30 minutes and show the warning in section 6.1.
4. Free slots for the whole window are at least the number of bags. Free slots = capacity − bags held outside Halt − bags in bookings with status `pending_payment`, `reserved`, `confirmed`, `checked_in`, `partially_released` or `overstay` whose window overlaps.

For departures after 10 PM, 24/7 spots get a strong ranking boost.

**Reserving is atomic.** One Postgres function locks the spot row, re-checks the filters and inserts the `pending_payment` booking, so two people cannot take the last slots.

**Hours:** stored per weekday in the spot's own time zone. A closing time earlier than the opening time means it closes after midnight, and that spill counts as opening hours for the early part of the next day (Monday 18:00–02:00 means open Tuesday 00:00–02:00). Write a unit test for this. All timestamps are stored in UTC.

### 8.2 AI planner (Edge Function `plan`)

1. **Understand.** Send the traveller's sentence to Gemini with a strict JSON schema. Get back: departure place, departure time, transport type, number of bags, ordered stops with any stated times, language, and a `missing` list. If `missing` is not empty, return one short follow-up question. Resolve relative times ("tonight", "in 3 hours") in the **departure place's time zone**, using the current time the server knows. The raw sentence is used only in this call and is never stored.
2. **Locate.** Geocode the stops and the departure point.
3. **Compute collect-by** (section 8.3).
4. **Candidates.** In code, find spots that pass the hard filters near two anchors: the departure point and the last stop. Compute the detour and travel time to the departure for each, using Google travel time, otherwise straight-line distance × 1.4 at 20 km/h for driving and 4 km/h for walking.
5. **Decide.** Send structured candidates (IDs, numbers, flags; no names, phones or raw user text) to Gemini. It returns: the mode (`near_departure` or `near_last_stop`), the top three spot IDs, up to two **reason codes** per spot from a fixed list (`open_late`, `open_24_7`, `short_detour`, `near_last_stop`, `near_departure`, `top_rated`, `has_offer`, `careful_reviews`), and a one-sentence explanation in the traveller's language. Validate with zod. Reject IDs not in the candidate list. **Reason lines are built in code** from the reason codes and the spot's real fields ("Open till 12:00 AM · 6 min from Marina beach"). If the explanation sentence contains a number or time that is not in the inputs, replace it with a template sentence.
6. **Fallbacks.** Timeout 4 seconds per call. If Gemini fails or returns invalid output, try Groq. If that fails too, rank in code: choose `near_last_stop` when the last stop is more than 20 minutes from the departure and ends within 2 hours of the collect-by time, otherwise `near_departure`; sort by detour, then rating, then review penalties. **The results screen must never fail because the AI did.**
7. **Cache** the parse and the candidate set for 10 minutes, keyed by a hash of the normalised sentence and the current hour, so repeated tries and the mode toggle cost no AI calls.

Ranking inputs, in order: detour minutes, rating, penalty for `closed_early`, `refused_bag` and `kept_waiting` tags, price, 24/7 boost after 10 PM. "Featured" is a tie-breaker only.

### 8.3 Collect-by time (code)

`collect_by = departure_time − check_in_buffer − travel_time(spot → departure point) − safety_margin`

| Transport | Check-in buffer |
| --- | --- |
| International flight | 3 h |
| Domestic flight | 2 h |
| Train | 45 min |
| Bus | 30 min |
| Other | 15 min |

Safety margin: 15 minutes. Buffers and margin are stored per market in `markets.transport_buffers` (JSON), so each country can tune them. For each candidate spot, compute its own collect-by time and use it in the filters and the price estimate.

### 8.4 AI re-planning (Edge Function `replan`)

The booking stores only the **parsed** plan (departure, transport, stops, collect-by) in `plan_context`. The AI re-runs the planner without being asked when:

- **The host rejects**, or closes, or marks full, before check-in: "Marina Café can't take your bags. Sea View Hotel is 4 minutes further and open all night." Button: **Move my booking**.
- **The traveller taps I'm running late or Extend** and the spot will close first: offer the latest safe pickup time, a handover request to the host, or a different spot.
- **A reminder fires** (section 6.3): the reminder text includes when to leave.

A move keeps the same card hold. The same fallbacks as section 8.2 apply.

### 8.5 AI bag check at drop-off (Edge Function `check_bag`)

One call per bag at check-in. Input: the photo and the tag code read from the QR (if any). Output (strict JSON): `tag_text` (the code visible on the tag, or null), `matches_qr` (yes / no / unsure), `description` (max 60 characters: colour, type, visible marks), `contains_person_or_document` (boolean). Store the description on the bag. If `contains_person_or_document` is true, ask the host to retake the photo framing only the bag. Tag codes follow `HT-` plus 6 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, must exist in `tags` and be unused. Resize photos to 1024 px on the device before upload.

### 8.6 AI bag check at pickup (Edge Function `compare_bag_photos`)

Send the check-in photo, the pickup photo and the stored description. Get back (strict JSON): `same_bag` (yes / no / unsure), `visible_change` (none / minor / major), and a note (max 80 characters). Show it under the two photos and write it to the custody timeline.

This check is **advisory** and never blocks a release. A "no" or "major" result flags the booking and keeps the host's payout on hold. **The flag clears automatically after 24 hours** unless the traveller taps Report a problem. If the AI call fails, note "AI check unavailable" and continue.

### 8.7 AI review summary (Edge Function `summarise_reviews`)

Runs when a review is added. Send the latest 30 reviews (each comment cut to 300 characters, links removed, wrapped as data) and the tag counts. Get back one line of at most 90 characters, warnings first, for example "Often closes before the listed time." Validate the length and reject output that contains links. Store it on the spot. Translate on display with a cached translation.

### 8.8 Featured badge

A spot is Featured when its rating is above 4.5, it has at least 20 reviews from released bookings of at least 1 hour, and fewer than 10% of its reviews carry `closed_early` or `refused_bag`. Recomputed when a review is added. Lost automatically. Hosts cannot pay for it.

### 8.9 Pricing

Prices live in the `markets` table. Prices are **tax-inclusive**; the receipt shows the tax portion as a line ("incl. GST 18%: ₹45"). Seeded values:

| Market | Currency | First 2 hours per bag | Each further hour | Daily cap per bag | Host minimum per bag | Tax rate |
| --- | --- | --- | --- | --- | --- | --- |
| IN | INR | 49 | 25 | 199 | 25 | 18% |
| GB | GBP | 3.00 | 1.50 | 9.00 | 1.50 | 20% |

Rules: any part of an hour counts as a full hour. The cap applies to each 24-hour block. Each bag is priced from its own check-in to its own release. Examples for one bag in India: 2 hours = ₹49, 6 hours = ₹149, 8 hours or more = ₹199.

The price is **always computed on the server**. The app only displays it.

**Revenue split:** on the price excluding tax, 50% to the host and 50% to Halt, with the host never getting less than the market's minimum per bag. Stripe fees are recorded separately and paid from Halt's share. Write both sides to `ledger_entries`. Host earnings are `on_hold` for 24 hours after release (longer while flagged), then `available`.

**Currency (MVP):** charge in the market's currency. Show an approximate figure in the traveller's display currency from a small static rates table, labelled "approx.".

---

## 9. Payments with Stripe

### 9.1 P0: hold, capture and the edge cases

1. **At Pay.** The server reserves the slots (`pending_payment`, 10 minutes), creates or reuses the Stripe Customer, and creates a Checkout Session in payment mode with: manual capture on the payment intent, the card saved for later off-session use, the booking ID in metadata, and success and cancel URLs back into the app. Hold amount = **daily cap × bags × (planned days + 1)**, at most 3 days.
2. **Booking confirmation comes from the webhook.** On the Checkout completion event, check that the payment intent is authorised and waiting for capture, then move the booking from `pending_payment` to `reserved` and notify the host. If the booking had expired in the meantime, cancel the payment intent and tell the traveller. The app also polls the booking once on return from Checkout in case the webhook is slow.
3. **At release.** When the last bag leaves, the server sums the per-bag prices, subtracts any credits (9.2), and captures that amount (one capture per payment intent). Use the **capture response** to update the host's screen immediately; the webhook reconciles afterwards.
4. **Above the hold** (extension, overnight, overstay): capture the full hold, then charge the remainder off-session to the saved card. If that fails, apply the `payment_failed` rule in section 7.4.
5. **Cancel, reject without a move, no-show, pending payment expiry:** cancel the payment intent.
6. **Webhook (`stripe_webhook`).** Verify the signature with the **async** verification method (required in Deno). Handle: checkout completed, payment authorised, payment succeeded, payment cancelled, payment failed. Events can arrive out of order or twice: store processed event IDs, and only move a booking forward in its state machine, never backward.
7. **Idempotency keys** on every Stripe write, derived from the booking ID and the action.
8. If the final amount is below Stripe's minimum charge for the currency, capture the minimum and note it on the receipt.
9. Overstay: at 72 hours after check-in, the booking becomes `overstay`. Policy is in `POLICIES.md`.

Check the current Stripe documentation for the exact parameter and event names. Confirm in the sandbox that manual capture works in INR. If it does not, switch the IN market's charge currency to one that works and record it.

### 9.2 P0: Halt Credits (prepaid top-ups)

Credits match our track (usage-based billing with credits and top-ups).

Profile → Credits → buy a pack (₹500 or ₹1,000 in India, £5 or £10 in the UK) through Stripe Checkout. On the webhook, add to the user's balance **in that currency**. Credits only apply to bookings in the same currency. At release, use credits first and capture only the remainder; if credits cover everything, cancel the hold. Show the balance on Home and the split on the receipt ("₹200 from credits, ₹98 from card").

Credits are an in-app ledger funded through Stripe. Say so honestly in the README; do not describe them as Stripe Billing credits.

### 9.3 P0: usage meter

At each bag release, send a Stripe Billing **meter event** with the bag-hours used, tied to the Stripe Customer, so metered usage is visible in the Stripe dashboard. Check the current Stripe Billing documentation for meters. If meters are not available in the sandbox, log it in `DECISIONS.md` and continue.

### 9.4 P1: host payouts with Stripe Connect

Onboard a host as a connected account and transfer the host's share when it becomes `available`. If Connect is not enabled for this sandbox, keep the in-app ledger.

### 9.5 How Stripe makes Halt money (for the README)

| Stripe product | Job in Halt |
| --- | --- |
| Checkout with manual capture | Hold at booking, exact usage charge at pickup |
| Saved payment method | Extensions, overnight stays and overstays beyond the hold |
| Webhooks | Confirm bookings and reconcile every payment |
| Customers | One per traveller, links holds, credits and usage |
| Checkout (credit packs) | Prepaid top-ups |
| Billing meters | Records every bag-hour as usage |
| Radar (default rules) | Blocks card testing and fraud |
| Connect (P1) | Pays the host's share, keeps our commission |

---

## 10. Security (mandatory)

**Secrets and keys**
- The Stripe secret key, service-role key, Gemini key, Groq key and server Maps key exist only in Edge Function secrets. The app holds only the Supabase anon key, the Stripe publishable key and the restricted app Maps key.
- `.env` is git-ignored. Add a pre-commit check that fails if a string matching a secret pattern is staged.

**Database**
- Row Level Security is on for every table, with no exceptions.
- **Public spot data** (`spots`): name, type, approximate coordinates, hours, rating, summary, offer, storefront photo. Readable by anyone signed in, for approved spots only.
- **Private spot data** (`spot_private`): exact address, exact coordinates, phone, storage photo. Readable only by the owner and by travellers with an active booking at that spot.
- A traveller reads only their own bookings, bags, payments and timeline. A host reads only bookings for spots they own, and sees only the booker's first name and collector name.
- The app has **no direct write access** to `bookings`, `bags`, `payments`, `ledger_entries`, `custody_events`, `pickup_codes`, `tags`, `credit_balances`, `reports` or `request_log`. Every change goes through an Edge Function that checks who is calling.
- `custody_events` is append-only. No update or delete policy exists.
- **Realtime** respects RLS. Write a test that a second traveller receives no events for another traveller's booking.

**Money**
- Amounts are computed on the server only. The app never sends a price.
- Card details never touch our code or database. Stripe Checkout collects them.
- Webhook signatures are verified. Unverified calls are rejected.

**Custody**
- The booking QR holds the booking ID plus an HMAC signature made with `QR_SIGNING_SECRET`. The server rejects any QR with a bad signature, and any scan by a host who does not own the spot.
- The pickup code is 6 random digits from a cryptographic generator. Only its hash (with `CODE_PEPPER`) is stored. It is given only to the booker's session. Rules are in section 7.4.
- Release of each bag requires: a valid QR or booking code, the correct pickup code (or a logged dead-phone release), and that bag's tag matched.

**Every mutating call**
- Requires a client-generated `request_id` (UUID). The server stores it with the response in `request_log` for 24 hours and returns the saved response on a repeat, so double taps and retries never create duplicates.
- Validates its input with zod and rejects unknown fields.

**Files**
- Photos go in a private bucket. Access is by signed URL valid for 10 minutes. Upload size is capped at 2 MB and the type is checked.
- Photos are deleted after the market's `photo_retention_days` (default 30), or 90 days for flagged bookings.

**Abuse**
- Rate limits: `plan` 10 per minute per user; Pay (Checkout creation) 3 per minute per user and 10 per hour per IP; at most 3 open `pending_payment` bookings per user; new pickup codes 3 per hour; spot creation 1 per day per user. Keep Supabase Auth's built-in sign-up rate limits on. Stripe Radar default rules stay on.
- Captcha on sign-up (Supabase supports hCaptcha and Turnstile): P1.
- Text from users, reviews, spot names and offers is treated as data in AI prompts: length-capped, links removed, wrapped in clear delimiters. System instructions are fixed on the server. AI output is validated before use. The AI can never trigger a payment, a release or a database write.
- No names, phone numbers or emails are sent to AI providers. Only bag photos are sent, framed to the bag.
- Logs contain no card data, pickup codes, tokens or full phone numbers.

**Demo tools**
- Demo buttons exist only in builds with `EXPO_PUBLIC_DEMO_MODE=true`.
- `demo_shift_time` works only on bookings whose traveller has `is_demo = true`, and is checked on the server.

**Account deletion (P0)**
- Profile → Delete account (with confirmation). Blocked while bags are stored or a payment is unpaid. Otherwise: delete the profile and photos, anonymise bookings and reviews, and sign out. Data export is P2.

---

## 11. Data model

All tables have `id uuid`, `created_at`, and RLS. Times are `timestamptz` in UTC.

- **profiles**: `user_id`, `name`, `phone`, `language`, `display_currency`, `stripe_customer_id`, `last_mode`, `is_demo`, `terms_accepted_at`, `blocked_reason`.
- **markets**: `code`, `currency`, `first_block_price`, `first_block_hours`, `hourly_price`, `daily_cap`, `host_min_per_bag`, `tax_rate`, `languages`, `transport_buffers` (json), `safety_margin_min`, `photo_retention_days`.
- **spots** (public): `owner_id`, `market_code`, `name`, `type`, `lat_approx`, `lng_approx`, `landmark`, `timezone`, `capacity`, `status` (`pending`/`approved`/`suspended`), `closed_today_date`, `full_today_date`, `held_outside_halt`, `offer_text`, `storefront_photo`, `rating_avg`, `rating_count`, `ai_summary`, `is_featured`, `is_24h`.
- **spot_private**: `spot_id`, `address`, `lat`, `lng`, `phone`, `storage_photo`.
- **spot_hours**: `spot_id`, `weekday`, `opens`, `closes`.
- **bookings**: `traveller_id`, `spot_id`, `booking_code`, `bag_count`, `drop_at`, `collect_by`, `departure_at`, `transport_type`, `closes_at_snapshot`, `handover_until`, `status`, `host_response` (`none`/`accepted`/`rejected`), `checked_in_at`, `released_at`, `final_amount`, `currency`, `credits_used`, `plan_context` (json, parsed fields only), `collector_name`, `late_eta`, `host_wait_until`, `flagged`, `flag_reason`, `flag_clears_at`, `manual_release`.
- **bags**: `booking_id`, `tag_code`, `description`, `checkin_photo`, `checked_in_at`, `pickup_photo`, `ai_check` (json), `released_at`, `amount`.
- **tags**: `code`, `used_by_bag_id` (nullable). Seed 200 codes.
- **custody_events**: `booking_id`, `bag_id` (nullable), `type`, `actor_id`, `detail` (json).
- **pickup_codes**: `booking_id`, `code_hash`, `attempts`, `invalidated_at`, `used_at`, `expires_at`.
- **payments**: `booking_id`, `stripe_checkout_session_id`, `stripe_payment_intent_id`, `kind` (`hold`/`overage`/`credit_pack`), `status`, `held_amount`, `captured_amount`, `currency`.
- **stripe_events**: `event_id`, `type`, `processed_at`.
- **credit_balances**: `user_id`, `currency`, `amount`.
- **credit_transactions**: `user_id`, `currency`, `amount` (+/−), `reason`, `booking_id` (nullable), `stripe_payment_intent_id` (nullable).
- **ledger_entries**: `booking_id`, `party` (`host`/`platform`/`stripe_fee`), `amount`, `currency`, `status` (`on_hold`/`available`/`paid`), `available_at`.
- **reviews**: `booking_id` (unique), `spot_id`, `author_id`, `stars`, `tags` (text[]), `comment`, `language`.
- **reports**: `booking_id`, `reporter_id`, `type`, `description`, `photos` (text[]), `status` (`open`/`resolved`), `resolution`, `resolved_at`.
- **request_log**: `request_id`, `user_id`, `function`, `response` (json), `expires_at`.
- **ai_runs**: `function`, `provider`, `model`, `latency_ms`, `outcome` (`ok`/`invalid`/`timeout`/`fallback_groq`/`fallback_code`), `input_hash`.

**Booking states:**
`pending_payment` → `reserved` → `confirmed` (optional) → `checked_in` → `partially_released` (optional) → `released`.
From `checked_in` or `partially_released`, a booking can also become `overstay`, which then ends in `released`.
Side exits: `rejected`, `cancelled`, `expired`, `payment_failed` (bags released, money owed).
`flagged` is a separate boolean, not a state, because it can apply in any state.
Allowed transitions are enforced in one database function; any other transition is rejected.

Indexes: spots on (`market_code`, `status`) and on (`lat_approx`, `lng_approx`); bookings on (`spot_id`, `drop_at`, `collect_by`) and on (`traveller_id`, `status`); `request_log.request_id` unique; `stripe_events.event_id` unique.

---

## 12. Edge Functions

| Function | Caller | Does |
| --- | --- | --- |
| `plan` | Traveller | Sections 8.2 and 8.3 |
| `start_checkout` | Traveller | Atomic slot lock (`pending_payment`), Checkout Session, returns its URL |
| `stripe_webhook` | Stripe | Section 9.1 |
| `host_respond` | Host | Accept or reject. On reject, calls `replan` |
| `move_booking` | Traveller | Moves a booking and its hold to another spot |
| `cancel_booking` | Traveller | Cancels and releases the hold |
| `running_late` | Traveller | Sends an ETA to the host, extends the drop-off window |
| `host_wait_reply` | Host | "I'll wait until X" or "I can't wait" |
| `extend_booking` | Traveller | New collect-by time, after filter checks |
| `approve_bag_change` | Traveller | Approves a higher bag count |
| `checkin_scan` | Host | Verifies the QR or booking code and ownership, returns the booking |
| `check_bag` | Host | Section 8.5, links a bag, starts the meter on the first bag |
| `checkin_complete` | Host or scheduler | Completes check-in, writes the receipt |
| `issue_pickup_code` | Traveller | Creates a pickup code, returns it once; also "New code" |
| `pickup_start` | Host | Verifies the QR or booking code and the pickup code |
| `release_bag` | Host | Section 8.6 for one bag, prices it; on the last bag, captures payment |
| `manual_release` | Host | Dead-phone fallback |
| `replan` | System and traveller | Section 8.4 |
| `submit_review` | Traveller | Saves the review, updates rating, summary and Featured |
| `report_problem` | Traveller | Creates a report and flags the booking |
| `spot_upsert` | Host | Creates or edits a spot, including the close-with-bags rules |
| `set_capacity_today` | Host | "We're full" and "In use outside Halt" |
| `buy_credits` | Traveller | Checkout Session for a credit pack |
| `delete_account` | Traveller | Section 10 |
| `demo_shift_time` | Demo accounts only | Moves a booking's check-in back by N hours |

**Scheduled jobs (pg_cron, every 5 minutes):**
- Expire `pending_payment` bookings older than 10 minutes and cancel their holds.
- Late-arrival reminder at drop-off + 15 minutes; no-show expiry at drop-off + 60 minutes (or the extended window).
- Host reminder 30 minutes before drop-off.
- Auto-complete check-ins idle for 5 minutes.
- Pickup reminders at 3 hours, 1 hour and 30 minutes before the latest safe pickup time.
- Mark `overstay` at 72 hours after check-in.
- Clear AI flags after 24 hours where no report exists.
- Move ledger entries from `on_hold` to `available`.
- Delete photos past their retention period.
- Delete expired `request_log` rows.

If pg_cron is unavailable, run the same checks whenever a booking is read.

---

## 13. Build order and checks

| # | Milestone | Priority | Check before moving on |
| --- | --- | --- | --- |
| 1 | Repo, Expo app running on the owner's iPhone (Expo Go), Android and web, navigation with both modes, i18n, theme | P0 | Same app runs on the iPhone and in a browser; mode switch works; safe areas correct on the iPhone |
| 2 | Supabase schema, RLS, state-machine function, seed script, sign-up with terms, demo buttons | P0 | A second user cannot read the first user's booking or private spot data; an invalid state transition is rejected |
| 3 | Host onboarding, My spot, Today capacity controls | P0 | A host cannot close while bags are inside without setting a handover time |
| 4 | Home (manual form first), collect-by computation, hard filters, code-only ranking, map, mode toggle | P0 | A spot with too few slots or early closing never appears; the midnight-spill test passes |
| 5 | `start_checkout`, Checkout, webhook-confirmed booking, booking card, cancel, pending-payment expiry | P0 | Closing the app right after paying still produces a booking; cancel releases the hold |
| 6 | Host respond, reject and move | P0 | Reject moves the booking and the hold in one tap |
| 7 | Check-in with auto-capture, tag linking, per-bag metering, auto-complete, timeline | P0 | Killing the host app after one bag still completes check-in within 5 minutes |
| 8 | Pickup code, release per bag, partial pickup, capture, overage charge, capture-failure path, dead-phone fallback | P0 | Captured amount equals the server price; partial pickup works; 3 wrong codes invalidate the code and "New code" works |
| 9 | AI: one-sentence Home, `plan` with both fallbacks and caching, `replan`, `check_bag`, `compare_bag_photos`, `summarise_reviews`, `ai_runs` logging | P0 | The eval set (below) passes 8 of 10; with the Gemini key removed, results still load |
| 10 | Running late, extend stay, overnight rule, reminders | P0 | A late traveller sees the host's wait reply |
| 11 | Reviews, report a problem, Featured, Earnings | P0 | A review changes the summary and the ranking; a report holds the host's payout |
| 12 | Halt Credits and meter events | P0 | A top-up reduces the card charge; usage appears in the Stripe dashboard |
| 13 | Account deletion, photo retention job, request-ID handling | P0 | A double-tapped Pay creates one booking |
| 14 | Security pass against every line of section 10 | P0 | Each item ticked in `SECURITY_CHECK.md` |
| 15 | Demo polish: seed data, `demo_shift_time`, tag sheet, iOS Release build installed from Xcode, Android APK, web deploy | P0 | The full demo script runs twice on the iPhone with the laptop's dev server stopped; a brand-new account signs up, books and pays on the web build |
| 16 | Stripe Connect payouts, sign-up captcha, collector sharing | P1 | |
| 17 | Remote push, data export | P2 | |

**Tests:** unit tests for the price function (per bag, cap, overnight), collect-by, hours with midnight spill, slot counting, QR signing, pickup codes, and the state machine. Integration tests for RLS (including Realtime) and for webhook events arriving twice and out of order.

**AI eval set:** `evals/plan_cases.json` with 10 sentences across English, Tamil, Hindi, German and French, each with the expected departure, time, transport, bags and stops. `npm run eval` runs them against `plan` and prints the pass rate. Mention the result in the README.

---

## 14. Demo script the build must support

The owner has one iPhone. Setup:
- **iPhone: the host, Marina Café.** The host needs the camera for scanning QR codes and bags.
- **Laptop browser: the traveller, Anna,** on the web build, in a phone-sized window. The host scans Anna's QR code straight off the laptop screen.
- **Second laptop tab:** the Stripe dashboard.
- If a teammate's phone is available, put Anna on it instead (the web build or the Android APK).

To show the traveller experience on the iPhone too, sign out and sign in as Anna before step 1, run steps 1–4 on the iPhone, then switch the iPhone to the host account and continue Anna on the laptop. Bookings follow the account, so this works.

1. Anna opens Halt. Her phone is set to German, so the app is in German and shows prices in rupees with an approximate euro figure.
2. She types: "2 Taschen, Inlandsflug ab Flughafen Chennai um 21 Uhr, erst Kapaleeshwarar-Tempel, dann Marina Beach". The AI fills the chips and shows "Collect bags by 5:40 PM" with the breakdown.
3. The AI chooses "near last stop" and puts Marina Café first: open till midnight, Featured, "10% off coffee", reason line "Open till 12:00 AM · 6 min from Marina beach". A cheaper shop that closes at 7 PM is not in the top three. She opens it from "See all nearby" and sees the warning.
4. She reserves Marina Café. The reserve screen explains the hold. She pays with the test card in Stripe Checkout. The dashboard shows an uncaptured hold.
5. The host phone shows the request. The host taps **Accept**. Anna's card flips to Confirmed.
6. Anna shows her QR. The host scans it and points the camera at each tagged bag. Each is captured automatically, and the AI writes "Blue hard-shell suitcase" and "Black backpack". Anna's timeline updates live.
7. Use the demo tool to move check-in back 6 hours. Anna's running price shows ₹298.
8. Anna taps **Show pickup code** (on a phone it works even in airplane mode). The host scans the QR, types the code, and points the camera at both bags. The AI reports "Same bag, no visible change" for each.
9. Stripe captures ₹298 and releases the rest. Both phones show "Released". The host sees "You earned ₹149".
10. Anna rates five stars and tags "careful". The café's summary updates.

**Second run, 40 seconds:** Anna buys a ₹500 credit pack through Checkout and books again. The host taps **Reject**. The AI offers Sea View Hotel with one button and the booking moves. At release, the receipt shows the amount taken from credits, and the meter event appears in the Stripe dashboard.

**Judge test:** show a QR code that opens the web build. A judge signs up on their own phone, types a sentence, pays with `4242 4242 4242 4242`, and sees their hold appear in the Stripe dashboard.

---

## 15. Seed data

- **Markets:** IN and GB, with the values in sections 8.3 and 8.9.
- **Chennai spots (12):** near Chennai Central, Egmore, the airport, Koyambedu bus stand, Marina beach, Mylapore and T Nagar. Mix of cafés, restaurants, hotels and shops. Include: two 24/7 hotels (one is "Sea View Hotel" near Marina); "Marina Café" (open to midnight, rating 4.8, 34 reviews, Featured, offer set, capacity 20); one shop near Marina that closes at 7 PM and is slightly closer; one spot with only 1 free slot; one spot with a 3.4 rating and several `closed_early` reviews; one spot open 18:00–02:00 to exercise the midnight spill.
- **London spots (3):** near King's Cross and Victoria.
- **Reviews:** 8 to 40 per spot, in English, Tamil, Hindi and German, with tags that match each spot.
- **Users:** Anna (traveller, `de`, display currency EUR, `is_demo`) and the Marina Café owner (host, `is_demo`).
- **Tags:** 200 codes. `scripts/print-tags.html` renders a printable A4 sheet of 20 tags, each with the code in large type and a QR of the code.

Use real coordinates for the landmarks. Spot names are invented.

---

## 16. Built for scale and for every country

- **No country logic in code.** Currency, prices, tax rate, transport buffers, languages and photo retention come from `markets`. Adding a country is a new row plus spots.
- **All text through i18n keys.** Dates, numbers, currency and distance units are formatted by locale.
- **Time zones:** store UTC, display in the spot's time zone, and say so on the booking ("7:00 PM Chennai time").
- **Phone numbers** in international format.
- **Stateless Edge Functions**, paginated lists (20 per page), geo queries with a bounding box, images resized on the device.
- **AI results cached** (plan cache, review summary on the spot row), so listing spots makes no AI call.

---

## 17. Deliverables in the repo

1. The app and Supabase project (migrations, functions, seed script), runnable from a clean clone with the steps in `README.md`. A built Android APK and the deployed web URL.
2. `README.md`: what Halt is, the architecture in ten lines, setup, how to run the demo, "How we use AI" (with the eval pass rate), "How we use Stripe" (section 9.5), and a note that free-tier AI providers may use inputs to improve their models, so Halt sends no personal data and only bag photos.
3. `ONE_PAGER.md`: problem, solution, AI use, Stripe use, borderless customer, what is next.
4. `POLICIES.md`, used for the in-app Terms and Privacy pages:
   - **Prohibited items:** weapons, drugs, hazardous or perishable goods, live animals, cash or valuables over ₹10,000 (or local equivalent). Hosts don't open bags and may refuse any bag.
   - **Liability and claims (pilot):** Halt covers verified loss or damage up to ₹5,000 (or local equivalent) per booking from a goodwill fund funded by Halt's commission. Claims must be reported within 24 hours of pickup. Hosts are not personally liable when they followed the custody steps.
   - **Disputes:** the Halt team reviews each report within 72 hours using the custody timeline, photos and AI notes. Outcomes: full or partial refund (issued from the Stripe dashboard), payout released to the host, or host suspended.
   - **Refunds runbook:** step-by-step for a full or partial refund in the Stripe dashboard, and how to record it in `ledger_entries`.
   - **Chargebacks:** Halt absorbs the loss. If the host was at fault after a dispute review, it is deducted from future host earnings.
   - **Overstay and abandoned bags:** after 72 hours, Halt contacts the traveller three times over 7 days. Storage is billed at the daily cap for at most 7 days. After 30 days, the bag goes to the local lost-and-found or police, and the host is released from responsibility.
   - **Host verification (production):** phone check, storefront photo showing a code written on paper, location check, and an ID check of the owner before approval.
   - **Review integrity:** one review per released booking; no reviews by the spot owner; in production, block reviews from accounts sharing the host's card, phone or device.
   - **Data:** what is collected, why, how long photos are kept, AI processing disclosure, and how to delete an account.
5. `DECISIONS.md` and `SECURITY_CHECK.md`.
6. `.env.example` with every variable and no values.

---

## 18. Out of scope for Saturday

Real SMS or WhatsApp, real host payouts beyond the Connect sandbox, insurance partners, tax filing, an admin web console (the Supabase dashboard is the admin tool), separate staff logins for hosts, tamper seals, UPI, App Store and TestFlight distribution (both need a paid Apple account), and paid promotion of spots. Name these as "next" in the one-pager. Do not build them.
