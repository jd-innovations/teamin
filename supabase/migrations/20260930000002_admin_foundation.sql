-- Admin dashboard phase 1 (docs/admin-foundation-design.md): roles, two-step requirement switch,
-- moderator access, append-only activity log, admin search.

-- ---------------------------------------------------------------------------
-- Settings (dashboard switches). Readable by staff, changed by admins.
-- ---------------------------------------------------------------------------
create table public.app_settings (
  key text primary key check (key ~ '^[a-z_]{1,60}$'),
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

insert into public.app_settings (key, value) values ('admin_mfa_required', 'false')
on conflict (key) do nothing;

-- True when two-step isn't required yet, or this session passed it (JWT aal2).
create or replace function app.mfa_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select (value #>> '{}')::boolean from public.app_settings where key = 'admin_mfa_required'), false) = false
      or coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

-- Admin: role admin, not banned, and (for the signed-in user) two-step when required.
create or replace function app.is_admin(p_user_id uuid default app.current_user_id())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = p_user_id and role = 'admin' and banned_at is null)
     and (p_user_id is distinct from auth.uid() or app.mfa_ok());
$$;

-- Staff: admin or moderator, same conditions.
create or replace function app.is_staff(p_user_id uuid default app.current_user_id())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = p_user_id and role in ('admin', 'moderator') and banned_at is null)
     and (p_user_id is distinct from auth.uid() or app.mfa_ok());
$$;

grant execute on function app.is_staff(uuid) to anon, authenticated;
grant execute on function app.mfa_ok() to anon, authenticated;

alter table public.app_settings enable row level security;
create policy "staff read settings" on public.app_settings for select using (app.is_staff());
create policy "admins change settings" on public.app_settings for update using (app.is_admin()) with check (app.is_admin());

-- ---------------------------------------------------------------------------
-- Moderator access: these policies move from is_admin() to is_staff(), keeping the rest of each
-- expression (for example the owner clause on directory_moderation).
-- ---------------------------------------------------------------------------
do $$
declare
  p record;
  v_qual text;
  v_check text;
  v_sql text;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (tablename, policyname) in (
        ('announcements', 'site admins delete announcements'),
        ('announcements', 'site admins read announcements'),
        ('content_reports', 'admins read all content reports'),
        ('content_reports', 'admins resolve content reports'),
        ('directory_moderation', 'owners and admins read directory moderation'),
        ('directory_profiles', 'admins read directory profiles'),
        ('events', 'site admins delete events'),
        ('events', 'site admins read events'),
        ('group_files', 'site admins delete group files'),
        ('group_files', 'site admins read group files'),
        ('group_members', 'admins remove any member'),
        ('group_members', 'admins read all rosters'),
        ('groups', 'admins read all groups'),
        ('listings', 'admins read all listings'),
        ('listings', 'admins update any listing'),
        ('message_reports', 'admins read all reports'),
        ('message_reports', 'admins resolve reports'),
        ('messages', 'admins read all messages'),
        ('messages', 'admins remove any message'),
        ('offers', 'buyer and seller read their offers'),
        ('profile_details', 'owners read their profile details'),
        ('profiles', 'admins update any profile'),
        ('user_terms', 'admins read terms acceptances')
      )
  loop
    v_qual := replace(p.qual, 'is_admin()', 'is_staff()');
    v_check := replace(p.with_check, 'is_admin()', 'is_staff()');
    v_sql := format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    if v_qual is not null then v_sql := v_sql || format(' using (%s)', v_qual); end if;
    if v_check is not null then v_sql := v_sql || format(' with check (%s)', v_check); end if;
    execute v_sql;
  end loop;
end;
$$;

-- Functions that let admins act now let moderators act (same body, is_staff()).
do $$
declare
  f text;
  v_def text;
begin
  foreach f in array array[
    'public.admin_set_directory_hidden(uuid,boolean,text)',
    'public.set_listing_status(uuid,text,uuid)',
    'app.listing_before_edit()',
    'public.get_profile(uuid)',
    'app.admin_ban_reason(uuid)'
  ] loop
    v_def := pg_get_functiondef(f::regprocedure);
    if position('app.is_admin()' in v_def) = 0 then
      raise exception 'expected is_admin() in %', f;
    end if;
    execute replace(v_def, 'app.is_admin()', 'app.is_staff()');
  end loop;
end;
$$;

-- Profiles: admins change anything; moderators change only ban fields, only of non-staff members.
create or replace function app.profile_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.id is distinct from old.id then
    raise exception 'profile_field_not_editable' using errcode = '42501';
  end if;

  -- Only client requests are restricted: migrations, the dashboard's service role and SECURITY DEFINER
  -- functions (sign-up trigger, account deletion) run as other roles.
  if current_user in ('anon', 'authenticated') and not app.is_admin() then
    if tg_op = 'INSERT' then
      new.role := 'member';
      new.banned_at := null;
      new.banned_reason := null;
      new.created_at := now();
    elsif new.id is distinct from app.current_user_id() and app.is_staff() then
      if old.role in ('admin', 'moderator')
         or new.role is distinct from old.role
         or new.display_name is distinct from old.display_name
         or new.avatar_url is distinct from old.avatar_url
         or new.created_at is distinct from old.created_at then
        raise exception 'profile_field_not_editable' using errcode = '42501';
      end if;
      return new;
    elsif new.role is distinct from old.role
       or new.banned_at is distinct from old.banned_at
       or new.banned_reason is distinct from old.banned_reason
       or new.created_at is distinct from old.created_at then
      raise exception 'profile_field_not_editable' using errcode = '42501';
    end if;

    if new.avatar_url is not null
       and (tg_op = 'INSERT' or new.avatar_url is distinct from old.avatar_url)
       and new.avatar_url !~ ('^https://kgdljbqjioigdrcminlq\.supabase\.co/storage/v1/object/public/avatars/'
                              || new.id::text || '/[A-Za-z0-9._-]+$') then
      raise exception 'invalid_avatar' using errcode = '22023';
    end if;

    if (tg_op = 'INSERT' or new.display_name is distinct from old.display_name)
       and new.display_name ~* '(\m(admin|administrator|moderator|mod team)\M|team\s*joined|\mteam\s*in\M)' then
      raise exception 'reserved_name' using errcode = '22023';
    end if;
  end if;

  new.display_name := btrim(new.display_name);
  return new;
end;
$$;

-- Dashboard views readable by staff.
create or replace view public.admin_users
with (security_invoker = true)
as
  select p.id, p.display_name, p.role, p.banned_at, app.admin_ban_reason(p.id) as banned_reason, p.created_at,
         (select count(*) from public.group_members gm where gm.user_id = p.id) as group_count,
         (select count(*) from public.listings l where l.seller_id = p.id and l.status = 'active'::public.listing_status) as active_listings
  from public.profiles p
  where app.is_staff();

create or replace view public.admin_groups
with (security_invoker = true)
as
  select g.id, g.name, g.sport, g.description, g.join_code, g.created_by, g.created_at,
         (select count(*) from public.group_members gm where gm.group_id = g.id) as member_count,
         p.display_name as creator_name
  from public.groups g
  join public.profiles p on p.id = g.created_by
  where app.is_staff();

-- ---------------------------------------------------------------------------
-- Activity log (append-only)
-- ---------------------------------------------------------------------------
create table public.admin_activity (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_name text,
  actor_role text,
  action text not null,
  table_name text not null,
  record_id text,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

create index admin_activity_created_idx on public.admin_activity (created_at desc);
create index admin_activity_actor_idx on public.admin_activity (actor_id);
create index admin_activity_record_idx on public.admin_activity (table_name, record_id);

alter table public.admin_activity enable row level security;
create policy "admins read the activity log" on public.admin_activity for select using (app.is_admin());

create or replace function app.admin_activity_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'admin_activity_is_append_only' using errcode = '42501';
end;
$$;

create trigger admin_activity_append_only before update or delete on public.admin_activity
  for each row execute function app.admin_activity_immutable();

-- Logs a change when the actor is staff, except on their own rows ('owner', column) or in groups
-- they manage ('group', column). 'always' logs every staff change.
create or replace function app.log_staff_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := app.current_user_id();
  v_role text;
  v_name text;
  v_row jsonb := to_jsonb(coalesce(new, old));
begin
  -- No actor (service role, jobs), or a cascade from a change that's already logged.
  if v_actor is null or pg_trigger_depth() > 1 then
    return coalesce(new, old);
  end if;
  select role::text, display_name into v_role, v_name from public.profiles where id = v_actor;
  if v_role is null or v_role not in ('admin', 'moderator') then
    return coalesce(new, old);
  end if;
  if tg_argv[0] = 'owner' and (v_row ->> tg_argv[1]) = v_actor::text then
    return coalesce(new, old);
  end if;
  if tg_argv[0] = 'group' and app.can_manage_group((v_row ->> tg_argv[1])::uuid, v_actor) then
    return coalesce(new, old);
  end if;
  insert into public.admin_activity (actor_id, actor_name, actor_role, action, table_name, record_id, before, after)
  values (
    v_actor, v_name, v_role, lower(tg_op), tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'key', v_row ->> 'user_id'),
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

-- Updates and inserts are logged after the change; deletes before (group membership still exists).
create trigger profiles_staff_log after update on public.profiles
  for each row execute function app.log_staff_change('owner', 'id');
create trigger listings_staff_log after update on public.listings
  for each row execute function app.log_staff_change('owner', 'seller_id');
create trigger messages_staff_log after update on public.messages
  for each row execute function app.log_staff_change('owner', 'sender_id');
create trigger message_reports_staff_log after update on public.message_reports
  for each row execute function app.log_staff_change('always');
create trigger content_reports_staff_log after update on public.content_reports
  for each row execute function app.log_staff_change('always');
create trigger groups_staff_log_update after update on public.groups
  for each row execute function app.log_staff_change('group', 'id');
create trigger groups_staff_log_delete before delete on public.groups
  for each row execute function app.log_staff_change('group', 'id');
create trigger events_staff_log before delete on public.events
  for each row execute function app.log_staff_change('group', 'group_id');
create trigger announcements_staff_log before delete on public.announcements
  for each row execute function app.log_staff_change('group', 'group_id');
create trigger group_files_staff_log before delete on public.group_files
  for each row execute function app.log_staff_change('group', 'group_id');
create trigger group_members_staff_log before delete on public.group_members
  for each row execute function app.log_staff_change('group', 'group_id');
create trigger directory_moderation_staff_log after insert or update on public.directory_moderation
  for each row execute function app.log_staff_change('always');
create trigger promo_codes_staff_log after insert or update on public.promo_codes
  for each row execute function app.log_staff_change('always');
create trigger promo_codes_staff_log_delete before delete on public.promo_codes
  for each row execute function app.log_staff_change('always');
create trigger app_settings_staff_log after update on public.app_settings
  for each row execute function app.log_staff_change('always');

-- ---------------------------------------------------------------------------
-- Search (Ctrl+K)
-- ---------------------------------------------------------------------------
create or replace function public.admin_search(p_query text)
returns table (kind text, id text, title text, subtitle text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_term text := btrim(coalesce(p_query, ''));
  v_like text;
  v_admin boolean := app.is_admin();
begin
  if not app.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(v_term) < 2 or char_length(v_term) > 100 then
    return;
  end if;
  v_like := '%' || replace(replace(replace(v_term, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  return query
    select 'person'::text, p.id::text, p.display_name,
           case when v_admin then coalesce(u.email::text, p.role::text) else p.role::text end
    from public.profiles p
    left join auth.users u on u.id = p.id
    where p.display_name ilike v_like or (v_admin and u.email ilike v_like) or p.id::text = v_term
    order by p.display_name
    limit 8;

  return query
    select 'group'::text, g.id::text, g.name, g.sport
    from public.groups g
    where g.name ilike v_like or g.id::text = v_term
    order by g.name
    limit 8;

  return query
    select 'listing'::text, l.id::text, l.title, l.status::text
    from public.listings l
    where l.title ilike v_like or l.id::text = v_term
    order by l.created_at desc
    limit 8;

  return query
    select 'report'::text, r.id::text, r.category::text || ' · ' || r.target_type::text, left(r.reason, 80)
    from public.content_reports r
    where r.reason ilike v_like or r.id::text = v_term
    order by r.created_at desc
    limit 8;
end;
$$;

grant execute on function public.admin_search(text) to authenticated;
