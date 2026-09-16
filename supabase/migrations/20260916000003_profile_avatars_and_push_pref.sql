-- Profile photos: public-read bucket, uploads scoped to the uploader's own
-- folder. Mirrors the listing-images bucket policy from Phase 5. Each upload
-- gets a unique filename; profiles.avatar_url just points at the newest one.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "avatars are publicly readable"
  on storage.objects for select
  using (bucket_id = 'avatars');

create policy "users upload their own avatar"
  on storage.objects for insert
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = app.current_user_id()::text);

create policy "users delete their own avatar"
  on storage.objects for delete
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = app.current_user_id()::text);

-- Global push on/off preference, alongside the theme/font_scale row from Phase 8.
alter table public.user_settings
  add column push_enabled boolean not null default true;
