-- Remind people who haven't answered an upcoming event (docs/remind-design.md).
-- Organizers (admins and co-managers) call remind_unanswered(event); the server works out who hasn't answered,
-- records the reminder, and app.notify('event_remind') sends each of them one push, or an email if push can't reach
-- them, plus an Activity row. Once per event per 24 hours. Clients can't write these tables.

create table public.event_reminders (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  sent_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index event_reminders_event_idx on public.event_reminders(event_id, created_at desc);
create index event_reminders_group_idx on public.event_reminders(group_id);
create index event_reminders_sender_idx on public.event_reminders(sent_by);

create table public.event_reminder_recipients (
  reminder_id uuid not null references public.event_reminders(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (reminder_id, user_id)
);
create index event_reminder_recipients_user_idx on public.event_reminder_recipients(user_id);

alter table public.event_reminders enable row level security;
alter table public.event_reminder_recipients enable row level security;

-- Only organizers see who was reminded (members don't see who hasn't answered either).
create policy "managers read event reminders"
  on public.event_reminders for select to authenticated
  using (app.can_manage_group(group_id));

create policy "managers read reminder recipients"
  on public.event_reminder_recipients for select to authenticated
  using (exists (
    select 1 from public.event_reminders r
    where r.id = reminder_id and app.can_manage_group(r.group_id)
  ));

revoke all on public.event_reminders from anon, authenticated;
revoke all on public.event_reminder_recipients from anon, authenticated;
grant select on public.event_reminders to authenticated;
grant select on public.event_reminder_recipients to authenticated;

-- Banned or suspended accounts, and accounts that haven't accepted the current terms, can't send reminders.
create trigger event_reminders_not_banned before insert on public.event_reminders
  for each row execute function app.assert_not_banned();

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
