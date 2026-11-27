-- Group invites (docs/invite-design.md): every member can share the join code as a link or QR code,
-- so the code travels further than before. Two guards:
--   1. Wrong codes are rate limited per user (10 an hour), so nobody can walk the code space.
--   2. Group admins can replace the code; old links and QR codes stop working.

create table public.group_join_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index group_join_attempts_user_time on public.group_join_attempts (user_id, attempted_at desc);

-- Written only by join_group_by_code (SECURITY DEFINER); no client access at all.
alter table public.group_join_attempts enable row level security;
revoke all on public.group_join_attempts from anon, authenticated;

-- Same signature and return type as before, so existing grants stay (authenticated only).
-- A wrong code now records a failed attempt and returns no rows instead of raising, because a
-- raised error would roll the attempt back. The client already reads "no rows" as not found.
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
  v_user uuid := app.current_user_id();
  v_group public.groups%rowtype;
  v_existing boolean;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if (
    select count(*) from public.group_join_attempts a
    where a.user_id = v_user and a.attempted_at > now() - interval '1 hour'
  ) >= 10 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;

  select * into v_group
  from public.groups g
  where g.join_code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));

  if not found then
    delete from public.group_join_attempts a where a.user_id = v_user and a.attempted_at < now() - interval '1 day';
    insert into public.group_join_attempts (user_id) values (v_user);
    return;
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
           v_group.join_code, v_group.created_by, v_group.created_at, v_group.cover_image_url, v_existing;
end;
$$;

-- Group admins only: replace the join code with a fresh random one and return it.
create function public.regenerate_join_code(p_group uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
begin
  if not app.is_group_admin(p_group) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  update public.groups
  set join_code = app.generate_join_code()
  where id = p_group
  returning join_code into v_code;

  return v_code;
end;
$$;

revoke execute on function public.regenerate_join_code(uuid) from public;
revoke execute on function public.regenerate_join_code(uuid) from anon;
grant execute on function public.regenerate_join_code(uuid) to authenticated;
