-- On Supabase, pgcrypto lives in the `extensions` schema, and reserve_booking runs with
-- search_path = public, so the unqualified gen_random_bytes() call failed and no booking could be made.
create or replace function public.new_booking_code() returns text
language plpgsql volatile set search_path = public, extensions as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
  bytes bytea;
begin
  loop
    bytes := extensions.gen_random_bytes(6);
    code := '';
    for i in 0..5 loop
      code := code || substr(alphabet, (get_byte(bytes, i) % 31) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.bookings where booking_code = code);
  end loop;
  return code;
end $$;
