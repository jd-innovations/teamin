-- Phase 6.5: admin role and dashboard policies. Same auth system, extra
-- policies keyed on app.is_admin() rather than ownership.

create type public.app_role as enum ('member', 'admin');

alter table public.profiles
  add column role public.app_role not null default 'member',
  add column banned_at timestamptz,
  add column banned_reason text;

-- The mock user is the first admin so the dashboard is testable before Phase 8.
update public.profiles set role = 'admin' where id = '00000000-0000-4000-8000-000000000001';

create or replace function app.is_admin(p_user_id uuid default app.current_user_id())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = p_user_id and role = 'admin' and banned_at is null);
$$;

grant execute on function app.is_admin(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Promo codes: admins have full control; users still only touch them via RPC.
-- ---------------------------------------------------------------------------
create policy "admins read promo codes" on public.promo_codes for select using (app.is_admin());
create policy "admins create promo codes" on public.promo_codes for insert with check (app.is_admin());
create policy "admins update promo codes" on public.promo_codes for update using (app.is_admin()) with check (app.is_admin());
create policy "admins delete promo codes" on public.promo_codes for delete using (app.is_admin());
create policy "admins read all redemptions" on public.wallet_redemptions for select using (app.is_admin());

-- ---------------------------------------------------------------------------
-- Users and groups
-- ---------------------------------------------------------------------------
create policy "admins update any profile" on public.profiles for update using (app.is_admin()) with check (app.is_admin());
create policy "admins delete profiles" on public.profiles for delete using (app.is_admin());

create policy "admins read all groups" on public.groups for select using (app.is_admin());
create policy "admins update any group" on public.groups for update using (app.is_admin()) with check (app.is_admin());
create policy "admins delete any group" on public.groups for delete using (app.is_admin());
create policy "admins read all rosters" on public.group_members for select using (app.is_admin());
create policy "admins remove any member" on public.group_members for delete using (app.is_admin());

-- ---------------------------------------------------------------------------
-- Marketplace moderation
-- ---------------------------------------------------------------------------
create policy "admins read all listings" on public.listings for select using (app.is_admin());
create policy "admins update any listing" on public.listings for update using (app.is_admin()) with check (app.is_admin());

-- ---------------------------------------------------------------------------
-- Message moderation
-- ---------------------------------------------------------------------------
create policy "admins read all reports" on public.message_reports for select using (app.is_admin());
create policy "admins resolve reports" on public.message_reports for update using (app.is_admin()) with check (app.is_admin());
create policy "admins read all messages" on public.messages for select using (app.is_admin());
create policy "admins remove any message" on public.messages for update using (app.is_admin()) with check (app.is_admin());

-- Banned users cannot write. Enforced centrally so no per-table policy is missed.
create or replace function app.assert_not_banned()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.profiles where id = app.current_user_id() and banned_at is not null) then
    raise exception 'account_banned' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger messages_block_banned before insert on public.messages for each row execute function app.assert_not_banned();
create trigger listings_block_banned before insert on public.listings for each row execute function app.assert_not_banned();
create trigger groups_block_banned before insert on public.groups for each row execute function app.assert_not_banned();
create trigger events_block_banned before insert on public.events for each row execute function app.assert_not_banned();

-- ---------------------------------------------------------------------------
-- Dashboard views (admin-only through the underlying policies)
-- ---------------------------------------------------------------------------
create view public.admin_report_queue
with (security_invoker = true)
as
  select r.id as report_id, r.reason, r.status, r.created_at as reported_at, r.resolved_at,
         m.id as message_id, m.body as message_body, m.deleted_at as message_deleted_at, m.conversation_id,
         s.id as sender_id, s.display_name as sender_name, s.banned_at as sender_banned_at,
         p.id as reporter_id, p.display_name as reporter_name
  from public.message_reports r
  join public.messages m on m.id = r.message_id
  join public.profiles s on s.id = m.sender_id
  join public.profiles p on p.id = r.reporter_id;

create view public.admin_promo_code_stats
with (security_invoker = true)
as
  select c.*, (select count(*) from public.wallet_redemptions w where w.code_id = c.id) as redemption_count
  from public.promo_codes c;

create view public.admin_users
with (security_invoker = true)
as
  select p.id, p.display_name, p.role, p.banned_at, p.banned_reason, p.created_at,
         (select count(*) from public.group_members gm where gm.user_id = p.id) as group_count,
         (select count(*) from public.listings l where l.seller_id = p.id and l.status = 'active') as active_listings
  from public.profiles p;

create view public.admin_groups
with (security_invoker = true)
as
  select g.*, (select count(*) from public.group_members gm where gm.group_id = g.id) as member_count,
         p.display_name as creator_name
  from public.groups g
  join public.profiles p on p.id = g.created_by;
