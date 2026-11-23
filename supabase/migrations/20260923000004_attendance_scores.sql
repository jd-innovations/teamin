-- Team tools, features 2 and 3: attendance marked by managers, and game results.

-- Attendance --------------------------------------------------------------------------------
create type public.attendance_status as enum ('present', 'absent');

create table public.event_attendance (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status public.attendance_status not null,
  marked_by uuid references public.profiles(id) on delete set null,
  marked_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index event_attendance_user_idx on public.event_attendance(user_id);
create index event_attendance_marked_by_idx on public.event_attendance(marked_by);

alter table public.event_attendance enable row level security;

-- Managers see the whole group's attendance; everyone else only their own mark.
create policy "own attendance or managers"
  on public.event_attendance for select
  to authenticated
  using (
    user_id = app.current_user_id()
    or exists (select 1 from public.events e where e.id = event_id and app.can_manage_group(e.group_id))
  );
-- No write policies: set_attendance below is the only writer.

-- p_status null clears the mark. Marking opens 30 minutes before the start.
create or replace function public.set_attendance(p_event_id uuid, p_user_id uuid, p_status public.attendance_status)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := app.current_user_id();
  v_event public.events;
begin
  select * into v_event from public.events where id = p_event_id;
  if not found then
    raise exception 'event_not_found' using errcode = 'P0002';
  end if;
  if v_me is null or not app.can_manage_group(v_event.group_id, v_me) then
    raise exception 'not_a_manager' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where id = v_me and banned_at is not null) then
    raise exception 'account_banned' using errcode = '42501';
  end if;
  if v_event.starts_at > now() + interval '30 minutes' then
    raise exception 'not_started' using errcode = 'P0011';
  end if;
  if not app.is_group_member(v_event.group_id, p_user_id) then
    raise exception 'not_a_member' using errcode = 'P0012';
  end if;

  if p_status is null then
    delete from public.event_attendance where event_id = p_event_id and user_id = p_user_id;
  else
    insert into public.event_attendance (event_id, user_id, status, marked_by, marked_at)
    values (p_event_id, p_user_id, p_status, v_me, now())
    on conflict (event_id, user_id) do update
      set status = excluded.status, marked_by = excluded.marked_by, marked_at = excluded.marked_at;
  end if;
end;
$$;

revoke execute on function public.set_attendance(uuid, uuid, public.attendance_status) from public, anon;
grant execute on function public.set_attendance(uuid, uuid, public.attendance_status) to authenticated;

grant select on public.event_attendance to authenticated;

-- Game results --------------------------------------------------------------------------------
-- Written by managers through the existing events update policy; only games carry a result.
alter table public.events
  add column opponent text not null default '' check (char_length(opponent) <= 80),
  add column score_us integer check (score_us between 0 and 999),
  add column score_them integer check (score_them between 0 and 999),
  add constraint events_score_pair check ((score_us is null) = (score_them is null)),
  add constraint events_result_games_only check (kind = 'game' or (score_us is null and opponent = ''));

-- A group's scored games, newest first (season record and recent results).
create view public.group_game_results
with (security_invoker = true)
as
  select e.group_id, e.id as event_id, e.title, e.opponent, e.starts_at, e.score_us, e.score_them
  from public.events e
  where e.kind = 'game' and e.score_us is not null;

grant select on public.group_game_results to authenticated;
