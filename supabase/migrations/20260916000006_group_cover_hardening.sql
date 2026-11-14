-- Security review fixes for the group cover feature.

-- 1. Recreating join_group_by_code re-applied Supabase's default EXECUTE grant
--    to anon, undoing auth_revoke_anon.sql. delete_my_account had the same gap
--    since it was created. Both are signed-in-only operations.
revoke execute on function public.join_group_by_code(text) from anon;
revoke execute on function public.delete_my_account() from anon;

-- 2. Group admins can write cover_image_url directly through the API. Pin it to
--    this group's own folder in this project's bucket so it cannot point
--    members' clients at an arbitrary external URL.
alter table public.groups
  add constraint groups_cover_image_url_own_bucket
  check (
    cover_image_url is null
    or cover_image_url like
      'https://kgdljbqjioigdrcminlq.supabase.co/storage/v1/object/public/group-covers/' || id::text || '/%'
  );
