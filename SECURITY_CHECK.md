# Security check (PRD §10)

Each line of PRD section 10, with where it is implemented and how it was checked. "Verified" means covered by an automated test in this repo; "Code" means implemented and reviewed but only testable against a live project; "Live" items need the owner's Supabase/Stripe project to confirm.

## Secrets and keys

- [x] Stripe secret, service-role, Gemini, Groq and server Maps keys exist only as Edge Function secrets — `supabase/functions/_shared/*` reads them with `Deno.env`; the app reads only `EXPO_PUBLIC_*` (Supabase URL + publishable/anon key, Stripe publishable key, restricted app Maps key). *Code*
- [x] `.env` is git-ignored (`.gitignore`: `.env`, `.env.*`, `supabase/functions/.env`; `.env.example` has no values). *Verified by `git check-ignore`*
- [x] Pre-commit check fails on staged secret patterns (Stripe `sk_/rk_/whsec_`, Google `AIza…`, Groq `gsk_…`, JWTs, private keys) and on `.env` files — `scripts/git-hooks/pre-commit`. *Code*

## Database

- [x] RLS enabled **and forced** on every table; anon/authenticated privileges revoked then granted SELECT only where a policy allows — `20261203000003_rls.sql`. *Verified (tests/db.test.ts)*
- [x] Public spot data (`spots`) readable by signed-in users for approved spots (or the owner's own). *Verified*
- [x] Private spot data (`spot_private`: address, exact coordinates, phone, storage photo) readable only by the owner and travellers with an active booking there. *Verified ("a second user cannot read … private spot data", "a traveller with an active booking sees the exact address")*
- [x] Travellers read only their own bookings, bags, payments, credits, reports and timeline; hosts read bookings for spots they own, where the only personal data is `traveller_first_name` and `collector_name` (the plan is in traveller-only `booking_private`). *Verified*
- [x] No direct app writes to bookings, bags, payments, ledger, custody, pickup codes, tags, credits, reports or request_log; profile updates limited to name/phone/language/currency/mode columns. *Verified ("the app cannot write …", "profile updates are limited")*
- [x] `custody_events` append-only: no update/delete policy and a trigger that rejects update/delete for every role. *Verified*
- [x] Realtime respects RLS (Supabase `postgres_changes` applies the subscriber's policies). *Live — `scripts/test-realtime.mjs` asserts a second traveller receives no events for Anna's booking*

## Money

- [x] Amounts computed on the server only (`start_checkout`, `release_bag` → `settleBooking`); the app never sends a price. The app's running price is display-only. *Code*
- [x] Card details only in Stripe-hosted Checkout. *Code*
- [x] Webhook signatures verified with `constructEventAsync` + SubtleCrypto; unverified calls get 400; event IDs stored; bookings only move forward. *Verified (ordering logic + duplicate event id test); signature path Live*

## Custody

- [x] Booking QR = booking ID + HMAC-SHA256 (`QR_SIGNING_SECRET`); bad signatures rejected; scans by a host who does not own the spot rejected (`bookingForHost`). *Verified (QR tests); ownership Code*
- [x] Pickup code: 6 digits from a CSPRNG with rejection sampling; only an HMAC hash with `CODE_PEPPER` (bound to the booking) is stored; returned only to the booker's session; `issue_pickup_code` is deliberately not request-logged so the plaintext is never stored. 3 wrong tries invalidate it; at most 3 new codes per hour, then the booking is flagged. *Verified (code tests); limits Code*
- [x] Release of each bag requires a valid QR/booking code, a verified pickup code or a logged ID-check release (30-minute window), and that bag's tag matching. *Code (`release_bag`)*

## Every mutating call

- [x] Client-generated `request_id` (UUID) required; stored with the response in `request_log` for 24 h (unique index); repeats return the saved response, concurrent repeats get "in progress". The Pay button keeps one request ID per attempt, so a double tap creates one booking. *Verified (unique request id test); flow Code*
- [x] zod validation with `.strict()` (unknown fields rejected) on every function input; zod validation of every AI output. *Code*

## Files

- [x] Photos in a private bucket (`photos`, 2 MB limit, JPEG/PNG/WebP); uploads only through functions, which also check size and magic bytes; viewing by 10-minute signed URLs. Only approved spots' storefront photos are signable by signed-in users. *Code*
- [x] Photos deleted after the market's `photo_retention_days` (30) or 90 days for flagged bookings — `scheduler` job 9. *Code*

## Abuse

- [x] Rate limits: `plan` 10/min/user; Pay 3/min/user and 10/h/IP; 3 open `pending_payment` per user (in `reserve_booking`); new pickup codes 3/h; spot creation 1/day/user. *Code (`rate_hit`)*
- [x] Supabase Auth sign-up rate limits stay on (defaults, not changed). Abuse protection is ours: per-user and per-IP limits on Checkout creation and at most 3 open pending payments per user (above). *Live*
- [ ] Captcha on sign-up — P1, not built.
- [x] User text in prompts is length-capped, link-stripped and wrapped as data; system instructions fixed on the server; AI output validated; AI never triggers payments, releases or writes. *Code*
- [x] No names, phones or emails sent to AI providers; only bag photos (and anonymised candidate numbers, the traveller's sentence for one call, not stored). *Code*
- [x] Logs contain no card data, pickup codes, tokens or full phone numbers (functions log only error messages and event types). *Code*

## Demo tools

- [x] Demo buttons only when `EXPO_PUBLIC_DEMO_MODE=true`. *Code*
- [x] `demo_shift_time` only for bookings whose traveller profile has `is_demo = true`, checked on the server; `is_demo` cannot be set by the app (column not updatable). *Verified (column privilege test) + Code*

## Account deletion

- [x] Profile → Delete account (confirmation dialog); blocked while bags are stored or a payment is unpaid; deletes bag/report photos, anonymises bookings and reviews, deletes the auth user (profile cascades), signs out. *Code*
