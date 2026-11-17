-- Member profiles: a profile page for every member (docs/profile-design.md).
--
-- profiles keeps the name and photo that every signed-in member already sees next to messages,
-- rosters and listings. The extra "about" fields live in profile_details, private to the owner
-- (and admins). Everyone else reads them only through get_profile(), which applies blocks and bans:
--   * the viewer blocked them   -> name and photo only, blocked_by_me = true
--   * they blocked the viewer,
--     or they are banned        -> name and photo only, unavailable = true (no hint which)
-- Admins and the owner always see everything.
--
-- Also tightens profiles writes from clients (app.profile_guard, 20260917000015):
--   * avatar_url must point into the member's own folder of this project's avatars bucket, so a
--     profile photo can't be an arbitrary URL (a tracking pixel would log every viewer's IP).
--   * display names can't claim to be staff ("admin", "moderator", "Team Joined").

create or replace function app.profile_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.id is distinct from old.id then
    raise exception 'profile_field_not_editable' using errcode = '42501';
  end if;

  -- Only client requests are restricted: migrations, the dashboard and SECURITY DEFINER
  -- functions (sign-up trigger, delete_my_account) run as other roles.
  if current_user in ('anon', 'authenticated') and not app.is_admin() then
    if tg_op = 'INSERT' then
      new.role := 'member';
      new.banned_at := null;
      new.banned_reason := null;
      new.created_at := now();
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
       and new.display_name ~* '(\m(admin|administrator|moderator|mod team)\M|team\s*joined)' then
      raise exception 'reserved_name' using errcode = '22023';
    end if;
  end if;

  new.display_name := btrim(new.display_name);
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profile_details
-- ---------------------------------------------------------------------------
create table public.profile_details (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  bio text not null default '' check (char_length(bio) <= 300),
  city text not null default '' check (char_length(city) <= 60),
  sports text[] not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.profile_details enable row level security;

create policy "owners read their profile details" on public.profile_details
  for select to authenticated using (user_id = app.current_user_id() or app.is_admin());
create policy "owners create their profile details" on public.profile_details
  for insert to authenticated with check (user_id = app.current_user_id());
create policy "owners update their profile details" on public.profile_details
  for update to authenticated using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());

revoke all on public.profile_details from anon, authenticated;
grant select on public.profile_details to authenticated;
grant insert (user_id, bio, city, sports) on public.profile_details to authenticated;
grant update (bio, city, sports) on public.profile_details to authenticated;

-- Trims text, keeps known sports only (same list as the directory), at most 8, no duplicates.
create or replace function app.profile_details_normalize()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_sport text;
  v_sports text[] := '{}';
begin
  new.bio := btrim(new.bio);
  new.city := btrim(new.city);
  new.updated_at := now();
  if coalesce(cardinality(new.sports), 0) > 8 then
    raise exception 'invalid_sports' using errcode = '22023';
  end if;
  foreach v_sport in array coalesce(new.sports, '{}') loop
    if v_sport not in ('Baseball & Softball', 'Basketball', 'Cycling', 'Fitness & Training', 'Football', 'Hockey', 'Lacrosse',
                       'Pickleball', 'Running & Track', 'Soccer', 'Swimming', 'Tennis', 'Volleyball', 'Other') then
      raise exception 'invalid_sports' using errcode = '22023';
    end if;
    if not v_sport = any (v_sports) then
      v_sports := v_sports || v_sport;
    end if;
  end loop;
  new.sports := v_sports;
  return new;
end;
$$;

revoke execute on function app.profile_details_normalize() from public, anon, authenticated;

create trigger profile_details_normalize before insert or update on public.profile_details
  for each row execute function app.profile_details_normalize();

create trigger profile_details_block_banned before insert or update on public.profile_details
  for each row execute function app.assert_not_banned();

-- ---------------------------------------------------------------------------
-- get_profile: the one way to read someone else's profile.
-- groups_in_common lists only groups both people belong to, so it reveals nothing the viewer
-- couldn't already see on those rosters.
-- ---------------------------------------------------------------------------
create or replace function public.get_profile(p_user_id uuid)
returns table (
  id uuid,
  display_name text,
  avatar_url text,
  member_since timestamptz,
  bio text,
  city text,
  sports text[],
  groups_in_common jsonb,
  is_self boolean,
  blocked_by_me boolean,
  unavailable boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := app.current_user_id();
  v_self boolean;
  v_admin boolean;
  v_blocked_by_me boolean;
  v_unavailable boolean;
  v_banned boolean;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select p.banned_at is not null into v_banned from public.profiles p where p.id = p_user_id;
  if not found then
    return;
  end if;

  v_self := p_user_id = v_me;
  v_admin := app.is_admin();
  v_blocked_by_me := not v_self and exists (
    select 1 from public.user_blocks b where b.blocker_id = v_me and b.blocked_id = p_user_id);
  v_unavailable := not v_self and not v_admin and (
    v_banned or exists (select 1 from public.user_blocks b where b.blocker_id = p_user_id and b.blocked_id = v_me));

  return query
  select p.id,
         p.display_name,
         p.avatar_url,
         p.created_at,
         case when v_unavailable or (v_blocked_by_me and not v_admin) then null else coalesce(d.bio, '') end,
         case when v_unavailable or (v_blocked_by_me and not v_admin) then null else coalesce(d.city, '') end,
         case when v_unavailable or (v_blocked_by_me and not v_admin) then null else coalesce(d.sports, '{}') end,
         case when v_unavailable or v_blocked_by_me or v_self then '[]'::jsonb else coalesce((
           select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name) order by g.name)
           from public.groups g
           where exists (select 1 from public.group_members a where a.group_id = g.id and a.user_id = v_me)
             and exists (select 1 from public.group_members b where b.group_id = g.id and b.user_id = p_user_id)
         ), '[]'::jsonb) end,
         v_self,
         v_blocked_by_me,
         v_unavailable
  from public.profiles p
  left join public.profile_details d on d.user_id = p.id
  where p.id = p_user_id;
end;
$$;

revoke execute on function public.get_profile(uuid) from public, anon;
grant execute on function public.get_profile(uuid) to authenticated;
