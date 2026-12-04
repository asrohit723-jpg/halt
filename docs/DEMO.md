# Halt: demo script (Make it Count, Stripe × The Product Folks)

About 5 minutes, two phones signed in to the owner's account (asrohit723@gmail.com): one in traveller mode, one in host mode (Profile → **Switch to hosting**; back with My spot → **Switch to travelling**). All bookings, reviews and earnings on screen are **simulated**, and every payment is in Stripe test mode. Say so once at the start.

Keep secrets off screen. Close `.env` and terminals, and use only the Stripe dashboard pages listed below.

## Before you go on stage

1. **Both phones: close Halt fully and open it again**, twice if needed, to pick up the latest update.
2. **Data is laid out for a 10:00 AM start.** Bags stored this morning, guests arriving from 11:00, and one new request at each store (Yuki at Marina Café, Meera at Santhome Guest House). If the start moves, or you accepted requests while rehearsing, run this from the laptop about 10 minutes before:

   ```bash
   npm run demo:refresh
   ```

   It takes about a minute, is safe to run again, and lays everything out around "now". Don't run `npm run demo:reset` on the day: it rebuilds everything and overloads the hosted database.
3. Simulator or phone location: anywhere in Chennai. The demo spots are around Marina Beach.

## 0. Who pays (20 seconds, say it out loud)

> "Halt is for **international travellers**: tourists and business travellers with hours between hotel checkout and their flight or train. Each store sets its own price, like Airbnb: in Chennai about **₹49 for the first 2 hours, then ₹25 an hour, capped at ₹199 a day per bag**. Companies whose staff travel can use **Halt for Teams** and get one monthly invoice at **US$0.50 per bag-hour**."

## 1. Traveller: find a spot and pay (card hold, webhook)

1. Traveller phone, **Home**: the map with every spot and its rating, your bags already stored at Mylapore (top card), and the list with each store's own price.
   Optional: the ✨ button takes plain English: *"2 bags, flight from Chennai airport at 9 pm, Kapaleeshwarar temple first, then Marina Beach"*.
2. Open **Marina Café** → **Drop off: Now → Pick up** (the latest time you'll come back) and the bag count → **Book here** → **Confirm and pay**.
3. Stripe Checkout (Sandbox). Use the **Indian test card `4000 0035 6000 0008`**, any future date, any CVC, any name, then tap **Complete** on Stripe's test 3-D Secure page.
   (The US card `4242 4242 4242 4242` also works, but Stripe then asks for a full billing address under Indian rules; type any street and pick a suggestion.)
4. **The webhook is visible:** the app comes back on its own and the booking shows **Reserved**. Stripe's `checkout.session.completed` did that. The Stripe dashboard (Payments) shows an **uncaptured** hold.
5. On the booking: **Get directions** opens Apple Maps / Google Maps, and **Message host** opens a chat for this booking (tap a quick reply).

## 2. Host: accept, check in, run the store

1. Host phone, **Today**: *Welcome back!*, the store switcher (Marina Café ▾), and tiles for bags held, new requests and guests arriving.
2. Tap **New requests**: your booking from step 1 (and Yuki's) → **Accept**. The traveller phone flips to **Confirmed**.
3. **Store switcher**: Marina Café ↔ Santhome Guest House. One owner, several stores; Earnings covers all of them.
4. **Scan** → scan the traveller's QR → photograph each bag (a real phone camera is needed). Then **Done**.
5. Traveller phone, on that booking: **Manage → Demo: move check-in back 6 hours**, so the bill isn't the minimum.
6. Pickup: traveller **Show pickup code** → host **Scan** → type the code → photograph the bag going out. The host sees **Released. You earned ₹…**, the traveller sees what was paid and the hold released, and Stripe shows the exact amount **captured**, not the full hold.

## 3. Host: money and settings (30 seconds)

1. **Earnings**: the per-day graph, totals for 7 days / 30 days / 3 months, tap a booking for its breakdown.
2. **My spot**: tap any section (Hours, Capacity, Your price, Offer, Photos) and it opens on its own sheet. **Closed today** in one tap if the shop shuts early.

## 4. Sign-up (optional, 30 seconds)

Sign out → **Sign up** → choose **Traveller** or **Host** → email → a **6-digit code** arrives by email → in. A host lands on the step-by-step setup (type, name, where, hours, space, photos). Someone who signed up as a traveller doesn't see the host switch in Profile; someone with both roles does.

## 5. More Stripe, if there's time

- **London in GBP**: *"1 suitcase, train from King's Cross at 6 pm, British Museum first"* → UK test card **`4000 0082 6000 0000`**. Prices in £ from the London `markets` row; no code changes per country.
- **Declined card**: **`4000 0000 0000 0002`**. Stripe declines it; the booking stays *Waiting for payment*, nothing is held. **Cancel booking** frees the slot (or it expires after 10 minutes).
- **Halt for Teams** (set up once beforehand: Profile → Halt for Teams → company name → Start → card `4242…`): book with **Bill my company**, no card and no hold. After release the receipt says **Billed to Acme Consulting GmbH · N bag-h**; Profile → Halt for Teams shows the bag-hours and the upcoming invoice. Stripe dashboard: **Billing → Meters → HALT · bag-hours** (one event per bag) and the customer's upcoming invoice. Backup: `npm run teams:check -- --keep`.

## 6. Close (15 seconds)

> "Stripe here is Checkout with manual capture, webhooks, Customers, Halt Coins bought through Checkout, and for companies a meter, a metered price, a subscription and the invoice, all working together. Hosts are paid from Halt's ledger today. Before paying hosts through the platform we'd confirm the model with Stripe."

## If something goes wrong

| What | Do this |
| --- | --- |
| A screen looks stale | Pull down to refresh, or close and reopen the app |
| No new request to accept | Book one live (step 1), or run `npm run demo:refresh` |
| A guest shows as late or a no-show | `npm run demo:refresh` |
| Checkout asks for an address | Type any street and pick a suggestion, or go back and use `4000 0035 6000 0008` |

## Test cards

| Card | Use |
| --- | --- |
| `4000 0035 6000 0008` | Indian Visa: succeeds after one tap on **Complete** (3-D Secure test page) |
| `4242 4242 4242 4242` | Succeeds; asks for a billing address on an Indian account |
| `4000 0082 6000 0000` | UK card (GBP) |
| `4000 0000 0000 0002` | Declined |
