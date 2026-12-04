-- Halt for Teams: remember which bags have reached the company's Stripe meter, so the scheduler can
-- resend the ones that failed (same identifier halt:bag:<bag id>, which Stripe deduplicates).
alter table public.bags add column if not exists meter_sent_at timestamptz;
create index if not exists bags_meter_pending_idx on public.bags (booking_id) where meter_sent_at is null;
