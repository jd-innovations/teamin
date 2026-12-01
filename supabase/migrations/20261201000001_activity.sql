-- Activity (docs/activity-design.md): a per-person list of the notices TeamIn sends (team updates, marketplace
-- reminders, account and safety notices, TeamIn news), so a missed or switched-off push can be found later in the app.
-- Chat messages are not copied here; they live in Messages.
--
-- Rows are written only by the notify edge function (service role). Members read their own rows and mark them read
-- through mark_activity_read(); they can't insert, edit or delete. Rows cascade with the profile (account erasure) and
-- are pruned after 90 days.
--
-- Applied in three steps because the Supabase MCP declines some statements:
--   1. this file up to "Step 2" through apply_migration;
--   2. the revokes through execute_sql;
--   3. the prune function and its cron job by hand in the SQL editor (they contain a delete).

create table public.activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('team', 'marketplace', 'account', 'news')),
  event text not null check (char_length(event) between 1 and 40),
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 500),
  -- In-app path only, never another site.
  url text check (url is null or (url ~ '^/[A-Za-z0-9/_?=&.%-]*$' and url !~ '^//' and char_length(url) <= 300)),
  -- One row per person per notice, even if the function runs twice for the same event.
  dedupe text not null check (char_length(dedupe) between 1 and 200),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (user_id, dedupe)
);

create index activity_user_created on public.activity (user_id, created_at desc);
create index activity_user_unread on public.activity (user_id) where read_at is null;
create index activity_created on public.activity (created_at);

alter table public.activity enable row level security;

create policy activity_read_own on public.activity
  for select to authenticated
  using (user_id = app.current_user_id());

grant select on public.activity to authenticated;
grant all on public.activity to service_role;

-- Marks the caller's unread activity as read, up to p_before (the newest row the screen showed) so a notice that
-- arrives while the list is open stays unread. Returns how many rows changed.
create or replace function public.mark_activity_read(p_before timestamptz default null)
returns integer
language sql
security definer
set search_path = ''
as $$
  with changed as (
    update public.activity
       set read_at = now()
     where user_id = app.current_user_id()
       and read_at is null
       and (p_before is null or created_at <= p_before)
    returning 1
  )
  select count(*)::integer from changed
$$;

grant execute on function public.mark_activity_read(timestamptz) to authenticated;

-- Tells the person's open apps to refresh the bell. Only the row id travels; the app re-reads through RLS.
create or replace function app.activity_broadcast()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(jsonb_build_object('id', new.id), 'activity', 'user:' || new.user_id::text, true);
  return null;
end;
$$;

create trigger activity_broadcast
  after insert on public.activity
  for each row execute function app.activity_broadcast();

-- The app icon number: unread chat messages (counted like the inbox) plus unread activity. Same signature as before,
-- so the notify function keeps calling it for every push.
create or replace function public.unread_counts_service(p_users uuid[])
returns table (user_id uuid, unread integer)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, (coalesce(msg.n, 0) + coalesce(act.n, 0))::integer
  from unnest(p_users) as u(id)
  left join lateral (
    select count(m.id) as n
    from public.conversation_members me
    join public.messages m
      on m.conversation_id = me.conversation_id
     and m.created_at > me.last_read_at
     and m.sender_id <> me.user_id
     and m.deleted_at is null
    where me.user_id = u.id
      and not me.muted
      and me.archived_at is null
      and not exists (select 1 from public.user_blocks b where b.blocker_id = me.user_id and b.blocked_id = m.sender_id)
  ) msg on true
  left join lateral (
    select count(*) as n from public.activity a where a.user_id = u.id and a.read_at is null
  ) act on true
$$;

-- ---------------------------------------------------------------------------
-- Step 2 (execute_sql): new objects get Supabase's default anon/authenticated grants.
-- ---------------------------------------------------------------------------
revoke all on public.activity from anon;
revoke insert, update, delete, truncate, references, trigger on public.activity from authenticated;
revoke execute on function public.mark_activity_read(timestamptz) from public, anon;
revoke execute on function app.activity_broadcast() from public, anon, authenticated;
revoke execute on function public.unread_counts_service(uuid[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Step 3 (SQL editor, by hand): keep activity 90 days.
-- ---------------------------------------------------------------------------
create or replace function app.prune_activity()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.activity where created_at < now() - interval '90 days';
$$;

select cron.schedule('activity-prune', '29 3 * * *', 'select app.prune_activity()');

-- New functions get Supabase's default grants; only the cron job (postgres) runs this.
revoke execute on function app.prune_activity() from public, anon, authenticated;
