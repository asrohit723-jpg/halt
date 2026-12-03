-- Run once in the Supabase SQL editor after deploying the functions.
-- Replace <PROJECT_REF> and <CRON_SECRET> (the same value you set with `supabase secrets set CRON_SECRET=...`).
-- If pg_cron or pg_net is unavailable, the app triggers the scheduler whenever a booking is opened.
-- Check runs: select status_code, error_msg, created from net._http_response order by created desc limit 5;
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'halt-scheduler',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/scheduler',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', '<CRON_SECRET>'),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
  $$
);
