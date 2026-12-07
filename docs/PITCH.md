# Halt: pitch notes (read this once before you go on)

## Try it: https://asrohit723-jpg.github.io/halt/

Opens in any browser, phone or laptop, nothing to install. The same app runs on iPhone and Android.
- **Look around without an account:** Home shows the map and the stores near you (with location off, tap Chennai or London). On the sign-in page, **Preview as a traveller** or **Preview as a host** opens the app with sample data.
- **Real flow:** sign up, book a store, pay with Stripe's test card **4242 4242 4242 4242** (any future date, any CVC). Everything is Stripe test mode: no real money moves.
- **Host on a laptop:** type the guest's 6-letter booking code instead of scanning the QR.

Say it to judges: *"You can try it right now at asrohit723-jpg.github.io/halt."*

## The one-liner

> **Halt lets travellers leave their bags at a nearby café, hotel or shop for a few hours, pay only for the hours used, and pick them up with a code only their phone shows. The shop is paid straight to its bank through Stripe.**

## 30-second pitch (say this first)

> "You check out of your hotel at 11. Your flight is at 9 at night. You have ten hours in a city and two suitcases. Today you either drag them around, or you beg a hotel desk.
>
> Halt turns any café, guesthouse or shop with a bit of spare space into a bag-storage spot. You tell Halt your day in one sentence, it picks a spot on your way, Stripe reserves the money on your card, and at pickup you pay only for the hours you actually used. The shop keeps 80% and Stripe pays it to the shop's bank.
>
> And because it's other people's luggage, every handover is recorded: the host scans your booking QR, photographs every bag in and out, and you collect with a code only your phone shows."

## The problem

- **Gap between checkout and departure.** Hotel checkout ~11 AM, flights and trains often evening or night. Hours with luggage and nowhere to put it.
- **Today's options are bad:** railway cloakrooms (queues, limited hours, not near where you are), hotel desks (only if you stayed there, informal, no record), or carrying it.
- **International travellers feel it most:** they don't know the city, don't speak the language, and worry about trust.

## What Halt does

1. **Plan in one sentence.** *"2 bags, flight from Chennai airport at 9 pm, Kapaleeshwarar temple first, then Marina Beach."* Halt works out when to pick up and suggests spots on the way. English, Hindi, Tamil, German, French. Or search any city and pick a spot on the map.
2. **Book and pay.** Stripe Checkout **reserves** one day's price on the card (a hold, not a charge). Saved card next time; promo codes like **FIRSTBAG**.
3. **Store accepts.** The café accepts or declines each request, so it never gets bags it has no room for.
4. **Drop off.** Host scans the **QR on the traveller's phone**, then takes **a photo of each bag** (Bag 1, Bag 2…). No tags, nothing stuck on the bag.
5. **Pick up.** Traveller shows a **6-digit pickup code**. Host photographs each bag going out, next to its drop-off photo.
6. **Pay exactly.** Stripe **charges only the hours used**; the rest of the reservation disappears.
7. **Host gets paid.** Halt sends the host's 80% to the host's Stripe account; Stripe pays it to their bank.

## Money (know these numbers)

- **Traveller, Chennai:** **₹49 for the first 2 hours, then ₹25 an hour, max ₹199 a day per bag.** Each store can set its own price, like Airbnb.
- **Worldwide:** prices in local currency for 28 countries (US, UK, Eurozone, UAE, Singapore, Australia, Thailand, Sri Lanka, Nepal and more), US dollars everywhere else. A new store gets its country, currency and time zone from its location automatically.
- **Host keeps 80%** of the price before tax; **Halt's commission is 20%**, and Halt pays the card fees out of it. Bounce reportedly split 50/50 with its stores (an older, undated report; their current rate isn't public), so Halt pays hosts more.
- **Late traveller:** never cancelled. They pay from their booked drop-off time, because the space was kept for them.
- **No-show:** only if they never come by their pick-up time: charged the first 2-hour price per bag, the rest released.
- **Halt for Teams:** companies get **one monthly invoice at US$0.50 per bag-hour**; staff tap "Bill my company", no card.
- **Halt Coins:** 50 on sign-up, 5% back on card stays, packs bought through Stripe.

## Stripe, in simple words (this is a Stripe hackathon: lead with it)

Stripe is Halt's cash desk. Halt never sees a card number.

| Stripe product | What Halt uses it for |
|---|---|
| **Checkout** | The payment page for bookings, coin packs and the Teams sign-up |
| **PaymentIntents, manual capture** | Reserve one day's price at booking, charge the exact hours at pickup |
| **Customers + saved cards** | A returning traveller's card is offered again: repeat booking in one tap |
| **Coupons + Promotion codes** | FIRSTBAG: 20% off a first booking, typed on the Checkout page |
| **Webhooks** | Stripe tells Halt "paid", "refunded", "subscription changed"; the app updates by itself |
| **Connect (Express accounts)** | Each host signs up on Stripe's page (bank account, ID checks done by Stripe) |
| **Transfers** | After pickup, the host's 80% moves from Halt to the host's Stripe account |
| **Payouts** | Stripe pays the host's bank automatically; the host sees balance and payouts in the app |
| **Express dashboard** | One tap from Earnings to the host's own Stripe dashboard |
| **Refunds + transfer reversals** | Host refunds a traveller (all, half, 25%); the host's share comes back too |
| **Billing: Meters, metered Prices, Subscriptions, Invoices** | Halt for Teams: each released bag sends a meter event; one invoice a month |
| **Customer Portal** | Company admin changes the card and downloads invoices on Stripe's page |

**Why Stripe:** one provider for card payments in many currencies, reserve-then-charge, monthly company billing and paying hosts. Stripe also handles card security, 3-D Secure and the identity checks on hosts.

## How the money flows (say it like this)

> "The traveller books: Stripe reserves the money. Pickup: Stripe charges exactly the hours used. A day later, when nobody has reported a problem, Halt transfers the host's 80% to the host's Stripe account, and Stripe pays it to their bank. If something went wrong, the host refunds in one tap and Stripe pulls the host's share back too."

## Trust and safety (judges will ask "what if a bag goes missing?")

- **Chain of custody:** every step (booked, paid, accepted, checked in, each bag photographed, released, refunded) is an **append-only timeline**. Nobody can edit it afterwards.
- **A photo of each bag in and out**, shown side by side to the host at pickup. The booking QR on the traveller's phone ties the bags to the booking.
- **Pickup code** only on the traveller's phone, limited attempts, then lockout.
- **Lost phone:** the host checks the photo ID: the name must match the booking, and the traveller must point out their bags from the drop-off photos. The host records the ID type and its last 4 characters, so two people with the same name can't be mixed up. The ID itself is never photographed or stored.
- **Payout hold:** the host's share is sent 24 hours after pickup, never while a problem is reported.
- **Only Halt bookings:** a store can't log walk-in bags in Halt; everything goes through Halt and Stripe.
- **Database security:** travellers see only their bookings, hosts only their store's.

## Tech (one breath)

> "Expo / React Native app for iPhone and Android from one codebase. Supabase for Postgres, auth, realtime, storage and server functions. Stripe for payments, billing and host payouts. Gemini, with Groq as fallback, for one-sentence trip planning, and a plain-code parser if both are down. Updates ship over the air from our own update server."

## Demo flow (see docs/DEMO.md for the click-by-click)

1. Traveller: Home → Marina Café → Book → pay with **`4242 4242 4242 4242`** (or type **FIRSTBAG**) → app flips to **Reserved** (webhook).
2. Host: Today → New request → **Accept** → traveller flips to **Confirmed**.
3. Scan the traveller's phone QR → photograph each bag → Done. Pickup code → Scan → bag out → **"Released. You earned ₹…"**; Stripe shows the **exact amount captured**.
4. Host: Earnings → **Payouts with Stripe**: balance, payouts to the bank, **Open Stripe dashboard**.
5. Host booking → **Refund** (show the refund and the transfer reversal in Stripe). Teams if time.

Say once at the start: **"Everything you see is Stripe test mode; bookings and earnings are simulated."**

## Likely judge questions and short answers

**Why reserve first and charge later?**
The price depends on how long the bags stay. Reserving the daily maximum guarantees we can collect; charging only the hours used is fair. No refunds needed for normal stays.

**How do hosts get paid?**
Stripe Connect. The host signs up once on Stripe's page; Halt transfers their 80% a day after each pickup; Stripe pays their bank. They see it all in Earnings and their Stripe dashboard.

**Why would a café do this?**
Space they already have earns money: about ₹33 to ₹135 per bag (2 hours to a full day), after tax and Halt's cut, paid straight to the bank. Travellers often buy a coffee too.

**How is this different from Bounce or LuggageHero?**
Hosts keep 80%, not about half. Halt plans around your day in one sentence, charges only for the hours used, and records custody with the booking QR and photos of every bag. Companies get metered monthly billing (Teams).

**What if the bag is damaged or stolen?**
Photos of every bag in and out and the timeline are the evidence. The host refunds in one tap; Stripe returns the money to the card and takes the host's share back. Insurance per booking is the next step (not built).

**What if a traveller is late?**
They keep their booking and pay from the time they booked. Only if they never come by their pick-up time is it a no-show: the first 2 hours per bag, the rest released.

**Two people with the same name?**
The ID check also needs the bags to match the drop-off photos, and records the ID's type and last 4 characters.

**Does it work outside India?**
Yes: 28 countries with local prices, US dollars elsewhere. Search any city, or pick Chennai or London from the list.

**What about cash or UPI?**
Out of scope for this build (the hackathon is about Stripe card flows). UPI is the obvious India add-on.

**Business model in one line?**
20% commission on every booking, plus metered Teams billing for companies.

**What was hardest?**
Making the money correct everywhere: holds, exact capture, partial pickups, promo codes, coins, refunds with transfer reversals, and paying hosts in the currency their charge settled in.

## Honest limitations (say them before judges find them)

- Everything runs in Stripe test mode; demo stores and guests are simulated.
- Host payouts run on a US Stripe test account (Stripe Connect for India-based platforms doesn't allow payout accounts yet); travellers are still charged in ₹.
- No insurance yet.
- The phone apps are test installs (App Store / Play Store listing not done); the web app at asrohit723-jpg.github.io/halt is open to anyone.

## Closing line

> "Halt turns spare shelf space into a trusted cloakroom on every street. Stripe reserves, charges exactly, refunds, bills companies monthly and pays every host to their bank. Travellers pay for what they use, and hosts keep 80%."
