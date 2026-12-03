-- Private photo bucket. Uploads go through Edge Functions (2 MB, JPEG/PNG/WebP).
-- Signed-in users may create signed URLs only for approved spots' storefront photos;
-- every other photo is signed by an Edge Function after an ownership check.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('photos', 'photos', false, 2097152, array['image/jpeg','image/png','image/webp'])
    on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

    execute $p$
      create policy storefront_read on storage.objects for select to authenticated
      using (
        bucket_id = 'photos'
        and (storage.foldername(name))[1] = 'spots'
        and storage.filename(name) like 'storefront%'
        and exists (select 1 from public.spots s where s.id::text = (storage.foldername(name))[2] and s.status = 'approved')
      )
    $p$;
  end if;
end $$;
