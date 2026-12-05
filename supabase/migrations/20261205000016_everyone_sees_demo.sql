-- Every account sees the demo stores and can book them (5 Dec, after the hackathon demo): new accounts
-- start as demo accounts, so judges and testers who sign up find a full map instead of an empty one.
-- Before this, only guests and accounts marked by scripts/demo-data.mjs saw the made-up spots.
-- Real sign-ups still get their 50 welcome coins.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, name, language, terms_accepted_at, is_demo)
  values (
    new.id,
    nullif(split_part(coalesce(new.raw_user_meta_data->>'name', ''), ' ', 1), ''),
    new.raw_user_meta_data->>'language',
    case when (new.raw_user_meta_data->>'terms_accepted')::boolean then now() end,
    true
  )
  on conflict (user_id) do nothing;
  if not coalesce((new.raw_app_meta_data->>'is_demo')::boolean, false) then
    perform public.credit_add(new.id, 'HLC', 50, 'welcome', null, null);
  end if;
  return new;
end $$;

update public.profiles set is_demo = true where not is_demo;
