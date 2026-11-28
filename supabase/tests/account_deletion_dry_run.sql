-- Dry run of app.erase_account (docs/account-deletion-design.md) on the seed account "Jordan Dev".
-- Paste into the Supabase SQL editor AFTER migration 20260929000005. Nothing is kept: the block ends
-- with an exception, which rolls everything back. Read the RESULT line in the error message.
-- Expected: profile/auth/msgs/listings/memberships/details left all 0, no affected group without an
-- admin, no events still created by the user.
do $$
declare
  p_user uuid := '00000000-0000-4000-8000-000000000001';
  affected uuid[];
  groups_before int;
begin
  select array_agg(group_id) into affected from public.group_members where user_id = p_user;
  select count(*) into groups_before from public.groups;

  perform app.erase_account(p_user);

  raise exception 'RESULT: groups % -> % | profile left % | auth left % | msgs left % | listings left % | memberships left % | details/settings/terms left % | affected groups without an admin % | events still created by user %',
    groups_before,
    (select count(*) from public.groups),
    (select count(*) from public.profiles where id = p_user),
    (select count(*) from auth.users where id = p_user),
    (select count(*) from public.messages where sender_id = p_user),
    (select count(*) from public.listings where seller_id = p_user),
    (select count(*) from public.group_members where user_id = p_user),
    (select count(*) from public.profile_details where user_id = p_user)
      + (select count(*) from public.user_settings where user_id = p_user)
      + (select count(*) from public.user_terms where user_id = p_user),
    (select count(*) from public.groups grp where grp.id = any(affected)
       and not exists (select 1 from public.group_members gm where gm.group_id = grp.id and gm.role = 'admin')),
    (select count(*) from public.events where created_by = p_user);
end $$;
