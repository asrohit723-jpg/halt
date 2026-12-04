# Halt: demo script (Make it Count, Stripe × The Product Folks)

About 5 minutes, two phones signed in to the owner's account: one in traveller mode, one in host mode (Profile → Switch to hosting). Run `npm run demo:reset` first. All bookings, reviews and earnings on screen are **simulated** data, and every payment is in Stripe test mode. Say so once at the start.

Keep secrets off screen. Close `.env` and terminals, and use only the Stripe dashboard pages listed below. The public repo has no keys; keep it that way.

## 0. Who pays (20 seconds, say it out loud)

> "Halt is for **international travellers**: tourists and business travellers with hours between hotel checkout and their flight or train. They pay by card in the city they're visiting: in Chennai **₹49 for the first 2 hours, then ₹25 an hour, capped at ₹199 a day per bag**, about US$2.40. In London it's **£3, then £1.50 an hour, capped at £9 a day**. Companies whose staff travel can use **Halt for Teams** and get one monthly invoice at **US$0.50 per bag-hour**."

## 1. The overseas traveller in Chennai (card hold, webhook, capture)

1. Traveller phone, Home. Optionally switch the language to German (Profile → Language) to show a foreign visitor. Type: *"2 bags, domestic flight from Chennai airport at 9 pm, first Kapaleeshwarar temple, then Marina Beach"*.
2. Results: Marina Café first ("near last stop"). **Reserve** → Card → `4242 4242 4242 4242`, any future date, any CVC.
3. **Show the webhook doing something visible:** back in the app, the booking flips from "Waiting for payment" to **Reserved** by itself; Stripe's `checkout.session.completed` webhook did that. The Stripe dashboard (Payments) shows an **uncaptured** hold.
4. Host phone: **Accept**, then **Scan** the QR and the bags. On the booking: **Demo: move check-in back 6 hours**.
5. Pickup: traveller **Show pickup code**, host scans and types it. **"Paid · Released"** appears on both screens, and Stripe shows the exact amount **captured**, not the full hold.

## 2. A second market: London in GBP

1. Traveller phone: *"1 suitcase, train from King's Cross at 6 pm, British Museum first"*.
2. **Reserve** → Card → UK test card **`4000 0082 6000 0000`**.
3. Prices are in £ (from the London `markets` row); no code changes per country.

## 3. A failure: declined card

1. Book any spot, **Reserve** → Card → **`4000 0000 0000 0002`**. Stripe declines it on the Checkout page.
2. Close Checkout. The booking stays **Waiting for payment**: nothing is held or charged.
3. Tap **Cancel booking**; the slots are free again at once. Untouched, the booking expires after 10 minutes and frees them anyway.

## 4. Halt for Teams: from one action to the meter to the invoice

Before the demo, set up the company once: Profile → **Halt for Teams** → company name ("Acme Consulting GmbH") → **Start** → card `4242 4242 4242 4242`. The screen turns **Active** and shows the invite code.

1. Traveller phone: book with **Bill my company (Acme Consulting GmbH)**, on by default. No card, no hold; the booking is Reserved at once.
2. Host: accept, scan in 2 bags, **Demo: move check-in back 6 hours**, release.
3. Receipt: **Billed to Acme Consulting GmbH · 14 bag-h**. That's 2 bags × 7 h: the 6-hour shift plus the few real minutes of the demo, and any part of an hour counts, the same rule as card pricing.
4. Profile → Halt for Teams (admin): **14 bag-hours** this month and the **upcoming invoice** at **US$7.00** (14 × US$0.50). It may say *Updating…* for a minute; Stripe processes meter events asynchronously. Tap **Refresh**.
5. Stripe dashboard:
   - **Billing → Meters → HALT · bag-hours**: the two events, one per bag, with the bag ID as the identifier.
   - **Customers → HALT · team Acme…**: the subscription and its upcoming invoice.

   That traces one release into the meter and into the invoice.

Backup: if anything stalls, run `npm run teams:check -- --keep` beforehand. It runs the same path (2 bags × 6 h → US$6.00) on a separate test customer and leaves it in the dashboard to show.

## 5. Close (15 seconds)

> "Stripe here is Checkout with manual capture, webhooks, Customers, Halt Coins bought through Checkout, and for companies a meter, a metered price, a subscription and the invoice, all working together. Hosts are paid from Halt's ledger today. Before paying hosts through the platform we'd confirm the model with Stripe."

## Test cards

| Card | Use |
| --- | --- |
| `4242 4242 4242 4242` | Succeeds |
| `4000 0082 6000 0000` | UK card (GBP) |
| `4000 0000 0000 0002` | Declined |
