-- Admin dashboard phase 4: messages (docs/messages-design.md). Broadcasts, promotional opt-in, mailing address,
-- in-app banners, notification log.

-- ---------------------------------------------------------------------------
-- Consent and mailing address
-- ---------------------------------------------------------------------------
alter table public.user_settings
  add column marketing_opt_in boolean not null default false,
  add column marketing_opt_in_at timestamptz;

insert into public.app_settings (key, value) values ('mailing_address', '""') on conflict (key) do nothing;

-- The mailing address is admin-only; other settings stay readable by staff.
alter policy "staff read settings" on public.app_settings
  using (app.is_staff() and (key <> 'mailing_address' or app.is_admin()));

create or replace function app.mailing_address()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(btrim(coalesce((select value #>> '{}' from public.app_settings where key = 'mailing_address'), '')), '')
$$;

-- ---------------------------------------------------------------------------
-- Broadcasts
-- ---------------------------------------------------------------------------
create table public.broadcasts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('announcement', 'promotion')),
  channels text not null check (channels in ('push', 'email', 'push_email')),
  audience jsonb not null default '{"type": "all"}',
  title text not null check (char_length(title) between 1 and 65),
  body text not null check (char_length(body) between 1 and 1000),
  link text check (link is null or (char_length(link) <= 200 and link ~ '^/[A-Za-z0-9/_?=&.%-]*$')),
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'queued', 'sending', 'sent', 'cancelled', 'failed')),
  scheduled_at timestamptz,
  queued_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  recipients int not null default 0,
  push_sent int not null default 0,
  push_failed int not null default 0,
  email_sent int not null default 0,
  email_failed int not null default 0,
  last_error text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index broadcasts_created_idx on public.broadcasts (created_at desc);
create index broadcasts_due_idx on public.broadcasts (scheduled_at) where status = 'scheduled';

-- Audience shape: {"type": "all" | "ios" | "web" | "group" | "active_days" | "inactive_days" | "new_days",
-- "group_id": uuid (group), "days": 1..365 (the *_days types)}.
create or replace function app.valid_audience(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p ->> 'type'
    when 'all' then true
    when 'ios' then true
    when 'web' then true
    when 'group' then coalesce(p ->> 'group_id', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    when 'active_days' then coalesce(p ->> 'days', '') ~ '^[0-9]{1,3}$' and (p ->> 'days')::int between 1 and 365
    when 'inactive_days' then coalesce(p ->> 'days', '') ~ '^[0-9]{1,3}$' and (p ->> 'days')::int between 1 and 365
    when 'new_days' then coalesce(p ->> 'days', '') ~ '^[0-9]{1,3}$' and (p ->> 'days')::int between 1 and 365
    else false
  end
$$;

alter table public.broadcasts add constraint broadcasts_audience_valid check (app.valid_audience(audience));

-- Clients (admins) edit drafts and schedule or cancel; queueing goes through admin_send_broadcast, and only the
-- notify function (service role) moves a broadcast to sending, sent or failed.
create or replace function app.broadcast_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.status not in ('draft', 'scheduled') then
      raise exception 'invalid_status' using errcode = '22023';
    end if;
    new.created_by := app.current_user_id();
    new.recipients := 0; new.push_sent := 0; new.push_failed := 0; new.email_sent := 0; new.email_failed := 0;
    new.queued_at := null; new.started_at := null; new.finished_at := null; new.last_error := null;
  else
    if old.status not in ('draft', 'scheduled') and (new.title, new.body, new.link, new.kind, new.channels, new.audience)
       is distinct from (old.title, old.body, old.link, old.kind, old.channels, old.audience) then
      raise exception 'broadcast_locked' using errcode = '22023';
    end if;
    if new.status is distinct from old.status and new.status not in ('draft', 'scheduled', 'cancelled') then
      raise exception 'invalid_status' using errcode = '22023';
    end if;
    if new.status = 'cancelled' and old.status in ('sent', 'failed') then
      raise exception 'invalid_status' using errcode = '22023';
    end if;
    if (new.recipients, new.push_sent, new.push_failed, new.email_sent, new.email_failed, new.queued_at, new.started_at, new.finished_at, new.created_by)
       is distinct from (old.recipients, old.push_sent, old.push_failed, old.email_sent, old.email_failed, old.queued_at, old.started_at, old.finished_at, old.created_by) then
      raise exception 'broadcast_field_not_editable' using errcode = '42501';
    end if;
  end if;
  if new.status = 'scheduled' and (new.scheduled_at is null or new.scheduled_at < now() - interval '1 minute') then
    raise exception 'invalid_schedule' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger broadcasts_guard before insert or update on public.broadcasts
  for each row execute function app.broadcast_guard();

alter table public.broadcasts enable row level security;
create policy "admins read broadcasts" on public.broadcasts for select using (app.is_admin());
create policy "admins create broadcasts" on public.broadcasts for insert with check (app.is_admin());
create policy "admins edit broadcasts" on public.broadcasts for update using (app.is_admin()) with check (app.is_admin());

-- Who a broadcast reaches, with their preferences. Banned people and test accounts (no sign-in) never.
create or replace function app.broadcast_audience(p_kind text, p_audience jsonb)
returns table (user_id uuid, email text, has_device boolean, wants_push boolean, wants_email boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id,
         case when u.email is null or u.email ilike '%@example.com' then null else u.email::text end,
         exists (select 1 from public.push_tokens t where t.user_id = p.id and t.platform = 'ios'),
         coalesce(s.push_enabled, true),
         coalesce(s.email_enabled, true)
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.user_settings s on s.user_id = p.id
  where p.banned_at is null
    and (p_kind <> 'promotion' or coalesce(s.marketing_opt_in, false))
    and case p_audience ->> 'type'
      when 'all' then true
      when 'ios' then exists (select 1 from public.push_tokens t where t.user_id = p.id and t.platform = 'ios')
      when 'web' then not exists (select 1 from public.push_tokens t where t.user_id = p.id and t.platform = 'ios')
      when 'group' then exists (select 1 from public.group_members gm where gm.user_id = p.id and gm.group_id = (p_audience ->> 'group_id')::uuid)
      when 'active_days' then u.last_sign_in_at > now() - make_interval(days => (p_audience ->> 'days')::int)
      when 'inactive_days' then u.last_sign_in_at is null or u.last_sign_in_at < now() - make_interval(days => (p_audience ->> 'days')::int)
      when 'new_days' then u.created_at > now() - make_interval(days => (p_audience ->> 'days')::int)
      else false
    end
$$;

-- Preview for the composer: how many people, and how many each channel can reach.
create or replace function public.admin_broadcast_count(p_kind text, p_audience jsonb)
returns table (people bigint, push_reachable bigint, email_reachable bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_kind not in ('announcement', 'promotion') or not app.valid_audience(p_audience) then
    raise exception 'invalid_audience' using errcode = '22023';
  end if;
  return query
    select count(*), count(*) filter (where a.has_device and a.wants_push), count(*) filter (where a.email is not null and a.wants_email)
    from app.broadcast_audience(p_kind, p_audience) a;
end;
$$;

create or replace function public.admin_send_broadcast(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b record;
begin
  if not app.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into b from public.broadcasts where id = p_id for update;
  if not found or b.status not in ('draft', 'scheduled') then
    raise exception 'not_sendable' using errcode = 'P0025';
  end if;
  if b.kind = 'promotion' and b.channels <> 'push' and app.mailing_address() is null then
    raise exception 'mailing_address_required' using errcode = 'P0026';
  end if;
  update public.broadcasts set status = 'queued', queued_at = now(), scheduled_at = null where id = p_id;
  perform app.notify('broadcast', jsonb_build_object('id', p_id));
end;
$$;

create or replace function public.admin_test_broadcast(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.broadcasts where id = p_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform app.notify('broadcast_test', jsonb_build_object('id', p_id, 'user_id', auth.uid()));
end;
$$;

-- Service role only (the notify function). The role check stands even if a grant slips.
create or replace function public.broadcast_claim(p_id uuid)
returns setof public.broadcasts
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query update public.broadcasts set status = 'sending', started_at = now() where id = p_id and status = 'queued' returning *;
end;
$$;

create or replace function public.broadcast_recipients_service(p_id uuid)
returns table (user_id uuid, email text, has_device boolean, wants_push boolean, wants_email boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  b record;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select kind, audience into b from public.broadcasts where id = p_id;
  return query select * from app.broadcast_audience(b.kind, b.audience);
end;
$$;

create or replace function public.broadcast_finish(p_id uuid, p_recipients int, p_push_sent int, p_push_failed int,
                                                   p_email_sent int, p_email_failed int, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.broadcasts
  set recipients = p_recipients, push_sent = p_push_sent, push_failed = p_push_failed,
      email_sent = p_email_sent, email_failed = p_email_failed, last_error = left(p_error, 500),
      status = case when status = 'cancelled' then 'cancelled' when p_error is not null and p_push_sent + p_email_sent = 0 then 'failed' else 'sent' end,
      finished_at = now()
  where id = p_id;
end;
$$;

grant execute on function public.admin_broadcast_count(text, jsonb) to authenticated;
grant execute on function public.admin_send_broadcast(uuid) to authenticated;
grant execute on function public.admin_test_broadcast(uuid) to authenticated;
grant execute on function public.broadcast_claim(uuid) to service_role;
grant execute on function public.broadcast_recipients_service(uuid) to service_role;
grant execute on function public.broadcast_finish(uuid, int, int, int, int, int, text) to service_role;

-- ---------------------------------------------------------------------------
-- In-app banners
-- ---------------------------------------------------------------------------
create table public.app_banners (
  id uuid primary key default gen_random_uuid(),
  message text not null check (char_length(message) between 1 and 160),
  link text check (link is null or (char_length(link) <= 200 and link ~ '^/[A-Za-z0-9/_?=&.%-]*$')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);

alter table public.app_banners enable row level security;
create policy "members read current banners" on public.app_banners for select
  using (active and starts_at <= now() and (ends_at is null or ends_at > now()) and auth.uid() is not null);
create policy "admins read banners" on public.app_banners for select using (app.is_admin());
create policy "admins create banners" on public.app_banners for insert with check (app.is_admin());
create policy "admins edit banners" on public.app_banners for update using (app.is_admin()) with check (app.is_admin());

-- ---------------------------------------------------------------------------
-- Notification log (written by the notify function; admins read; kept 90 days)
-- ---------------------------------------------------------------------------
create table public.notification_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  event text not null,
  channel text not null check (channel in ('push', 'email')),
  user_id uuid,
  ok boolean not null,
  error text,
  broadcast_id uuid
);

create index notification_log_created_idx on public.notification_log (created_at desc);
create index notification_log_broadcast_idx on public.notification_log (broadcast_id) where broadcast_id is not null;

alter table public.notification_log enable row level security;
create policy "admins read the notification log" on public.notification_log for select using (app.is_admin());

-- ---------------------------------------------------------------------------
-- Scheduler: queue due broadcasts every minute; prune the log
-- ---------------------------------------------------------------------------
create or replace function app.broadcast_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b record;
begin
  for b in
    select id, kind, channels from public.broadcasts where status = 'scheduled' and scheduled_at <= now() for update skip locked
  loop
    if b.kind = 'promotion' and b.channels <> 'push' and app.mailing_address() is null then
      update public.broadcasts set status = 'failed', last_error = 'Mailing address required for promotional email.', finished_at = now() where id = b.id;
    else
      update public.broadcasts set status = 'queued', queued_at = now() where id = b.id;
      perform app.notify('broadcast', jsonb_build_object('id', b.id));
    end if;
  end loop;
end;
$$;

-- Every minute. The 90-day log cleanup is a separate nightly job (20260930000007, applied by hand).
select cron.schedule('broadcast-scheduler', '* * * * *', 'select app.broadcast_tick()');

-- Activity log for admin changes to broadcasts and banners.
create trigger broadcasts_staff_log after insert or update on public.broadcasts
  for each row execute function app.log_staff_change('always');
create trigger app_banners_staff_log after insert or update on public.app_banners
  for each row execute function app.log_staff_change('always');

-- '//host' is another website, not an in-app path.
alter table public.broadcasts add constraint broadcasts_link_not_external check (link is null or link !~ '^//');
alter table public.app_banners add constraint app_banners_link_not_external check (link is null or link !~ '^//');
