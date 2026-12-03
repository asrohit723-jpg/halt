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

## How Stripe is used

Checkout with manual capture (hold at booking, exact capture at pickup), saved cards for overages, webhooks for confirmation and reconciliation, Customers, Checkout-funded **Halt Credits** (prepaid top-ups used before the card), **Billing meter events** for every bag-hour, and Radar. Connect payouts to hosts are next.

## Borderless customer

No country logic in code: currency, prices, tax, transport buffers, languages and photo retention come from a `markets` row. Chennai (INR, GST) and London (GBP, VAT) are seeded. The app follows the device language (English, German, Hindi, Tamil), shows prices in the market currency with an approximate figure in the traveller's own currency, and stores every time in UTC while showing it in the spot's time zone.

## What's next

Stripe Connect payouts to hosts, remote push notifications, SMS/WhatsApp updates, sign-up captcha, data export, insurance partners for higher claim limits, UPI, tamper seals, separate staff logins for hosts, an admin console, App Store/TestFlight distribution, and more cities (each is a new `markets` row plus spots).
