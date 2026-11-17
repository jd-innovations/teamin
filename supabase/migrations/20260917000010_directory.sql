-- User directory (docs/directory-design.md): opt-in, adults only, approximate areas.
--
-- Directory fields live in their own table, not on profiles (which every signed-in user can read
-- for display names). Rows are private to their owner; other people only reach them through
-- search_directory(), which returns listed adults who aren't banned, aren't the caller, and have no
-- block either way. Coordinates are rounded to 2 decimals (~1 km) on write, so an exact point is
-- never stored.

create table public.directory_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  listed boolean not null default false,
  adult_confirmed_at timestamptz,
  role text not null default 'player' check (role in ('player', 'coach', 'organizer', 'parent')),
  bio text not null default '' check (char_length(bio) <= 300),
  area_name text not null default '' check (char_length(area_name) <= 100),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  sports jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  constraint directory_coords_together check ((latitude is null) = (longitude is null)),
  constraint directory_listed_requires_adult check (not listed or adult_confirmed_at is not null)
);

alter table public.directory_profiles enable row level security;

create policy "owners read their directory profile" on public.directory_profiles
  for select to authenticated using (user_id = app.current_user_id());
create policy "owners create their directory profile" on public.directory_profiles
  for insert to authenticated with check (user_id = app.current_user_id());
create policy "owners update their directory profile" on public.directory_profiles
  for update to authenticated using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
create policy "owners delete their directory profile" on public.directory_profiles
  for delete to authenticated using (user_id = app.current_user_id());

revoke all on public.directory_profiles from anon;

-- Normalizes a write: rounded coordinates, server time for the 18+ confirmation (and it can't be
-- backdated or moved), and sports rebuilt from the allowed lists (at most 8).
create or replace function app.directory_profile_normalize()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_item jsonb;
  v_sports jsonb := '[]'::jsonb;
  v_sport text;
  v_skill text;
begin
  new.latitude := round(new.latitude::numeric, 2);
  new.longitude := round(new.longitude::numeric, 2);
  new.bio := btrim(new.bio);
  new.area_name := btrim(new.area_name);
  new.updated_at := now();

  if tg_op = 'INSERT' then
    new.adult_confirmed_at := case when new.adult_confirmed_at is null then null else now() end;
  elsif old.adult_confirmed_at is not null then
    new.adult_confirmed_at := case when new.adult_confirmed_at is null then null else old.adult_confirmed_at end;
  elsif new.adult_confirmed_at is not null then
    new.adult_confirmed_at := now();
  end if;

  if jsonb_typeof(new.sports) <> 'array' or jsonb_array_length(new.sports) > 8 then
    raise exception 'invalid_sports' using errcode = '22023';
  end if;
  for v_item in select * from jsonb_array_elements(new.sports) loop
    v_sport := v_item ->> 'sport';
    v_skill := coalesce(v_item ->> 'skill', 'intermediate');
    if v_sport not in ('Baseball & Softball', 'Basketball', 'Cycling', 'Fitness & Training', 'Football', 'Hockey', 'Lacrosse',
                       'Pickleball', 'Running & Track', 'Soccer', 'Swimming', 'Tennis', 'Volleyball', 'Other')
       or v_skill not in ('beginner', 'intermediate', 'advanced', 'competitive') then
      raise exception 'invalid_sports' using errcode = '22023';
    end if;
    if not v_sports @> jsonb_build_array(jsonb_build_object('sport', v_sport)) then
      v_sports := v_sports || jsonb_build_array(jsonb_build_object('sport', v_sport, 'skill', v_skill));
    end if;
  end loop;
  new.sports := v_sports;
  return new;
end;
$$;

create trigger directory_profiles_normalize before insert or update on public.directory_profiles
  for each row execute function app.directory_profile_normalize();

create trigger directory_profiles_block_banned before insert or update on public.directory_profiles
  for each row execute function app.assert_not_banned();

create index directory_profiles_listed_idx on public.directory_profiles (listed) where listed;

-- Search and map. Caller location is optional (their own rounded area or rounded device location);
-- distance is great-circle km over the rounded points. At most 200 rows per call.
create or replace function public.search_directory(
  p_query text default null,
  p_sport text default null,
  p_skill text default null,
  p_role text default null,
  p_latitude double precision default null,
  p_longitude double precision default null,
  p_max_km double precision default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  role text,
  bio text,
  area_name text,
  latitude double precision,
  longitude double precision,
  sports jsonb,
  distance_km numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select app.current_user_id() as id),
  base as (
    select d.user_id, p.display_name, p.avatar_url, d.role, d.bio, d.area_name, d.latitude, d.longitude, d.sports,
      case when p_latitude is not null and p_longitude is not null and d.latitude is not null then
        round((6371 * 2 * asin(sqrt(
          power(sin(radians(d.latitude - round(p_latitude::numeric, 2)::float8) / 2), 2) +
          cos(radians(round(p_latitude::numeric, 2)::float8)) * cos(radians(d.latitude)) *
          power(sin(radians(d.longitude - round(p_longitude::numeric, 2)::float8) / 2), 2))))::numeric, 1)
      end as distance_km
    from public.directory_profiles d
    join public.profiles p on p.id = d.user_id
    cross join me
    where me.id is not null
      and d.listed
      and d.adult_confirmed_at is not null
      and p.banned_at is null
      and d.user_id <> me.id
      and not app.is_block_between(me.id, d.user_id)
      and (p_query is null or btrim(p_query) = ''
           or p.display_name ilike '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%')
      and (p_role is null or d.role = p_role)
      and (p_sport is null or d.sports @> jsonb_build_array(
            case when p_skill is null then jsonb_build_object('sport', p_sport)
                 else jsonb_build_object('sport', p_sport, 'skill', p_skill) end))
      and (p_sport is not null or p_skill is null or exists (
            select 1 from jsonb_array_elements(d.sports) s where s ->> 'skill' = p_skill))
  )
  select * from base
  where p_max_km is null or (distance_km is not null and distance_km <= p_max_km)
  order by distance_km nulls last, display_name
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke execute on function public.search_directory(text, text, text, text, double precision, double precision, double precision, integer, integer) from public, anon;
grant execute on function public.search_directory(text, text, text, text, double precision, double precision, double precision, integer, integer) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Direct chats: the directory makes it easy to message strangers, so starting new direct chats is
-- capped at 20 a day per person. Existing chats always reopen.
-- ---------------------------------------------------------------------------------------------

alter table public.conversations add column created_by uuid references public.profiles (id) on delete set null;
create index conversations_created_by_idx on public.conversations (created_by);

create or replace function public.get_or_create_direct_conversation(p_other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_user uuid := app.current_user_id();
  v_key text;
  v_id uuid;
begin
  if p_other_user_id = v_user then
    raise exception 'cannot_message_self' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_other_user_id) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;
  if app.is_block_between(v_user, p_other_user_id) then
    raise exception 'user_blocked' using errcode = '42501';
  end if;
  v_key := least(v_user::text, p_other_user_id::text) || ':' || greatest(v_user::text, p_other_user_id::text);

  select id into v_id from public.conversations where direct_key = v_key;
  if v_id is null then
    if (select count(*) from public.conversations c where c.created_by = v_user and c.created_at > now() - interval '1 day') >= 20 then
      raise exception 'rate_limited' using errcode = '54000';
    end if;
    insert into public.conversations (type, direct_key, created_by) values ('direct', v_key, v_user) returning id into v_id;
    insert into public.conversation_members (conversation_id, user_id) values (v_id, v_user), (v_id, p_other_user_id);
  end if;
  return v_id;
end;
$function$;
