-- profiles and groups are readable by members for normal use, so these views
-- must gate on the admin check themselves rather than rely on table policies.
create or replace view public.admin_users
with (security_invoker = true)
as
  select p.id, p.display_name, p.role, p.banned_at, p.banned_reason, p.created_at,
         (select count(*) from public.group_members gm where gm.user_id = p.id) as group_count,
         (select count(*) from public.listings l where l.seller_id = p.id and l.status = 'active') as active_listings
  from public.profiles p
  where app.is_admin();

create or replace view public.admin_groups
with (security_invoker = true)
as
  select g.*, (select count(*) from public.group_members gm where gm.group_id = g.id) as member_count,
         p.display_name as creator_name
  from public.groups g
  join public.profiles p on p.id = g.created_by
  where app.is_admin();
