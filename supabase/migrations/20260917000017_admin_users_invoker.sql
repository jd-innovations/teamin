-- admin_users back to security_invoker (20260917000015 had switched it to run as its owner so
-- admins could read banned_reason, which members no longer have a column grant for). Instead,
-- the reason comes from app.admin_ban_reason(), which returns it to admins only. Same columns, same
-- order, so this is a plain create or replace.

create or replace function app.admin_ban_reason(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.banned_reason from public.profiles p where p.id = p_user_id and app.is_admin();
$$;

revoke execute on function app.admin_ban_reason(uuid) from public, anon;
grant execute on function app.admin_ban_reason(uuid) to authenticated;

create or replace view public.admin_users as
select p.id,
       p.display_name,
       p.role,
       p.banned_at,
       app.admin_ban_reason(p.id) as banned_reason,
       p.created_at,
       (select count(*) from public.group_members gm where gm.user_id = p.id) as group_count,
       (select count(*) from public.listings l where l.seller_id = p.id and l.status = 'active'::public.listing_status) as active_listings
from public.profiles p
where app.is_admin();

alter view public.admin_users set (security_invoker = true);
