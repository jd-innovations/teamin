-- Automatic reminders and "Answer by" (docs/flow-improvements-plan.md, Batch B; docs/remind-design.md).

-- ---------------------------------------------------------------------------
-- 1. Per-team switch. Existing teams start off (no surprise pushes); teams created from now on start on.
-- ---------------------------------------------------------------------------
alter table public.groups add column auto_remind boolean not null default false;
alter table public.groups alter column auto_remind set default true;

-- Organizers (admins and co-managers) turn it on or off.
create or replace function public.set_group_auto_remind(p_group uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if app.current_user_id() is null or not app.can_manage_group(p_group) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.groups set auto_remind = coalesce(p_on, false) where id = p_group;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Answer by: whole days before the start, so every date of a repeating event gets its own deadline.
-- ---------------------------------------------------------------------------
alter table public.events add column answer_days smallint;
alter table public.events add constraint events_answer_days_range check (answer_days is null or answer_days between 1 and 7);

-- Organizers set it after create_event_series / update_event (their signatures stay as they are for older builds).
-- With p_following, the later dates of the same series get it too.
create or replace function public.set_event_answer_days(p_event uuid, p_days integer, p_following boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events;
begin
  select * into v_event from public.events where id = p_event;
  if not found or app.current_user_id() is null or not app.can_manage_group(v_event.group_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_days is not null and (p_days < 1 or p_days > 7) then
    raise exception 'answer_days_range' using errcode = '22023';
  end if;
  update public.events set answer_days = p_days
  where id = p_event
     or (p_following and v_event.series_id is not null and series_id = v_event.series_id and starts_at > v_event.starts_at);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Automatic reminders: event_reminders rows with no sender. Same table, so the once-a-day limit per event and the
--    10-a-day limit per team cover manual and automatic reminders together.
-- ---------------------------------------------------------------------------
alter table public.event_reminders alter column sent_by drop not null;

-- When the automatic reminder is due: 1 day before the answer-by time, or 2 days before the start.
create or replace function app.auto_remind_at(p_starts timestamptz, p_answer_days smallint)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select case
    when p_answer_days is not null then p_starts - make_interval(days => p_answer_days::int) - interval '24 hours'
    else p_starts - interval '48 hours'
  end
$$;

-- Hourly (cron job auto-remind). An event is picked up in the two hours after its time comes, once: never if any
-- reminder for it went out in the last 24 hours, or an automatic one ever did. Events created after their time
-- has passed are skipped rather than reminded late.
create or replace function app.auto_remind_tick()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event record;
  v_id uuid;
  v_sent integer := 0;
begin
  for v_event in
    select e.id, e.group_id
    from public.events e
    join public.groups g on g.id = e.group_id and g.auto_remind
    where e.starts_at > now()
      and e.starts_at < now() + interval '10 days'
      and app.auto_remind_at(e.starts_at, e.answer_days) <= now()
      and app.auto_remind_at(e.starts_at, e.answer_days) > now() - interval '2 hours'
      and not exists (select 1 from public.event_reminders r
                      where r.event_id = e.id and (r.sent_by is null or r.created_at > now() - interval '24 hours'))
    order by e.starts_at
    for update of e skip locked
  loop
    if (select count(*) from public.event_reminders
        where group_id = v_event.group_id and created_at > now() - interval '24 hours') >= 10 then
      continue;
    end if;
    -- Everyone on the roster who hasn't answered, leaving out banned accounts.
    if not exists (
      select 1 from public.group_members gm join public.profiles p on p.id = gm.user_id
      where gm.group_id = v_event.group_id and p.banned_at is null
        and not exists (select 1 from public.event_responses er where er.event_id = v_event.id and er.user_id = gm.user_id)
    ) then
      continue;
    end if;

    insert into public.event_reminders (event_id, group_id, sent_by)
    values (v_event.id, v_event.group_id, null)
    returning id into v_id;
    insert into public.event_reminder_recipients (reminder_id, user_id)
    select v_id, gm.user_id
    from public.group_members gm
    join public.profiles p on p.id = gm.user_id
    where gm.group_id = v_event.group_id
      and p.banned_at is null
      and not exists (select 1 from public.event_responses er where er.event_id = v_event.id and er.user_id = gm.user_id);
    perform app.notify('event_remind', jsonb_build_object('id', v_id));
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end;
$$;

revoke execute on function app.auto_remind_tick() from public, anon, authenticated;
revoke execute on function public.set_group_auto_remind(uuid, boolean) from public, anon;
revoke execute on function public.set_event_answer_days(uuid, integer, boolean) from public, anon;
grant execute on function public.set_group_auto_remind(uuid, boolean) to authenticated;
grant execute on function public.set_event_answer_days(uuid, integer, boolean) to authenticated;

select cron.schedule('auto-remind', '23 * * * *', 'select app.auto_remind_tick()');
