# Halt Terms and Policies

These terms apply to the Halt pilot. "Halt" means the Halt app and team. A "traveller" books storage; a "host" stores bags at their spot.

## 1. Prohibited items

Do not leave any of the following with a Halt host:

- Weapons, ammunition, explosives or anything that looks like one.
- Drugs or other illegal substances.
- Hazardous goods: flammable, toxic, corrosive or pressurised items.
- Perishable goods and food that can spoil.
- Live animals.
- Cash, jewellery or other valuables worth more than ₹10,000 (or the local equivalent, for example £100).

Hosts don't open bags. A host may refuse any bag. One bag uses one slot and may weigh up to 23 kg.

## 2. How custody works

Every hand-off is recorded on the booking's custody timeline:

1. The host scans the traveller's signed booking QR code.
2. The host attaches a numbered Halt tag to each bag and photographs it. Halt's AI reads the tag and writes a short description of the bag.
3. At pickup the traveller reads out a 6-digit pickup code that only their phone shows. The host photographs each bag again and Halt's AI compares the photos. The AI check is advisory and never blocks a release.
4. If the traveller cannot open the app, the host checks that the name on a photo ID matches the booking. Halt does not photograph or store the ID. This release is logged and flagged.

## 3. Payments

- At booking, Halt places a temporary hold on your card through Stripe. You pay only for the hours your bags are stored; the rest of the hold is released by your bank, usually within a few days.
- Prices include tax. Any part of an hour counts as a full hour. A daily cap applies per bag per 24 hours.
- If your stay costs more than the hold (extension, overnight or overstay), the difference is charged to the same card.
- Halt Coins are prepaid credit for Halt's own service. You earn them (50 on sign-up, 5% back on stays paid by card) or buy them through Stripe Checkout. One coin is worth ₹1 in India or 1p in the UK. You can pay a booking with coins instead of a card. Coins are not refundable as cash in the pilot.
- If a charge fails after your bags are released, you cannot make new bookings until it is settled.
- Card details are collected by Stripe. Halt never sees or stores them.

## 4. Cancellations, late arrival and no-shows

- Cancel for free at any time before check-in. The hold is cancelled in full.
- If you have not arrived 15 minutes after your drop-off time, we remind you. Tap "I'm running late" to extend your drop-off window by up to 2 hours.
- If you have not arrived 60 minutes after your drop-off time (or after the extended window), the booking expires and the hold is cancelled.

## 5. Liability and claims (pilot)

- Halt covers verified loss of, or damage to, stored bags up to ₹5,000 (or the local equivalent, for example £50) per booking, from a goodwill fund paid for by Halt's commission.
- Claims must be reported in the app with "Report a problem" within 24 hours of pickup.
- Hosts are not personally liable when they followed the custody steps above.
- Halt does not cover prohibited items.

## 6. Disputes

The Halt team reviews each report within 72 hours using the custody timeline, the photos and the AI notes. Possible outcomes:

- A full or partial refund to the traveller (issued from the Stripe dashboard).
- The host's payout is released.
- The host is suspended.

While a report is open, the host's payout for that booking stays on hold.

## 7. Refunds runbook (Halt team)

1. Open the booking in the Supabase dashboard and read its `custody_events`, `bags` (photos and `ai_check`) and `reports` rows.
2. Decide the outcome and write it to `reports.resolution`; set `reports.status = 'resolved'` and `resolved_at = now()`.
3. In the Stripe dashboard, open the PaymentIntent from `payments.stripe_payment_intent_id` and click **Refund**. Enter the full or partial amount and the reason.
4. Record the refund in `ledger_entries`: insert a negative `platform` entry for Halt's share of the refund and, if the host was at fault, a negative `host` entry with `status = 'on_hold'` to be deducted from future earnings.
5. If Halt Coins were used, add them back with a `credit_transactions` row (`currency = 'HLC'`, `reason = 'refund'`) and update `credit_balances`.
6. Clear the flag on the booking (`flagged = false`) once the report is resolved.

## 8. Chargebacks

Halt absorbs the loss of a chargeback. If a dispute review finds the host at fault, the amount is deducted from the host's future earnings.

## 9. Overstay and abandoned bags

- After 72 hours from check-in, a booking becomes an overstay. Halt contacts the traveller three times over 7 days.
- Storage is billed at the daily cap for at most 7 days.
- After 30 days, the bag is handed to the local lost-and-found or the police, and the host is released from responsibility.

## 10. Host rules

- Keep stored bags in the storage area shown in your photo, out of public reach.
- Follow the custody steps for every bag. Do not open bags.
- Keep your hours and capacity up to date. If you need to close while bags are inside, set a handover time or stay open until they are collected.
- Host earnings are on hold for 24 hours after release (longer while a booking is flagged), then available.
- **Host verification (production):** a phone check, a storefront photo showing a code written on paper, a location check, and an ID check of the owner before approval. In the pilot, the Halt team approves spots manually.

## 11. Reviews

- One review per released booking, written only by the traveller who booked.
- Spot owners cannot review their own spot.
- In production, reviews from accounts sharing the host's card, phone or device are blocked.
- The "Featured" badge is earned (rating above 4.5, at least 20 reviews of stays of 1 hour or more, fewer than 10% "closed early" or "refused a bag") and cannot be bought.

## 12. Privacy and data

**What we collect and why**

- Account: email, name, language and display currency, to run your account.
- Bookings: spot, times, bag count, prices and the parsed plan (departure, transport, stops, collect-by time) to price, remind and re-plan.
- Location: only while you use the app and only if you allow it, to find spots near you and tell you when to leave. We do not store your location history.
- Photos: bag photos at drop-off and pickup, and spot photos from hosts, to record custody.
- Payments: Stripe handles your card. We store Stripe IDs and amounts.

**AI processing.** Halt uses Google Gemini and, as a fallback, Groq to understand your sentence, choose spots, describe bags and compare bag photos. Free-tier AI providers may use inputs to improve their models, so Halt sends no names, phone numbers or emails to them. Your sentence is used for one request and is not stored. Only bag photos, framed to the bag, are sent.

**How long we keep it.** Bag photos are deleted after 30 days (90 days for flagged bookings). Booking and payment records are kept as long as the law requires.

**Your choices.** Change your language and currency in Profile. Delete your account in Profile → Delete account: we delete your profile and photos and anonymise your bookings and reviews. Deletion is blocked while bags are stored or a payment is unpaid.

**Contact.** privacy@halt.example
