-- Notification controls and a readable notification log (docs/notification-controls-design.md).
--
-- 1. notification_switches: admin on/off switches per notice type and channel, plus the 'all' master row. A null
--    channel means that type never uses it. Safety notices (sanction, appeal_resolved, report_resolved) and broadcast
--    tests have no row: they are always sent. Written only through admin_set_notification_switch(); every change is
--    recorded in admin_activity.
-- 2. notification_log gains status (sent / failed / paused), title, body and group_id. Chat messages are logged with
--    a "Chat message from <name>" title and no body. The notify function fills them.
-- 3. admin_notification_log: the log with the person's and team's names, admins only.

-- 1. Switches -----------------------------------------------------------------------------------------------------

create table public.notification_switches (
  key text primary key,
  push boolean,
  email boolean,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

insert into public.notification_switches (key, push, email) values
  ('all', true, true),
  ('message', true, null),
  ('event_created', true, true),
  ('event_updated', true, true),
  ('event_cancelled', true, true),
  ('event_remind', true, true),
  ('announcement', true, true),
  ('group_join', true, true),
  ('join_request', true, true),
  ('join_approved', true, true),
  ('listing_expiring', true, true),
  ('report_filed', null, true),
  ('appeal_filed', null, true),
  ('broadcast', true, true);

alter table public.notification_switches enable row level security;
create policy "admins read notification switches" on public.notification_switches for select using (app.is_admin());
-- No insert, update or delete policy: the RPC below is the only writer.

create trigger notification_switches_staff_log after update on public.notification_switches
  for each row execute function app.log_staff_change('always');

create or replace function public.admin_set_notification_switch(p_key text, p_channel text, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_channel not in ('push', 'email') or p_on is null then
    raise exception 'bad switch' using errcode = '22023';
  end if;
  -- Only existing rows, and only a channel the type actually uses (not null).
  if p_channel = 'push' then
    update public.notification_switches set push = p_on, updated_at = now(), updated_by = app.current_user_id()
     where key = p_key and push is not null;
  else
    update public.notification_switches set email = p_on, updated_at = now(), updated_by = app.current_user_id()
     where key = p_key and email is not null;
  end if;
  if not found then
    raise exception 'bad switch' using errcode = '22023';
  end if;
end;
$$;

revoke execute on function public.admin_set_notification_switch(text, text, boolean) from public, anon;
grant execute on function public.admin_set_notification_switch(text, text, boolean) to authenticated;

-- 2. Log columns --------------------------------------------------------------------------------------------------

alter table public.notification_log
  add column status text,
  add column title text,
  add column body text,
  add column group_id uuid;

update public.notification_log set status = case when ok then 'sent' else 'failed' end where status is null;

alter table public.notification_log
  alter column status set not null,
  alter column status set default 'sent',
  add constraint notification_log_status_check check (status in ('sent', 'failed', 'paused')),
  add constraint notification_log_title_len check (title is null or char_length(title) <= 300),
  add constraint notification_log_body_len check (body is null or char_length(body) <= 600);

-- 3. Readable log -------------------------------------------------------------------------------------------------

create view public.admin_notification_log
with (security_invoker = on) as
select
  l.id,
  l.created_at,
  l.event,
  l.channel,
  l.status,
  l.error,
  l.title,
  l.body,
  l.user_id,
  p.display_name as user_name,
  l.group_id,
  g.name as group_name,
  l.broadcast_id
from public.notification_log l
left join public.profiles p on p.id = l.user_id
left join public.groups g on g.id = l.group_id
where app.is_admin();

grant select on public.admin_notification_log to authenticated;
revoke all on public.admin_notification_log from anon;
