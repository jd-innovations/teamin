-- Admin dashboard phase 2: safety center (docs/safety-center-design.md). Queue with due times, assignment and
-- history; evidence snapshots; suspensions; appeals; word-filter management.

-- ---------------------------------------------------------------------------
-- Suspensions
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column suspended_until timestamptz,
  add column suspended_at timestamptz,
  add column sanction_message text check (sanction_message is null or char_length(sanction_message) <= 500);

-- Staff write these through the dashboard; profile_guard refuses members.
grant update (suspended_until, suspended_at, sanction_message) on public.profiles to authenticated;

create or replace function app.profile_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.id is distinct from old.id then
    raise exception 'profile_field_not_editable' using errcode = '42501';
  end if;

  if current_user in ('anon', 'authenticated') and not app.is_admin() then
    if tg_op = 'INSERT' then
      new.role := 'member';
      new.banned_at := null;
      new.banned_reason := null;
      new.suspended_until := null;
      new.suspended_at := null;
      new.sanction_message := null;
      new.created_at := now();
    elsif new.id is distinct from app.current_user_id() and app.is_staff() then
      -- Moderators: ban and suspension fields only, members only.
      if old.role in ('admin', 'moderator')
         or new.role is distinct from old.role
         or new.display_name is distinct from old.display_name
         or new.avatar_url is distinct from old.avatar_url
         or new.created_at is distinct from old.created_at then
        raise exception 'profile_field_not_editable' using errcode = '42501';
      end if;
      return new;
    elsif new.role is distinct from old.role
       or new.banned_at is distinct from old.banned_at
       or new.banned_reason is distinct from old.banned_reason
       or new.suspended_until is distinct from old.suspended_until
       or new.suspended_at is distinct from old.suspended_at
       or new.sanction_message is distinct from old.sanction_message
       or new.created_at is distinct from old.created_at then
      raise exception 'profile_field_not_editable' using errcode = '42501';
    end if;

    if new.avatar_url is not null
       and (tg_op = 'INSERT' or new.avatar_url is distinct from old.avatar_url)
       and new.avatar_url !~ ('^https://kgdljbqjioigdrcminlq\.supabase\.co/storage/v1/object/public/avatars/'
                              || new.id::text || '/[A-Za-z0-9._-]+$') then
      raise exception 'invalid_avatar' using errcode = '22023';
    end if;

    if (tg_op = 'INSERT' or new.display_name is distinct from old.display_name)
       and new.display_name ~* '(\m(admin|administrator|moderator|mod team)\M|team\s*joined|\mteam\s*in\M)' then
      raise exception 'reserved_name' using errcode = '22023';
    end if;
  end if;

  new.display_name := btrim(new.display_name);
  return new;
end;
$$;

-- Bans, suspensions and the terms all stop posting at the same place.
create or replace function app.assert_not_banned()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := app.current_user_id();
begin
  if exists (select 1 from public.profiles where id = v_uid and banned_at is not null) then
    raise exception 'account_banned' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where id = v_uid and suspended_until > now()) then
    raise exception 'account_suspended' using errcode = '42501';
  end if;
  if v_uid is not null and not exists (
    select 1 from public.user_terms where user_id = v_uid and version >= app.current_terms_version()
  ) then
    raise exception 'terms_not_accepted' using errcode = 'P0021';
  end if;
  return coalesce(new, old);
end;
$$;

-- ---------------------------------------------------------------------------
-- Assignment
-- ---------------------------------------------------------------------------
alter table public.message_reports
  add column assigned_to uuid references public.profiles(id) on delete set null,
  add column assigned_at timestamptz;
alter table public.content_reports
  add column assigned_to uuid references public.profiles(id) on delete set null,
  add column assigned_at timestamptz;

-- ---------------------------------------------------------------------------
-- Evidence snapshots (staff-only)
-- ---------------------------------------------------------------------------
create table public.report_evidence (
  id bigint generated always as identity primary key,
  message_report_id uuid unique references public.message_reports(id) on delete cascade,
  content_report_id uuid unique references public.content_reports(id) on delete cascade,
  data jsonb not null,
  captured_at timestamptz not null default now(),
  check ((message_report_id is null) <> (content_report_id is null))
);

alter table public.report_evidence enable row level security;
create policy "staff read evidence" on public.report_evidence for select using (app.is_staff());

create or replace function app.capture_message_evidence()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.report_evidence (message_report_id, data)
  select new.id, jsonb_build_object(
    'type', 'message', 'kind', m.kind, 'body', m.body, 'photo_path', m.meta ->> 'path',
    'sender_id', m.sender_id, 'sender_name', p.display_name, 'sent_at', m.created_at, 'conversation_id', m.conversation_id)
  from public.messages m
  join public.profiles p on p.id = m.sender_id
  where m.id = new.message_id;
  return null;
end;
$$;

create or replace function app.capture_content_evidence()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_data jsonb;
begin
  if new.target_type = 'listing' then
    select jsonb_build_object('type', 'listing', 'title', l.title, 'description', l.description, 'price_cents', l.price_cents,
             'condition', l.condition, 'status', l.status,
             'photo_paths', (select jsonb_agg(i.storage_path order by i.position) from public.listing_images i where i.listing_id = l.id))
      into v_data from public.listings l where l.id = new.listing_id;
  elsif new.target_type = 'group' then
    select jsonb_build_object('type', 'group', 'name', g.name, 'sport', g.sport, 'description', g.description, 'cover', g.cover_image_url)
      into v_data from public.groups g where g.id = new.group_id;
  elsif new.target_type = 'event' then
    select jsonb_build_object('type', 'event', 'title', e.title, 'notes', e.notes, 'place', e.location_name, 'starts_at', e.starts_at)
      into v_data from public.events e where e.id = new.event_id;
  elsif new.target_type = 'announcement' then
    select jsonb_build_object('type', 'announcement', 'body', a.body, 'posted_at', a.created_at)
      into v_data from public.announcements a where a.id = new.announcement_id;
  elsif new.target_type = 'group_file' then
    select jsonb_build_object('type', 'group_file', 'name', f.name, 'content_type', f.content_type, 'path', f.storage_path)
      into v_data from public.group_files f where f.id = new.file_id;
  end if;
  -- Always the reported person's public name and photo; never private profile details.
  v_data := coalesce(v_data, jsonb_build_object('type', new.target_type::text)) || coalesce(
    (select jsonb_build_object('person_name', p.display_name, 'person_avatar', p.avatar_url) from public.profiles p where p.id = new.reported_user_id),
    '{}'::jsonb);
  insert into public.report_evidence (content_report_id, data) values (new.id, v_data);
  return null;
end;
$$;

create trigger message_reports_evidence after insert on public.message_reports
  for each row execute function app.capture_message_evidence();
create trigger content_reports_evidence after insert on public.content_reports
  for each row execute function app.capture_content_evidence();

-- ---------------------------------------------------------------------------
-- Queue
-- ---------------------------------------------------------------------------
create or replace function public.admin_safety_queue(p_include_resolved boolean default false)
returns table (
  kind text, report_id uuid, target_type text, category text, reason text, status text,
  reported_at timestamptz, due_at timestamptz, resolved_at timestamptz,
  assigned_to uuid, assignee_name text,
  reporter_id uuid, reporter_name text,
  reported_user_id uuid, reported_user_name text, reported_role text,
  reported_banned_at timestamptz, reported_suspended_until timestamptz,
  received_total bigint, received_actioned bigint, reporter_filed bigint, reporter_dismissed bigint,
  evidence jsonb,
  message_id uuid, listing_id uuid, group_id uuid, event_id uuid, announcement_id uuid, file_id uuid, file_path text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  with reports as (
    select 'message'::text as kind, r.id, 'message'::text as target_type, r.category::text, r.reason, r.status::text,
           r.created_at, r.resolved_at, r.assigned_to, r.reporter_id, m.sender_id as reported_user_id,
           r.message_id, null::uuid as listing_id, null::uuid as group_id, null::uuid as event_id,
           null::uuid as announcement_id, null::uuid as file_id
    from public.message_reports r join public.messages m on m.id = r.message_id
    union all
    select 'content', r.id, r.target_type::text, r.category::text, r.reason, r.status::text,
           r.created_at, r.resolved_at, r.assigned_to, r.reporter_id, r.reported_user_id,
           null, r.listing_id, r.group_id, r.event_id, r.announcement_id, r.file_id
    from public.content_reports r
  )
  select r.kind, r.id, r.target_type, r.category, r.reason, r.status,
         r.created_at, r.created_at + interval '24 hours', r.resolved_at,
         r.assigned_to, asg.display_name,
         r.reporter_id, rep.display_name,
         r.reported_user_id, tgt.display_name, tgt.role::text,
         tgt.banned_at, tgt.suspended_until,
         (select count(*) from reports x where x.reported_user_id = r.reported_user_id),
         (select count(*) from reports x where x.reported_user_id = r.reported_user_id and x.status = 'actioned'),
         (select count(*) from reports x where x.reporter_id = r.reporter_id),
         (select count(*) from reports x where x.reporter_id = r.reporter_id and x.status = 'dismissed'),
         ev.data,
         r.message_id, r.listing_id, r.group_id, r.event_id, r.announcement_id, r.file_id,
         (select f.storage_path from public.group_files f where f.id = r.file_id)
  from reports r
  left join public.profiles asg on asg.id = r.assigned_to
  left join public.profiles rep on rep.id = r.reporter_id
  left join public.profiles tgt on tgt.id = r.reported_user_id
  left join public.report_evidence ev on ev.message_report_id = case when r.kind = 'message' then r.id end
                                      or ev.content_report_id = case when r.kind = 'content' then r.id end
  where p_include_resolved or r.status = 'open'
  order by (r.status = 'open') desc, r.created_at asc
  limit 500;
end;
$$;

grant execute on function public.admin_safety_queue(boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Appeals
-- ---------------------------------------------------------------------------
create table public.moderation_appeals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  sanction_kind text not null check (sanction_kind in ('ban', 'suspension')),
  sanction_started_at timestamptz not null,
  message text not null check (char_length(message) between 10 and 1000),
  status text not null default 'open' check (status in ('open', 'upheld', 'overturned')),
  response text check (response is null or char_length(response) <= 1000),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  unique (user_id, sanction_started_at)
);

create index moderation_appeals_open_idx on public.moderation_appeals (created_at) where status = 'open';

alter table public.moderation_appeals enable row level security;
create policy "people read their own appeals" on public.moderation_appeals for select using (user_id = app.current_user_id());
create policy "staff read appeals" on public.moderation_appeals for select using (app.is_staff());

-- The caller's own ban or suspension, its message and their appeal for it.
create or replace function public.my_sanction()
returns table (kind text, suspended_until timestamptz, message text, appeal_status text, appeal_response text, can_appeal boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p record;
  v_kind text;
  v_start timestamptz;
  a record;
begin
  select pr.banned_at, pr.suspended_until, pr.suspended_at, pr.sanction_message into p
  from public.profiles pr where pr.id = auth.uid();
  if not found then
    return;
  end if;
  if p.banned_at is not null then
    v_kind := 'ban'; v_start := p.banned_at;
  elsif p.suspended_until > now() then
    v_kind := 'suspension'; v_start := coalesce(p.suspended_at, now());
  else
    return;
  end if;
  select ap.status, ap.response into a from public.moderation_appeals ap
  where ap.user_id = auth.uid() and ap.sanction_started_at = v_start;
  return query select v_kind, case when v_kind = 'suspension' then p.suspended_until end, p.sanction_message,
                      a.status, a.response, a.status is null;
end;
$$;

grant execute on function public.my_sanction() to authenticated;

create or replace function public.submit_appeal(p_message text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  p record;
  v_kind text;
  v_start timestamptz;
  v_id uuid;
  v_message text := btrim(coalesce(p_message, ''));
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if char_length(v_message) not between 10 and 1000 then
    raise exception 'invalid_appeal' using errcode = '22023';
  end if;
  select pr.banned_at, pr.suspended_until, pr.suspended_at into p from public.profiles pr where pr.id = v_uid;
  if p.banned_at is not null then
    v_kind := 'ban'; v_start := p.banned_at;
  elsif p.suspended_until > now() and p.suspended_at is not null then
    v_kind := 'suspension'; v_start := p.suspended_at;
  else
    raise exception 'no_sanction' using errcode = 'P0022';
  end if;
  insert into public.moderation_appeals (user_id, sanction_kind, sanction_started_at, message)
  values (v_uid, v_kind, v_start, v_message)
  on conflict (user_id, sanction_started_at) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'already_appealed' using errcode = 'P0023';
  end if;
  return v_id;
end;
$$;

grant execute on function public.submit_appeal(text) to authenticated;

create or replace function public.resolve_appeal(p_appeal uuid, p_decision text, p_response text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a record;
  v_response text := nullif(btrim(coalesce(p_response, '')), '');
begin
  if not app.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_decision not in ('upheld', 'overturned') or char_length(coalesce(v_response, '')) > 1000 then
    raise exception 'invalid_decision' using errcode = '22023';
  end if;
  select * into a from public.moderation_appeals where id = p_appeal for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if a.status <> 'open' then
    raise exception 'already_resolved' using errcode = 'P0024';
  end if;
  if p_decision = 'overturned' then
    update public.profiles
    set banned_at = null, banned_reason = null, suspended_until = null, suspended_at = null, sanction_message = null
    where id = a.user_id;
  end if;
  update public.moderation_appeals
  set status = p_decision, response = v_response, resolved_at = now(), resolved_by = app.current_user_id()
  where id = p_appeal;
end;
$$;

grant execute on function public.resolve_appeal(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Word filter management
-- ---------------------------------------------------------------------------
alter table app.moderation_terms add column active boolean not null default true;

create or replace function app.objectionable_severity(p_text text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select t.severity
  from app.moderation_terms t
  where t.active
    and translate(lower(coalesce(p_text, '')), '01345@$!', 'oieasasi') ~ t.pattern
  order by (t.severity = 'hate') desc
  limit 1
$$;

create or replace function public.admin_list_terms()
returns table (term text, severity text, active boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query select t.term, t.severity, t.active from app.moderation_terms t order by t.active desc, t.severity, t.term;
end;
$$;

create or replace function public.admin_upsert_term(p_term text, p_severity text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_term text := lower(regexp_replace(btrim(coalesce(p_term, '')), '\s+', ' ', 'g'));
begin
  if not app.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_term !~ '^[a-z]+( [a-z]+)*$' or char_length(v_term) > 40 or p_severity not in ('hate', 'profanity') then
    raise exception 'invalid_term' using errcode = '22023';
  end if;
  insert into app.moderation_terms (term, severity, active) values (v_term, p_severity, true)
  on conflict (term) do update set severity = excluded.severity, active = true;
end;
$$;

create or replace function public.admin_set_term_active(p_term text, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update app.moderation_terms set active = coalesce(p_active, true) where term = lower(btrim(coalesce(p_term, '')));
end;
$$;

-- Severity only; never which word matched.
create or replace function public.admin_test_text(p_text text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return app.objectionable_severity(left(coalesce(p_text, ''), 2000));
end;
$$;

grant execute on function public.admin_list_terms() to authenticated;
grant execute on function public.admin_upsert_term(text, text) to authenticated;
grant execute on function public.admin_set_term_active(text, boolean) to authenticated;
grant execute on function public.admin_test_text(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Activity log for the new tables (the log function now also names terms)
-- ---------------------------------------------------------------------------
create or replace function app.log_staff_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := app.current_user_id();
  v_role text;
  v_name text;
  v_row jsonb := to_jsonb(coalesce(new, old));
begin
  if v_actor is null or pg_trigger_depth() > 1 then
    return coalesce(new, old);
  end if;
  select role::text, display_name into v_role, v_name from public.profiles where id = v_actor;
  if v_role is null or v_role not in ('admin', 'moderator') then
    return coalesce(new, old);
  end if;
  if tg_argv[0] = 'owner' and (v_row ->> tg_argv[1]) = v_actor::text then
    return coalesce(new, old);
  end if;
  if tg_argv[0] = 'group' and app.can_manage_group((v_row ->> tg_argv[1])::uuid, v_actor) then
    return coalesce(new, old);
  end if;
  insert into public.admin_activity (actor_id, actor_name, actor_role, action, table_name, record_id, before, after)
  values (
    v_actor, v_name, v_role, lower(tg_op), tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'key', v_row ->> 'term', v_row ->> 'user_id'),
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

create trigger moderation_appeals_staff_log after update on public.moderation_appeals
  for each row execute function app.log_staff_change('always');
create trigger moderation_terms_staff_log after insert or update on app.moderation_terms
  for each row execute function app.log_staff_change('always');

-- ---------------------------------------------------------------------------
-- Notifications: sanction notice, appeal filed (moderators), appeal decided (person)
-- ---------------------------------------------------------------------------
create or replace function app.on_sanction_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (old.banned_at is null and new.banned_at is not null)
     or (new.suspended_until is not null and new.suspended_until > now()
         and new.suspended_until is distinct from old.suspended_until) then
    perform app.notify('sanction', jsonb_build_object('id', new.id));
  end if;
  return null;
end;
$$;

create trigger profiles_sanction_notify after update on public.profiles
  for each row execute function app.on_sanction_change();

create or replace function app.on_appeal_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform app.notify('appeal_filed', jsonb_build_object('id', new.id));
  elsif old.status = 'open' and new.status <> 'open' then
    perform app.notify('appeal_resolved', jsonb_build_object('id', new.id));
  end if;
  return null;
end;
$$;

create trigger moderation_appeals_notify after insert or update on public.moderation_appeals
  for each row execute function app.on_appeal_change();
