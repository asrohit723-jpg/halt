-- Self-hosted over-the-air updates (no Expo account). `npm run update:android` uploads the exported
-- JavaScript bundle and assets here; the `app_update` Edge Function serves the Expo Updates protocol
-- manifest that points at them. Files are content-addressed and never change once uploaded, so the
-- bucket is public for reads. Only the service role (the publish script) writes.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('app-updates', 'app-updates', true, 52428800)
    on conflict (id) do update set public = true, file_size_limit = 52428800;
  end if;
end $$;
