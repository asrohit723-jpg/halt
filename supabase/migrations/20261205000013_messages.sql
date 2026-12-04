-- In-app chat between a traveller and the host of the spot, scoped to one booking.
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists messages_booking_created_idx on public.messages (booking_id, created_at);

alter table public.messages enable row level security;

-- Only the booking's traveller or the owner of its spot can read or write the thread.
drop policy if exists messages_read on public.messages;
create policy messages_read on public.messages for select to authenticated using (public.can_see_booking(booking_id));
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and public.can_see_booking(booking_id));
-- No update or delete policy: read_at changes only through mark_messages_read below.

grant select, insert on public.messages to authenticated;

-- The recipient marks the other party's messages as read.
create or replace function public.mark_messages_read(p_booking uuid) returns void
language sql security definer set search_path = public as $$
  update public.messages
     set read_at = now()
   where booking_id = p_booking
     and sender_id <> auth.uid()
     and read_at is null
     and public.can_see_booking(p_booking);
$$;
revoke all on function public.mark_messages_read(uuid) from public, anon;
grant execute on function public.mark_messages_read(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;
