-- Phase 2: groups, group_members, join-by-code.
--
-- Auth does not exist until Phase 8. Until then, app.current_user_id() returns
-- the mock session's fixed UUID when there is no JWT. Phase 8 removes that
-- fallback so every policy becomes a real auth.uid() check with no rewrites.

create schema if not exists app;

create or replace function app.current_user_id()
returns uuid
language sql
stable
as $$
  select coalesce(auth.uid(), '00000000-0000-4000-8000-000000000001'::uuid);
$$;

-- ---------------------------------------------------------------------------
-- profiles: display data for any user id referenced by the app.
-- Phase 8 adds a trigger that inserts a row when an auth.users row is created.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key,
  display_name text not null check (char_length(display_name) between 1 and 80),
  avatar_url text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles are readable by everyone"
  on public.profiles for select
  using (true);

create policy "users update their own profile"
  on public.profiles for update
  using (id = app.current_user_id())
  with check (id = app.current_user_id());

-- ---------------------------------------------------------------------------
-- groups
-- ---------------------------------------------------------------------------
create type public.group_role as enum ('admin', 'member');

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  sport text not null check (char_length(sport) between 1 and 40),
  description text not null default '' check (char_length(description) <= 1000),
  join_code text not null unique check (join_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create index groups_created_by_idx on public.groups(created_by);

create table public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.group_role not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create index group_members_user_id_idx on public.group_members(user_id);

-- Join-code generator: 6 chars, no 0/O/1/I. Retries on the rare collision.
create or replace function app.generate_join_code()
returns text
language plpgsql
volatile
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.groups where join_code = code);
  end loop;
  return code;
end;
$$;

alter table public.groups alter column join_code set default app.generate_join_code();

-- Helper used by policies. security definer so it can read group_members
-- without recursing into that table's own policies.
create or replace function app.is_group_member(p_group_id uuid, p_user_id uuid default app.current_user_id())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = p_user_id
  );
$$;

create or replace function app.is_group_admin(p_group_id uuid, p_user_id uuid default app.current_user_id())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = p_user_id and role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.groups enable row level security;
alter table public.group_members enable row level security;

create policy "members can read their groups"
  on public.groups for select
  using (app.is_group_member(id));

create policy "anyone can create a group they own"
  on public.groups for insert
  with check (created_by = app.current_user_id());

create policy "admins can update their groups"
  on public.groups for update
  using (app.is_group_admin(id))
  with check (app.is_group_admin(id));

create policy "admins can delete their groups"
  on public.groups for delete
  using (app.is_group_admin(id));

create policy "members can read the roster of their groups"
  on public.group_members for select
  using (app.is_group_member(group_id));

-- Creator becomes admin via trigger; joining goes through join_group_by_code.
-- Direct inserts are limited to a user adding themselves as admin of a group
-- they just created (the trigger path), so nobody can add others directly.
create policy "creator is inserted as admin"
  on public.group_members for insert
  with check (
    user_id = app.current_user_id()
    and role = 'admin'
    and exists (select 1 from public.groups g where g.id = group_id and g.created_by = app.current_user_id())
  );

create policy "admins can change roles"
  on public.group_members for update
  using (app.is_group_admin(group_id))
  with check (app.is_group_admin(group_id));

create policy "admins remove members, members remove themselves"
  on public.group_members for delete
  using (app.is_group_admin(group_id) or user_id = app.current_user_id());

-- Creator auto-joins as admin.
create or replace function app.add_creator_as_admin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.group_members (group_id, user_id, role)
  values (new.id, new.created_by, 'admin');
  return new;
end;
$$;

create trigger groups_add_creator_as_admin
  after insert on public.groups
  for each row execute function app.add_creator_as_admin();

-- ---------------------------------------------------------------------------
-- Join by code. security definer because the caller cannot yet read the group
-- (they are not a member) and must not be able to enumerate codes.
-- ---------------------------------------------------------------------------
create or replace function public.join_group_by_code(p_code text)
returns table (
  id uuid,
  name text,
  sport text,
  description text,
  join_code text,
  created_by uuid,
  created_at timestamptz,
  already_member boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := app.current_user_id();
  v_group public.groups%rowtype;
  v_existing boolean;
begin
  select * into v_group
  from public.groups g
  where g.join_code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'));

  if not found then
    raise exception 'group_not_found' using errcode = 'P0002';
  end if;

  select exists (
    select 1 from public.group_members m where m.group_id = v_group.id and m.user_id = v_user
  ) into v_existing;

  if not v_existing then
    insert into public.group_members (group_id, user_id, role)
    values (v_group.id, v_user, 'member');
  end if;

  return query
    select v_group.id, v_group.name, v_group.sport, v_group.description,
           v_group.join_code, v_group.created_by, v_group.created_at, v_existing;
end;
$$;

-- Roster view with profile data joined; inherits the group_members policies.
create view public.group_roster
with (security_invoker = true)
as
  select m.group_id, m.user_id, m.role, m.joined_at, p.display_name, p.avatar_url
  from public.group_members m
  join public.profiles p on p.id = m.user_id;
