# Halt — one pager

**Pause your bags, not your day.**

## Problem

A traveller who checks out at noon and flies at 9 PM spends the day dragging two bags around a city. Station lockers are full, far away or gone; hotels only help their own guests. Existing storage apps make you work out the logistics yourself — which spot, near what, open until when, and how early to collect so you still make your flight — and hand-offs rely on trust.

## Solution

Halt is an **AI bag concierge**. The traveller types one sentence about their day in any language. Halt:

1. works out the departure, the transport and the stops, and computes the **latest safe time to collect the bags** (departure − check-in buffer − travel − margin);
2. chooses where the bags should wait — near the last stop or near the departure — and picks a verified café, restaurant, shop or hotel that is open long enough and has room;
3. reserves in three taps with a card hold, and charges only for the hours used;
4. re-plans by itself when a host rejects, closes or fills up, or the traveller runs late.

Hosts earn per bag on spare space and get new visitors. Every hand-off is recorded: a signed booking QR, a numbered tag on each bag, AI-checked photos at drop-off and pickup, and a pickup code only the traveller's phone shows. If the traveller's phone dies, an ID check releases the bags and is logged.

## How AI is used

- **Understands the day** from one sentence (Gemini, structured JSON), asks one follow-up question if needed.
- **Decides** the mode and the top three spots, with reason codes and a one-line explanation in the traveller's language.
- **Re-plans** automatically on rejection, closure, lateness or extension.
- **Checks bags**: reads the tag, describes the bag, compares drop-off and pickup photos (advisory).
- **Reads reviews** into a one-line summary, warnings first.

Code keeps the hard rules (hours, slots, prices, releases). Groq and plain code are automatic fallbacks, so results always load.

## Who pays and how much

- **Primary customer: international travellers.** Foreign tourists and business travellers with a gap between hotel checkout and departure. They pay by card, in the currency of the city they are visiting. Launch cities are Chennai (INR) and London (GBP); every new city is a `markets` row.
- **Price, per bag:**
  - **Chennai:** ₹49 for the first 2 hours, then ₹25 an hour, capped at ₹199 a day (about US$2.40).
  - **London:** £3 for the first 2 hours, then £1.50 an hour, capped at £9 a day.
  - The traveller pays only for the hours used. The card hold covers the daily cap.
- **Business customer: Halt for Teams.** A company abroad whose staff travel subscribes once; staff store bags without paying each time, and the company gets one monthly invoice at US$0.50 per bag-hour.
- All bookings, reviews and earnings in the demo are **simulated** data, and every payment uses Stripe test mode.

## How Stripe is used

- **Checkout with manual capture:** hold at booking, exact capture at pickup.
- **Saved cards** for overages.
- **Webhooks** for confirmation and reconciliation.
- **Customers.**
- **Halt Coins:** prepaid credit for Halt's own service, bought through Stripe Checkout and also earned as rewards.
- **Halt for Teams:**
  - a Billing **meter** (sum of bag-hours);
  - a **metered USD price**;
  - a **subscription** started through Checkout in subscription mode;
  - the **upcoming invoice preview**;
  - the monthly **invoice**.

  One team booking can be traced from the release, into the meter event, into the invoice.

**Abuse protection:**
- per-user and per-IP rate limits on Checkout creation;
- at most 3 open pending payments per user;
- Supabase Auth sign-up limits.

## Host payouts: how we'd launch

- **In the hackathon, Halt is the seller.** The traveller pays Halt for a storage service. Each host's share is tracked in Halt's ledger: on hold for 24 hours after pickup (longer if a problem is reported), then available.
- **At launch,** we confirm the model with Stripe before paying hosts through the platform. The options are Stripe Connect where it is available to us, or paying hosts as Halt's contracted storage partners outside the customer payment flow.
- **Connect is not built.**

## Borderless customer

No country logic in code: currency, prices, tax, transport buffers, languages and photo retention come from a `markets` row. Chennai (INR, GST) and London (GBP, VAT) are seeded. The app follows the device language (English, German, Hindi, Tamil), shows prices in the market currency with an approximate figure in the traveller's own currency, and stores every time in UTC while showing it in the spot's time zone.

## What's next

Host payouts (see above), remote push notifications, SMS/WhatsApp updates, sign-up captcha, data export, insurance partners for higher claim limits, UPI, tamper seals, separate staff logins for hosts, an admin console, App Store/TestFlight distribution, and more cities (each is a new `markets` row plus spots).
