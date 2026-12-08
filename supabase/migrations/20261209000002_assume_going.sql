-- "Everyone's going unless they say no" (docs/flow-improvements-plan.md, Batch C).
-- A per-event switch for organizers. With it on, members with no answer count as going in the app's counts and lists,
-- and nobody is reminded: remind_unanswered refuses (P0030) and the automatic reminder skips the event. Answers,
-- waitlists and capacity work as before: assumed members don't take capacity spots (only real "Going" answers do).

alter table public.events add column assume_going boolean not null default false;

-- Organizers set it after create_event_series / update_event, like set_event_answer_days.
create or replace function public.set_event_assume_going(p_event uuid, p_on boolean, p_following boolean default false)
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
  update public.events set assume_going = coalesce(p_on, false)
  where id = p_event
     or (p_following and v_event.series_id is not null and series_id = v_event.series_id and starts_at > v_event.starts_at);
end;
$$;

revoke execute on function public.set_event_assume_going(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_event_assume_going(uuid, boolean, boolean) to authenticated;

create or replace function public.remind_unanswered(p_event_id uuid)
returns table (reminder_id uuid, sent_at timestamptz, recipients integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := app.current_user_id();
  v_event public.events;
  v_id uuid;
  v_at timestamptz;
  v_count integer;
begin
  if v_me is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  -- The row lock makes two organizers tapping at once take turns, so only one gets past the daily check.
  select * into v_event from public.events where id = p_event_id for update;
  if not found then
    raise exception 'event_not_found' using errcode = 'P0002';
  end if;
  if not app.can_manage_group(v_event.group_id, v_me) then
    raise exception 'not_a_manager' using errcode = '42501';
  end if;
  if v_event.starts_at <= now() then
    raise exception 'event_started' using errcode = 'P0027';
  end if;
  -- Everyone without an answer already counts as going (Batch C): there is nobody to chase.
  if v_event.assume_going then
    raise exception 'counted_as_going' using errcode = 'P0030';
  end if;
  if exists (
    select 1 from public.event_reminders
    where event_id = p_event_id and created_at > now() - interval '24 hours'
  ) then
    raise exception 'remind_limit' using errcode = '54000';
  end if;
  -- Many events can't be turned into many pushes a day: at most 10 reminders per team per day.
  if (select count(*) from public.event_reminders
      where group_id = v_event.group_id and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'remind_group_limit' using errcode = '54000';
  end if;

  insert into public.event_reminders (event_id, group_id, sent_by)
  values (p_event_id, v_event.group_id, v_me)
  returning id, created_at into v_id, v_at;

  -- Everyone on the roster but the sender who hasn't answered (any answer counts, waitlisted included),
  -- leaving out banned accounts.
  insert into public.event_reminder_recipients (reminder_id, user_id)
  select v_id, gm.user_id
  from public.group_members gm
  join public.profiles p on p.id = gm.user_id
  where gm.group_id = v_event.group_id
    and gm.user_id <> v_me
    and p.banned_at is null
    and not exists (
      select 1 from public.event_responses er
      where er.event_id = p_event_id and er.user_id = gm.user_id
    );
  get diagnostics v_count = row_count;

  if v_count = 0 then
    -- Rolls back the reminder row too, so the daily slot isn't used up.
    raise exception 'nobody_to_remind' using errcode = 'P0028';
  end if;

  perform app.notify('event_remind', jsonb_build_object('id', v_id));
  return query select v_id, v_at, v_count;
end;
$$;

revoke execute on function public.remind_unanswered(uuid) from public, anon;
grant execute on function public.remind_unanswered(uuid) to authenticated;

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
      and not e.assume_going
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
