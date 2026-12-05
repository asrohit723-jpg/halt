-- Stripe Connect payouts, refunds, promo codes and worldwide prices (5 Dec 2026).
--
-- 1. Hosts get paid through Stripe Connect (Express accounts). Each host profile can hold a connected
--    account; the host's share of every stay is transferred to it once it is available (24 h after
--    pickup, never while flagged), and Stripe pays it out to the host's bank.
alter table public.profiles
  add column if not exists stripe_account_id text unique,
  add column if not exists payouts_enabled boolean not null default false,
  add column if not exists connect_details_submitted boolean not null default false,
  add column if not exists connect_checked_at timestamptz;

-- 2. Each host ledger line records the Stripe Transfer that paid it.
alter table public.ledger_entries
  add column if not exists stripe_transfer_id text,
  add column if not exists paid_at timestamptz;
alter table public.ledger_entries drop constraint if exists ledger_entries_party_check;
alter table public.ledger_entries add constraint ledger_entries_party_check
  check (party in ('host','platform','stripe_fee','refund'));

-- 3. Payments: the charge behind a capture (source of the host transfer), promo-code discounts and refunds.
alter table public.payments
  add column if not exists stripe_charge_id text,
  add column if not exists discount_amount integer not null default 0,
  add column if not exists refunded_amount integer not null default 0;
alter table public.payments drop constraint if exists payments_kind_check;
alter table public.payments add constraint payments_kind_check
  check (kind in ('hold','overage','credit_pack','refund'));

-- 4. Worldwide prices: a market per country in its own currency, plus XX (US dollars) for every
--    country without its own row. A new store is placed in its country's market automatically.
--    Prices are per bag in minor units: first 2 hours, each extra hour, the 24-hour cap, and the host's
--    minimum per bag.
insert into public.markets (code, currency, first_block_price, first_block_hours, hourly_price, daily_cap, host_min_per_bag, tax_rate, tax_label, languages, stripe_min_charge, credit_packs, valuables_limit, claim_limit, default_timezone, coin_value)
values
  ('XX', 'USD', 400, 2, 150, 900, 200, 0, 'tax', '{en}', 50, '{500,2000,5000}', 50000, 50000, 'UTC', 1),
  ('US', 'USD', 500, 2, 200, 1200, 250, 0, 'sales tax', '{en}', 50, '{500,2000,5000}', 50000, 50000, 'America/New_York', 1),
  ('CA', 'CAD', 600, 2, 250, 1500, 300, 0.13, 'HST', '{en}', 50, '{500,2000,5000}', 50000, 50000, 'America/Toronto', 1),
  ('MX', 'MXN', 6000, 2, 2500, 15000, 3000, 0.16, 'IVA', '{en}', 1000, '{10000,40000,100000}', 1000000, 1000000, 'America/Mexico_City', 100),
  ('BR', 'BRL', 2000, 2, 800, 5000, 1000, 0, 'tax', '{en}', 50, '{2000,10000,25000}', 300000, 300000, 'America/Sao_Paulo', 100),
  ('IE', 'EUR', 450, 2, 180, 1000, 220, 0.23, 'VAT', '{en}', 50, '{500,2000,5000}', 50000, 50000, 'Europe/Dublin', 1),
  ('FR', 'EUR', 450, 2, 180, 1000, 220, 0.2, 'TVA', '{en}', 50, '{500,2000,5000}', 50000, 50000, 'Europe/Paris', 1),
  ('DE', 'EUR', 450, 2, 180, 1000, 220, 0.19, 'MwSt', '{en,de}', 50, '{500,2000,5000}', 50000, 50000, 'Europe/Berlin', 1),
  ('ES', 'EUR', 400, 2, 150, 900, 200, 0.21, 'IVA', '{en}', 50, '{500,2000,5000}', 50000, 50000, 'Europe/Madrid', 1),
  ('IT', 'EUR', 450, 2, 180, 1000, 220, 0.22, 'IVA', '{en}', 50, '{500,2000,5000}', 50000, 50000, 'Europe/Rome', 1),
  ('NL', 'EUR', 500, 2, 200, 1100, 250, 0.21, 'BTW', '{en}', 50, '{500,2000,5000}', 50000, 50000, 'Europe/Amsterdam', 1),
  ('PT', 'EUR', 400, 2, 150, 900, 200, 0.23, 'IVA', '{en}', 50, '{500,2000,5000}', 50000, 50000, 'Europe/Lisbon', 1),
  ('AT', 'EUR', 450, 2, 180, 1000, 220, 0.2, 'USt', '{en,de}', 50, '{500,2000,5000}', 50000, 50000, 'Europe/Vienna', 1),
  ('BE', 'EUR', 450, 2, 180, 1000, 220, 0.21, 'TVA', '{en}', 50, '{500,2000,5000}', 50000, 50000, 'Europe/Brussels', 1),
  ('GR', 'EUR', 400, 2, 150, 900, 200, 0.24, 'VAT', '{en}', 50, '{500,2000,5000}', 50000, 50000, 'Europe/Athens', 1),
  ('CH', 'CHF', 600, 2, 250, 1400, 300, 0.081, 'MWST', '{en,de}', 50, '{500,2000,5000}', 50000, 50000, 'Europe/Zurich', 1),
  ('AE', 'AED', 1800, 2, 700, 4500, 900, 0.05, 'VAT', '{en}', 200, '{2000,8000,20000}', 200000, 200000, 'Asia/Dubai', 1),
  ('SG', 'SGD', 600, 2, 250, 1400, 300, 0.09, 'GST', '{en}', 50, '{500,2000,5000}', 50000, 50000, 'Asia/Singapore', 1),
  ('TH', 'THB', 12000, 2, 5000, 30000, 6000, 0.07, 'VAT', '{en}', 1000, '{20000,80000,200000}', 2000000, 2000000, 'Asia/Bangkok', 100),
  ('MY', 'MYR', 1500, 2, 600, 3600, 750, 0.08, 'SST', '{en}', 200, '{2000,8000,20000}', 200000, 200000, 'Asia/Kuala_Lumpur', 100),
  ('HK', 'HKD', 3500, 2, 1500, 9000, 1750, 0, 'tax', '{en}', 400, '{5000,20000,50000}', 400000, 400000, 'Asia/Hong_Kong', 100),
  ('AU', 'AUD', 700, 2, 300, 1600, 350, 0.1, 'GST', '{en}', 50, '{500,2000,5000}', 50000, 50000, 'Australia/Sydney', 1),
  ('NZ', 'NZD', 700, 2, 300, 1600, 350, 0.15, 'GST', '{en}', 50, '{500,2000,5000}', 50000, 50000, 'Pacific/Auckland', 1),
  ('ZA', 'ZAR', 6000, 2, 2500, 15000, 3000, 0.15, 'VAT', '{en}', 1000, '{10000,40000,100000}', 1000000, 1000000, 'Africa/Johannesburg', 100),
  ('TR', 'TRY', 12000, 2, 5000, 30000, 6000, 0.2, 'KDV', '{en}', 1000, '{20000,80000,200000}', 2000000, 2000000, 'Europe/Istanbul', 100),
  ('LK', 'LKR', 90000, 2, 35000, 220000, 45000, 0, 'tax', '{en,ta}', 10000, '{100000,400000,1000000}', 10000000, 10000000, 'Asia/Colombo', 100),
  ('NP', 'NPR', 40000, 2, 15000, 100000, 20000, 0.13, 'VAT', '{en,hi}', 10000, '{50000,200000,500000}', 5000000, 5000000, 'Asia/Kathmandu', 100)
on conflict (code) do nothing;
