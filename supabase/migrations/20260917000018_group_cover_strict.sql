-- Tighten the group cover rule to match avatars: one file directly in the group's own folder of
-- this project's public group-covers bucket. The older LIKE check (kept; dropping it needs the
-- dashboard) allowed anything after the folder, such as subpaths, "..", or a query string.
alter table public.groups
  add constraint groups_cover_image_url_strict
  check (
    cover_image_url is null
    or cover_image_url ~ (
      '^https://kgdljbqjioigdrcminlq\.supabase\.co/storage/v1/object/public/group-covers/'
      || id::text || '/[A-Za-z0-9_-][A-Za-z0-9._-]*$'
    )
  );
