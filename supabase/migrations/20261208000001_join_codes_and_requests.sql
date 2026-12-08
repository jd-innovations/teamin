-- Custom join codes and "Approve new members" (docs/join-requests-design.md).

-- ---------------------------------------------------------------------------
-- 1. Direct writes to groups: only the descriptive columns. join_code changes go through set_join_code() and
--    regenerate_join_code(); approve_members through set_group_approval(). Closes the gap in docs/invite-design.md.
-- ---------------------------------------------------------------------------
revoke insert, update on public.groups from anon, authenticated;
grant insert (name, sport, description, location_name, latitude, longitude, created_by) on public.groups to authenticated;
grant update (name, sport, description, cover_image_url, location_name, latitude, longitude) on public.groups to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Codes: 6-12 letters and digits. A key column maps look-alikes (0 -> O, 1 and L -> I) and must be unique, so a
--    typed 0 for O still works and two teams can't hold codes that look the same.
-- ---------------------------------------------------------------------------
alter table public.groups drop constraint groups_join_code_check;
alter table public.groups add constraint groups_join_code_check check (join_code ~ '^[A-Z0-9]{6,12}$');
alter table public.groups add column join_code_key text generated always as (translate(join_code, '01L', 'OII')) stored;
create unique index groups_join_code_key_idx on public.groups (join_code_key);

alter table public.groups add column approve_members boolean not null default false;

-- Typed text to the lookup key: letters and digits only, upper case, look-alikes mapped.
create or replace function app.join_code_lookup_key(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select translate(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), '01L', 'OII')
$$;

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
    exit when not exists (select 1 from public.groups where join_code_key = app.join_code_lookup_key(code));
  end loop;
  return code;
end;
$$;

-- Every set_join_code try, for the 10-an-hour limit and as a record of who changed a code.
create table public.join_code_attempts (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  code text not null,
  ok boolean not null,
  attempted_at timestamptz not null default now()
);
create index join_code_attempts_user_time on public.join_code_attempts (user_id, attempted_at desc);
create index join_code_attempts_group on public.join_code_attempts (group_id);
alter table public.join_code_attempts enable row level security;
revoke all on public.join_code_attempts from anon, authenticated;

-- Team admins only. Returns 'ok' or 'taken' (never which team has it); bad codes raise.
create or replace function public.set_join_code(p_group uuid, p_code text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := app.current_user_id();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if v_me is null or not app.is_group_admin(p_group, v_me) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where id = v_me and (banned_at is not null or suspended_until > now())) then
    raise exception 'account_banned' using errcode = '42501';
  end if;
  if (select count(*) from public.join_code_attempts where user_id = v_me and attempted_at > now() - interval '1 hour') >= 10 then
    raise exception 'code_change_limit' using errcode = '54000';
  end if;
  if v_code !~ '^[A-Z0-9]{6,12}$' then
    raise exception 'code_length' using errcode = '22023';
  end if;
  if v_code !~ '[0-9]' then
    raise exception 'code_needs_digit' using errcode = '22023';
  end if;
  if v_code ~ '(TEAMIN|TEAMJOIN|ADMIN|SUPPORT|STAFF|MODERAT|OFFICIAL|APPLE|GOOGLE)'
     or app.objectionable_severity(v_code) is not null then
    raise exception 'code_not_allowed' using errcode = '22023';
  end if;

  if exists (select 1 from public.groups where join_code_key = app.join_code_lookup_key(v_code) and id <> p_group) then
    insert into public.join_code_attempts (group_id, user_id, code, ok) values (p_group, v_me, v_code, false);
    return 'taken';
  end if;

  update public.groups set join_code = v_code where id = p_group;
  insert into public.join_code_attempts (group_id, user_id, code, ok) values (p_group, v_me, v_code, true);
  return 'ok';
end;
$$;

-- Team admins only: turn "Approve new members" on or off.
create or replace function public.set_group_approval(p_group uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if app.current_user_id() is null or not app.is_group_admin(p_group) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.groups set approve_members = coalesce(p_on, false) where id = p_group;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Join requests
-- ---------------------------------------------------------------------------
create table public.join_requests (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz
);
create unique index join_requests_one_pending on public.join_requests (group_id, user_id) where status = 'pending';
create index join_requests_group_status on public.join_requests (group_id, status, created_at desc);
create index join_requests_user on public.join_requests (user_id, created_at desc);
create index join_requests_decider on public.join_requests (decided_by);

alter table public.join_requests enable row level security;

create policy "requesters read own join requests"
  on public.join_requests for select to authenticated
  using (user_id = app.current_user_id());

create policy "team admins read join requests"
  on public.join_requests for select to authenticated
  using (app.is_group_admin(group_id));

revoke all on public.join_requests from anon, authenticated;
grant select on public.join_requests to authenticated;

-- Banned or suspended accounts, and accounts that haven't accepted the current terms, can't ask to join.
create trigger join_requests_not_banned before insert on public.join_requests
  for each row execute function app.assert_not_banned();

-- Requests left pending for 30 days no longer count.
create or replace function app.join_request_live(p_status text, p_created timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_status = 'pending' and p_created > now() - interval '30 days'
$$;

-- Shared by both join RPCs. Returns the team and what happened: joined, requested, already_member, already_requested,
-- or null for a wrong code (recorded as a failed attempt; 10 an hour).
create or replace function app.join_with_code(p_code text, out o_group public.groups, out o_status text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := app.current_user_id();
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if (select count(*) from public.group_join_attempts a
      where a.user_id = v_user and a.attempted_at > now() - interval '1 hour') >= 10 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;

  select * into o_group from public.groups g where g.join_code_key = app.join_code_lookup_key(p_code);
  if not found then
    delete from public.group_join_attempts a where a.user_id = v_user and a.attempted_at < now() - interval '1 day';
    insert into public.group_join_attempts (user_id) values (v_user);
    o_status := null;
    return;
  end if;

  if exists (select 1 from public.group_members m where m.group_id = o_group.id and m.user_id = v_user) then
    o_status := 'already_member';
    return;
  end if;

  if not o_group.approve_members then
    insert into public.group_members (group_id, user_id, role) values (o_group.id, v_user, 'member');
    o_status := 'joined';
    return;
  end if;

  if exists (select 1 from public.join_requests r
             where r.group_id = o_group.id and r.user_id = v_user and app.join_request_live(r.status, r.created_at)) then
    o_status := 'already_requested';
    return;
  end if;
  if (select count(*) from public.join_requests r where r.user_id = v_user and r.created_at > now() - interval '1 day') >= 20 then
    raise exception 'request_limit' using errcode = '54000';
  end if;
  -- An expired pending row would block the unique index; close it first.
  update public.join_requests set status = 'cancelled'
    where group_id = o_group.id and user_id = v_user and status = 'pending';
  insert into public.join_requests (group_id, user_id) values (o_group.id, v_user);
  o_status := 'requested';
end;
$$;
revoke execute on function app.join_with_code(text) from public, anon, authenticated;

create or replace function app.on_join_request_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform app.notify('join_request', jsonb_build_object('id', new.id));
  return new;
end;
$$;

create trigger join_requests_notify after insert on public.join_requests
  for each row execute function app.on_join_request_insert();

-- New app: what happened, and the team's id and name (the name only, for a request).
create or replace function public.join_group_with_code(p_code text)
returns table (status text, group_id uuid, group_name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  select * into r from app.join_with_code(p_code);
  if r.o_status is null then
    return query select 'not_found'::text, null::uuid, null::text;
  else
    return query select r.o_status, (r.o_group).id, (r.o_group).name;
  end if;
end;
$$;

-- Old app builds: same signature and columns. A team that approves members records the request and returns no rows,
-- so nobody skips approval.
create or replace function public.join_group_by_code(p_code text)
returns table (
  id uuid,
  name text,
  sport text,
  description text,
  join_code text,
  created_by uuid,
  created_at timestamptz,
  cover_image_url text,
  already_member boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  select * into r from app.join_with_code(p_code);
  if r.o_status is null or r.o_status in ('requested', 'already_requested') then
    return;
  end if;
  return query
    select (r.o_group).id, (r.o_group).name, (r.o_group).sport, (r.o_group).description, (r.o_group).join_code,
           (r.o_group).created_by, (r.o_group).created_at, (r.o_group).cover_image_url, r.o_status = 'already_member';
end;
$$;

-- The requester's own pending requests, with the team name (they can't read the team row yet).
create or replace function public.my_join_requests()
returns table (id uuid, group_id uuid, group_name text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select r.id, r.group_id, g.name, r.created_at
  from public.join_requests r
  join public.groups g on g.id = r.group_id
  where r.user_id = app.current_user_id() and app.join_request_live(r.status, r.created_at)
  order by r.created_at desc
$$;

-- A team's pending requests with the requester's name and photo (team admins only).
create or replace function public.group_join_requests(p_group uuid)
returns table (id uuid, user_id uuid, display_name text, avatar_url text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if app.current_user_id() is null or not app.is_group_admin(p_group) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select r.id, r.user_id, p.display_name, p.avatar_url, r.created_at
    from public.join_requests r
    join public.profiles p on p.id = r.user_id
    where r.group_id = p_group and app.join_request_live(r.status, r.created_at) and p.banned_at is null
    order by r.created_at;
end;
$$;

create or replace function public.cancel_join_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.join_requests set status = 'cancelled', decided_at = now()
  where id = p_request and user_id = app.current_user_id() and status = 'pending';
end;
$$;

-- Team admins: approve (adds the member) or decline. Refuses requests already handled or expired.
create or replace function public.decide_join_request(p_request uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := app.current_user_id();
  v_req public.join_requests;
begin
  select * into v_req from public.join_requests where id = p_request for update;
  if not found or v_me is null or not app.is_group_admin(v_req.group_id, v_me) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where id = v_me and (banned_at is not null or suspended_until > now())) then
    raise exception 'account_banned' using errcode = '42501';
  end if;
  if not app.join_request_live(v_req.status, v_req.created_at)
     or exists (select 1 from public.profiles where id = v_req.user_id and banned_at is not null) then
    raise exception 'request_closed' using errcode = 'P0029';
  end if;

  update public.join_requests
  set status = case when p_approve then 'approved' else 'declined' end, decided_by = v_me, decided_at = now()
  where id = p_request;

  if p_approve then
    insert into public.group_members (group_id, user_id, role)
    values (v_req.group_id, v_req.user_id, 'member')
    on conflict do nothing;
    perform app.notify('join_approved', jsonb_build_object('id', p_request));
  else
    perform app.notify('join_declined', jsonb_build_object('id', p_request));
  end if;
end;
$$;

revoke execute on function public.set_join_code(uuid, text) from public, anon;
revoke execute on function public.set_group_approval(uuid, boolean) from public, anon;
revoke execute on function public.join_group_with_code(text) from public, anon;
revoke execute on function public.join_group_by_code(text) from public, anon;
revoke execute on function public.my_join_requests() from public, anon;
revoke execute on function public.group_join_requests(uuid) from public, anon;
revoke execute on function public.cancel_join_request(uuid) from public, anon;
revoke execute on function public.decide_join_request(uuid, boolean) from public, anon;
grant execute on function public.set_join_code(uuid, text) to authenticated;
grant execute on function public.set_group_approval(uuid, boolean) to authenticated;
grant execute on function public.join_group_with_code(text) to authenticated;
grant execute on function public.join_group_by_code(text) to authenticated;
grant execute on function public.my_join_requests() to authenticated;
grant execute on function public.group_join_requests(uuid) to authenticated;
grant execute on function public.cancel_join_request(uuid) to authenticated;
grant execute on function public.decide_join_request(uuid, boolean) to authenticated;
