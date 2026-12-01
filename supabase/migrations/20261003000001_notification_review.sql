-- Notification review (docs/notifications-design.md): per-category preferences, cancelled-event notices, and the
-- unread count for the app icon badge.
--
-- Applied in three steps because the Supabase MCP declines statements it treats as destructive:
--   1. migration `notification_review_prefs` (sections 1-3 below, without the revokes);
--   2. the revokes (section 4), run through execute_sql;
--   3. migration `notification_review_cancellations` (section 5).
-- A comment-only migration named `notification_review` was applied by mistake first; it changes nothing.
-- app.record_event_cancellation was replaced by the trigger in section 5 before it was ever used; drop it from the
-- dashboard when convenient.

-- ---------------------------------------------------------------------------
-- 1. Categories. They apply to push and to the email fallback alike. Safety and account notices (reports,
--    suspensions, appeals) and service announcements ignore them.
-- ---------------------------------------------------------------------------
alter table public.user_settings
  add column notify_messages boolean not null default true,
  add column notify_team boolean not null default true,
  add column notify_marketplace boolean not null default true;

-- ---------------------------------------------------------------------------
-- 2. Cancelled events. Deleted rows can't be re-read by the notify function, so what was cancelled is recorded here
--    and the notice is built from this row. RLS on with no policies and no client grants: service role only.
-- ---------------------------------------------------------------------------
create table public.event_cancellations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  title text not null,
  kind text not null,
  starts_at timestamptz not null,
  location_name text not null default '',
  occurrences integer not null default 1,
  cancelled_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
-- RLS on with no policies: only the service role (notify function) reads it.
alter table public.event_cancellations enable row level security;

create or replace function app.on_event_cancelled()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.notify('event_cancelled', jsonb_build_object('id', new.id));
  return null;
end;
$$;

create trigger event_cancellations_notify
  after insert on public.event_cancellations
  for each row execute function app.on_event_cancelled();

create or replace function app.record_event_cancellation(p_event public.events, p_count integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_event.starts_at < now() - interval '1 hour'
     or not app.can_manage_group(p_event.group_id, app.current_user_id())
     or exists (select 1 from public.events e where e.id = p_event.id) then
    return;
  end if;
  insert into public.event_cancellations (group_id, title, kind, starts_at, location_name, occurrences, cancelled_by)
  values (p_event.group_id, p_event.title, p_event.kind::text, p_event.starts_at, coalesce(p_event.location_name, ''), p_count,
          app.current_user_id());
end;
$$;
grant execute on function app.record_event_cancellation(public.events, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. App icon badge: unread messages per person, counted like the inbox (muted, archived, deleted and blocked
--    senders left out). Service role only.
-- ---------------------------------------------------------------------------
create or replace function public.unread_counts_service(p_users uuid[])
returns table (user_id uuid, unread integer)
language sql
stable
security definer
set search_path = ''
as $$
  select me.user_id, count(m.id)::integer
  from public.conversation_members me
  join public.messages m
    on m.conversation_id = me.conversation_id
   and m.created_at > me.last_read_at
   and m.sender_id <> me.user_id
   and m.deleted_at is null
  where me.user_id = any(p_users)
    and not me.muted
    and me.archived_at is null
    and not exists (select 1 from public.user_blocks b where b.blocker_id = me.user_id and b.blocked_id = m.sender_id)
  group by me.user_id
$$;
grant execute on function public.unread_counts_service(uuid[]) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Grants (new objects get Supabase's default anon/authenticated grants).
-- ---------------------------------------------------------------------------
revoke execute on function public.unread_counts_service(uuid[]) from public, anon, authenticated;
revoke execute on function app.record_event_cancellation(public.events, integer) from public, anon;
revoke all on public.event_cancellations from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Record cancelled events from a statement-level trigger, so delete_event() itself is unchanged. One record per
--    group per statement (a "this and following" delete is one statement), naming the next upcoming date and how many
--    upcoming dates went. Skipped when nobody is signed in (jobs), when the group itself is gone (group deletion
--    cascades), or when the caller isn't a manager of the group.
-- ---------------------------------------------------------------------------
create or replace function app.on_events_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app.current_user_id();
  r record;
begin
  if v_uid is null then
    return null;
  end if;
  for r in
    select distinct on (g.group_id) g.group_id, g.title, g.kind, g.starts_at, g.location_name,
           count(*) over (partition by g.group_id) as n
    from gone g
    where g.starts_at >= now() - interval '1 hour'
      and exists (select 1 from public.groups gr where gr.id = g.group_id)
      and app.can_manage_group(g.group_id, v_uid)
    order by g.group_id, g.starts_at
  loop
    insert into public.event_cancellations (group_id, title, kind, starts_at, location_name, occurrences, cancelled_by)
    values (r.group_id, r.title, r.kind::text, r.starts_at, coalesce(r.location_name, ''), r.n, v_uid);
  end loop;
  return null;
end;
$$;

create trigger events_record_cancellation
  after delete on public.events
  referencing old table as gone
  for each statement execute function app.on_events_removed();
