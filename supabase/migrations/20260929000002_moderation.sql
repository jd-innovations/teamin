-- Moderation (docs/moderation-design.md): terms acceptance, objectionable-text filter, report
-- categories, reports on group content, moderator alerts and reporter feedback.

-- ---------------------------------------------------------------------------
-- 1. Terms of Use and Community Guidelines
-- ---------------------------------------------------------------------------

-- Bump together with TERMS_VERSION in lib/terms.ts; everyone is asked to accept again.
create or replace function app.current_terms_version()
returns int
language sql
immutable
set search_path = ''
as $$ select 1 $$;

create table public.user_terms (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  version int not null check (version >= 1),
  accepted_at timestamptz not null default now()
);

alter table public.user_terms enable row level security;

create policy "members read their own terms acceptance"
  on public.user_terms for select
  using (user_id = app.current_user_id());

create policy "admins read terms acceptances"
  on public.user_terms for select
  using (app.is_admin());

-- The only way to write user_terms: the current version, the caller, server time.
create or replace function public.accept_terms(p_version int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_version is distinct from app.current_terms_version() then
    raise exception 'stale_terms' using errcode = '22023';
  end if;
  insert into public.user_terms (user_id, version, accepted_at)
  values (auth.uid(), p_version, now())
  on conflict (user_id) do update set version = excluded.version, accepted_at = excluded.accepted_at;
end;
$$;

grant execute on function public.accept_terms(int) to authenticated;

-- Enforcement in app.assert_not_banned() is in 20260929000003_terms_enforcement.sql, applied once
-- the app can show the terms screen.

-- ---------------------------------------------------------------------------
-- 2. Objectionable-text filter
-- ---------------------------------------------------------------------------

-- Not in an exposed schema and no grants: clients can't read the list.
-- hate: blocked everywhere, including chat. profanity: blocked in shared text only.
create table app.moderation_terms (
  term text primary key check (term ~ '^[a-z]+( [a-z]+)*$' and char_length(term) <= 40),
  severity text not null check (severity in ('hate', 'profanity')),
  -- Whole words; each letter may repeat; simple suffixes. Built from letters only, so the
  -- pattern is always valid and can't backtrack badly.
  pattern text generated always as (
    '\m' || replace(regexp_replace(term, '([a-z])', '\1+', 'g'), ' ', '\s+') || '(s|es|ed|er|ers|ing|in|z)?\M'
  ) stored
);

insert into app.moderation_terms (term, severity) values
  -- Slurs and hate terms
  ('nigger', 'hate'), ('nigga', 'hate'), ('chink', 'hate'), ('gook', 'hate'), ('spic', 'hate'),
  ('kike', 'hate'), ('wetback', 'hate'), ('beaner', 'hate'), ('raghead', 'hate'), ('towelhead', 'hate'),
  ('sandnigger', 'hate'), ('faggot', 'hate'), ('fag', 'hate'), ('tranny', 'hate'), ('retard', 'hate'),
  ('heil hitler', 'hate'), ('white power', 'hate'),
  -- Vulgar or sexually explicit words
  ('fuck', 'profanity'), ('fucker', 'profanity'), ('motherfucker', 'profanity'), ('shit', 'profanity'),
  ('bullshit', 'profanity'), ('cunt', 'profanity'), ('bitch', 'profanity'), ('asshole', 'profanity'),
  ('pussy', 'profanity'), ('whore', 'profanity'), ('slut', 'profanity'), ('porn', 'profanity'),
  ('blowjob', 'profanity'), ('handjob', 'profanity'), ('dildo', 'profanity')
on conflict (term) do nothing;

-- 'hate', 'profanity' or null. Lowercases and undoes common digit/symbol swaps first.
create or replace function app.objectionable_severity(p_text text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select t.severity
  from app.moderation_terms t
  where translate(lower(coalesce(p_text, '')), '01345@$!', 'oieasasi') ~ t.pattern
  order by (t.severity = 'hate') desc
  limit 1
$$;

-- Trigger: tg_argv[0] is 'shared' or 'chat', the rest are column names to check.
-- On UPDATE only changed values are checked. Never says which word matched.
create or replace function app.moderate_text()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_scope text := tg_argv[0];
  v_new jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  v_val text;
  v_sev text;
  i int;
begin
  for i in 1 .. tg_nargs - 1 loop
    v_val := v_new ->> tg_argv[i];
    continue when v_val is null or v_val = '';
    continue when v_old is not null and (v_old ->> tg_argv[i]) is not distinct from v_val;
    v_sev := app.objectionable_severity(v_val);
    if v_sev = 'hate' or (v_sev = 'profanity' and v_scope = 'shared') then
      raise exception 'objectionable_content' using errcode = 'P0020';
    end if;
  end loop;
  return new;
end;
$$;

-- "zz_" so these run after the tables' own BEFORE triggers (e.g. messages_validate builds the
-- body of a meet-up spot from its name).
create trigger listings_zz_moderate before insert or update on public.listings
  for each row execute function app.moderate_text('shared', 'title', 'description', 'location_text');
create trigger groups_zz_moderate before insert or update on public.groups
  for each row execute function app.moderate_text('shared', 'name', 'description', 'location_name');
create trigger events_zz_moderate before insert or update on public.events
  for each row execute function app.moderate_text('shared', 'title', 'notes', 'location_name', 'address', 'opponent');
create trigger announcements_zz_moderate before insert or update on public.announcements
  for each row execute function app.moderate_text('shared', 'body');
create trigger group_files_zz_moderate before insert or update on public.group_files
  for each row execute function app.moderate_text('shared', 'name');
create trigger directory_profiles_zz_moderate before insert or update on public.directory_profiles
  for each row execute function app.moderate_text('shared', 'bio', 'area_name');
create trigger profile_details_zz_moderate before insert or update on public.profile_details
  for each row execute function app.moderate_text('shared', 'bio', 'city');
-- Update only: a name from Sign in with Apple must never block account creation.
create trigger profiles_zz_moderate before update of display_name on public.profiles
  for each row execute function app.moderate_text('shared', 'display_name');
create trigger messages_zz_moderate before insert on public.messages
  for each row execute function app.moderate_text('chat', 'body');

-- ---------------------------------------------------------------------------
-- 4. Report categories
-- ---------------------------------------------------------------------------

create type public.report_category as enum (
  'spam', 'scam', 'harassment', 'hate', 'sexual', 'violence', 'prohibited_item', 'impersonation', 'other'
);

alter table public.message_reports add column category public.report_category not null default 'other';
alter table public.content_reports add column category public.report_category not null default 'other';

-- ---------------------------------------------------------------------------
-- 5. Reports on groups, events, announcements and group files
-- ---------------------------------------------------------------------------

alter table public.content_reports
  add column group_id uuid references public.groups(id) on delete cascade,
  add column event_id uuid references public.events(id) on delete cascade,
  add column announcement_id uuid references public.announcements(id) on delete cascade,
  add column file_id uuid references public.group_files(id) on delete cascade;

alter table public.content_reports
  add constraint content_reports_group_target check ((target_type = 'group') = (group_id is not null)),
  add constraint content_reports_event_target check ((target_type = 'event') = (event_id is not null)),
  add constraint content_reports_announcement_target check ((target_type = 'announcement') = (announcement_id is not null)),
  add constraint content_reports_file_target check ((target_type = 'group_file') = (file_id is not null));

create unique index content_reports_one_per_group on public.content_reports(reporter_id, group_id) where target_type = 'group';
create unique index content_reports_one_per_event on public.content_reports(reporter_id, event_id) where target_type = 'event';
create unique index content_reports_one_per_announcement on public.content_reports(reporter_id, announcement_id) where target_type = 'announcement';
create unique index content_reports_one_per_file on public.content_reports(reporter_id, file_id) where target_type = 'group_file';
create index content_reports_group_idx on public.content_reports(group_id);
create index content_reports_event_idx on public.content_reports(event_id);
create index content_reports_announcement_idx on public.content_reports(announcement_id);
create index content_reports_file_idx on public.content_reports(file_id);

-- reported_user_id always comes from the target row. Group content can only be reported by a
-- member of that group; anything else looks like "not found", so ids can't be probed.
create or replace function app.content_report_fill_seller()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group uuid;
  v_owner uuid;
begin
  if new.target_type = 'listing' then
    select seller_id into new.reported_user_id from public.listings where id = new.listing_id;
    if new.reported_user_id is null then
      raise exception 'listing_not_found' using errcode = 'P0002';
    end if;
    return new;
  elsif new.target_type = 'user' then
    return new;
  elsif new.target_type = 'group' then
    select id, created_by into v_group, v_owner from public.groups where id = new.group_id;
  elsif new.target_type = 'event' then
    select group_id, created_by into v_group, v_owner from public.events where id = new.event_id;
  elsif new.target_type = 'announcement' then
    select group_id, author_id into v_group, v_owner from public.announcements where id = new.announcement_id;
  elsif new.target_type = 'group_file' then
    select group_id, uploaded_by into v_group, v_owner from public.group_files where id = new.file_id;
  end if;

  if v_group is null or not app.is_group_member(v_group, app.current_user_id()) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  -- Creator gone: hold a group admin responsible instead.
  if v_owner is null then
    select user_id into v_owner from public.group_members where group_id = v_group and role = 'admin' limit 1;
  end if;
  if v_owner is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  new.reported_user_id := v_owner;
  return new;
end;
$$;

-- Site admins can take down group content from the dashboard (groups already allow it).
create policy "site admins delete events" on public.events for delete using (app.is_admin());
create policy "site admins delete announcements" on public.announcements for delete using (app.is_admin());
create policy "site admins delete group files" on public.group_files for delete using (app.is_admin());
create policy "site admins read group files" on public.group_files for select using (app.is_admin());
create policy "site admins read announcements" on public.announcements for select using (app.is_admin());
create policy "site admins read events" on public.events for select using (app.is_admin());

-- Dashboard queues: same columns as before, new ones appended (create or replace view rule).
create or replace view public.admin_report_queue
with (security_invoker = true)
as
  select r.id as report_id, r.reason, r.status, r.created_at as reported_at, r.resolved_at,
         m.id as message_id, m.body as message_body, m.deleted_at as message_deleted_at, m.conversation_id,
         s.id as sender_id, s.display_name as sender_name, s.banned_at as sender_banned_at,
         p.id as reporter_id, p.display_name as reporter_name,
         r.category
  from public.message_reports r
  join public.messages m on m.id = r.message_id
  join public.profiles s on s.id = m.sender_id
  join public.profiles p on p.id = r.reporter_id;

create or replace view public.admin_content_report_queue
with (security_invoker = true)
as
  select r.id as report_id, r.target_type, r.reason, r.status, r.created_at as reported_at, r.resolved_at,
         r.listing_id, l.title as listing_title, l.status as listing_status,
         u.id as reported_user_id, u.display_name as reported_user_name, u.banned_at as reported_user_banned_at,
         p.id as reporter_id, p.display_name as reporter_name,
         r.category,
         coalesce(r.group_id, e.group_id, a.group_id, f.group_id) as target_group_id,
         g.name as target_group_name,
         r.event_id, e.title as event_title,
         r.announcement_id, left(a.body, 280) as announcement_excerpt,
         r.file_id, f.name as file_name, f.storage_path as file_path
  from public.content_reports r
  join public.profiles u on u.id = r.reported_user_id
  join public.profiles p on p.id = r.reporter_id
  left join public.listings l on l.id = r.listing_id
  left join public.events e on e.id = r.event_id
  left join public.announcements a on a.id = r.announcement_id
  left join public.group_files f on f.id = r.file_id
  left join public.groups g on g.id = coalesce(r.group_id, e.group_id, a.group_id, f.group_id);

-- ---------------------------------------------------------------------------
-- 3 and 6. Moderator alert on a new report; reporter feedback when it's resolved
-- ---------------------------------------------------------------------------

create or replace function app.on_report_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform app.notify('report_filed', jsonb_build_object('kind', tg_argv[0], 'id', new.id));
  return null;
end;
$$;

create or replace function app.on_report_resolved()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status = 'open' and new.status <> 'open' then
    perform app.notify('report_resolved', jsonb_build_object('kind', tg_argv[0], 'id', new.id));
  end if;
  return null;
end;
$$;

create trigger message_reports_alert after insert on public.message_reports
  for each row execute function app.on_report_insert('message');
create trigger content_reports_alert after insert on public.content_reports
  for each row execute function app.on_report_insert('content');
create trigger message_reports_resolved after update of status on public.message_reports
  for each row execute function app.on_report_resolved('message');
create trigger content_reports_resolved after update of status on public.content_reports
  for each row execute function app.on_report_resolved('content');
