-- Lessons in the marketplace (docs/lessons-design.md), part 2.
--
-- A lesson is a listing with kind = 'lesson': same table, photos, chats, reports, renewals and moderation as gear.
-- No payments. Lesson fields are checked here, the kind can't change after posting, lessons can't be "sold" (they
-- pause instead, which reuses the pending status) and take no offers. Posting one requires confirming you're 18+.

alter table public.listings
  add column kind public.listing_kind not null default 'gear',
  add column lesson_format text,
  add column lesson_minutes integer,
  add column price_unit text,
  add column lesson_sessions integer,
  add column lesson_levels text[],
  add column lesson_mode text,
  add column availability_text text not null default '',
  add column adult_confirmed boolean not null default false;

alter table public.listings alter column condition drop not null;

alter table public.listings add constraint listings_kind_fields check (
  (kind = 'gear'
    and condition is not null
    and lesson_format is null and lesson_minutes is null and price_unit is null and lesson_sessions is null
    and lesson_levels is null and lesson_mode is null and availability_text = '')
  or
  (kind = 'lesson'
    and condition is null
    and adult_confirmed
    and lesson_format in ('private', 'small_group', 'clinic')
    and lesson_minutes in (30, 45, 60, 90, 120)
    and price_unit in ('session', 'hour', 'package', 'free')
    and (price_unit = 'package') = (lesson_sessions is not null)
    and (lesson_sessions is null or lesson_sessions between 2 and 50)
    and (price_unit = 'free') = (price_cents = 0)
    and lesson_mode in ('in_person', 'online', 'both')
    and lesson_levels is not null
    and cardinality(lesson_levels) between 1 and 3
    and lesson_levels <@ array['beginner', 'intermediate', 'advanced']::text[]
    and char_length(availability_text) <= 200)
);

-- Clients choose the kind once (insert only) and edit the lesson details like the other descriptive columns.
grant insert (kind, lesson_format, lesson_minutes, price_unit, lesson_sessions, lesson_levels, lesson_mode, availability_text, adult_confirmed)
  on public.listings to authenticated;
grant update (lesson_format, lesson_minutes, price_unit, lesson_sessions, lesson_levels, lesson_mode, availability_text)
  on public.listings to authenticated;

-- The availability text is shared text too: same filter as title, description and location.
create trigger listings_zz_moderate_lesson
  before insert or update of availability_text on public.listings
  for each row execute function app.moderate_text('shared', 'availability_text');

-- Kind is fixed after posting (staff included: a gear listing turned lesson would skip the 18+ step).
create or replace function app.listing_before_edit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind is distinct from old.kind then
    raise exception 'listing_kind_fixed' using errcode = '22023';
  end if;
  if old.status in ('sold', 'removed') and not app.is_staff() then
    raise exception 'listing_not_editable' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- Lessons pause (pending) instead of selling.
create or replace function public.set_listing_status(p_listing_id uuid, p_action text, p_buyer_id uuid default null)
returns public.listing_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app.current_user_id();
  v_admin boolean := app.is_staff();
  l public.listings;
begin
  select * into l from public.listings where id = p_listing_id for update;
  if l.id is null or v_uid is null or (l.seller_id <> v_uid and not v_admin) then
    raise exception 'listing_not_found' using errcode = 'P0002';
  end if;
  if not v_admin and exists (select 1 from public.profiles where id = v_uid and banned_at is not null) then
    raise exception 'account_banned' using errcode = '42501';
  end if;

  if p_action = 'pending' then
    if l.status <> 'active' then raise exception 'invalid_transition' using errcode = '22023'; end if;
    update public.listings set status = 'pending', status_changed_at = now() where id = l.id;
    return 'pending';

  elsif p_action = 'available' then
    if l.status <> 'pending' then raise exception 'invalid_transition' using errcode = '22023'; end if;
    update public.listings set status = 'active', status_changed_at = now() where id = l.id;
    return 'active';

  elsif p_action = 'sold' then
    if l.kind = 'lesson' or l.status not in ('active', 'pending') then raise exception 'invalid_transition' using errcode = '22023'; end if;
    if p_buyer_id is not null and not exists (
      select 1 from public.conversations c where c.listing_id = l.id and c.buyer_id = p_buyer_id
    ) then
      raise exception 'invalid_buyer' using errcode = '22023';
    end if;
    update public.listings set status = 'sold', sold_to = p_buyer_id, status_changed_at = now() where id = l.id;
    return 'sold';

  elsif p_action = 'renew' then
    if l.status = 'removed' then raise exception 'invalid_transition' using errcode = '22023'; end if;
    if l.status in ('active', 'pending') and l.expires_at > now() + interval '7 days' then
      raise exception 'too_early_to_renew' using errcode = '22023';
    end if;
    if l.renew_count >= 5 and not v_admin then
      raise exception 'renew_limit' using errcode = 'P0010';
    end if;
    update public.listings
      set status = case when l.status = 'pending' then 'pending'::public.listing_status else 'active'::public.listing_status end,
          expires_at = now() + interval '30 days',
          renew_count = l.renew_count + 1,
          expiry_reminded_at = null,
          sold_to = null,
          status_changed_at = case when l.status in ('expired', 'sold') then now() else l.status_changed_at end
      where id = l.id;
    return case when l.status = 'pending' then 'pending'::public.listing_status else 'active'::public.listing_status end;

  elsif p_action = 'remove' then
    if l.status <> 'removed' then
      update public.listings set status = 'removed', status_changed_at = now() where id = l.id;
    end if;
    return 'removed';

  elsif p_action = 'restore' then
    if not v_admin then raise exception 'not_admin' using errcode = '42501'; end if;
    if l.status <> 'removed' then raise exception 'invalid_transition' using errcode = '22023'; end if;
    update public.listings
      set status = 'active', status_changed_at = now(), expires_at = greatest(l.expires_at, now() + interval '7 days'),
          expiry_reminded_at = null
      where id = l.id;
    return 'active';
  end if;

  raise exception 'invalid_action' using errcode = '22023';
end;
$$;

-- No offers on lessons: a coach's rate isn't haggled like used gear.
create or replace function public.make_offer(p_conversation_id uuid, p_amount_cents integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app.current_user_id();
  c public.conversations;
  l public.listings;
  o public.offers;
begin
  select * into c from public.conversations where id = p_conversation_id;
  if c.id is null or c.listing_id is null or c.buyer_id is distinct from v_uid then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into l from public.listings where id = c.listing_id;
  if l.kind = 'lesson' then
    raise exception 'offers_not_available' using errcode = '22023';
  end if;
  if l.status <> 'active' then
    raise exception 'listing_unavailable' using errcode = '22023';
  end if;
  if app.is_block_between(v_uid, l.seller_id) then
    raise exception 'user_blocked' using errcode = '42501';
  end if;
  if p_amount_cents is null or p_amount_cents not between 1 and 100000000 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  if exists (select 1 from public.offers where conversation_id = c.id and status = 'pending') then
    raise exception 'offer_pending' using errcode = '23505';
  end if;
  if (select count(*) from public.offers where conversation_id = c.id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;

  insert into public.offers (conversation_id, listing_id, buyer_id, seller_id, created_by, amount_cents)
  values (c.id, l.id, v_uid, l.seller_id, v_uid, p_amount_cents)
  returning * into o;
  perform app.offer_line(o, v_uid, 'made', 'Offered ' || app.format_cents(p_amount_cents));
  return o.id;
end;
$$;

-- Status lines in chats, worded for lessons.
create or replace function app.listing_status_lines()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_buyer_name text := (select p.display_name from public.profiles p where p.id = new.sold_to);
  v_lesson boolean := new.kind = 'lesson';
begin
  insert into public.messages (conversation_id, sender_id, body, kind, meta)
  select c.id, new.seller_id,
    case new.status
      when 'pending' then case when v_lesson then 'The coach isn''t taking new students right now' else 'The seller marked this as pending' end
      when 'sold' then case when new.sold_to is not null and c.buyer_id = new.sold_to then 'Sold to ' || coalesce(v_buyer_name, 'you') else 'This item sold' end
      when 'removed' then 'This listing was removed'
      when 'expired' then 'This listing expired'
      else case
        when v_lesson and old.status = 'pending' then 'The coach is taking new students again'
        when old.status = 'pending' then 'This item is available again'
        else 'This listing is available again' end
    end,
    'system',
    jsonb_build_object('listing_id', new.id, 'status', new.status,
                       'to_buyer', new.status = 'sold' and new.sold_to is not null and c.buyer_id = new.sold_to)
  from public.conversations c
  where c.listing_id = new.id
    and c.buyer_id is not null
    and not app.is_block_between(c.buyer_id, new.seller_id);

  if new.status in ('sold', 'removed', 'expired') then
    update public.offers set status = 'expired', responded_at = now() where listing_id = new.id and status = 'pending';
  end if;
  return null;
end;
$$;

-- Chats learn the listing's kind (lesson chats show safety tips and no offers).
create or replace function app.conversation_listing(p_conversation_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', l.id, 'title', l.title, 'status', l.status, 'price_cents', l.price_cents, 'seller_id', l.seller_id,
    'cover_path', (select i.storage_path from public.listing_images i where i.listing_id = l.id order by i.position limit 1),
    'expires_at', l.expires_at,
    'sold_to_buyer', l.status = 'sold' and l.sold_to is not null and l.sold_to = c.buyer_id,
    'kind', l.kind, 'price_unit', l.price_unit, 'lesson_sessions', l.lesson_sessions)
  from public.conversations c
  join public.listings l on l.id = c.listing_id
  where c.id = p_conversation_id and app.is_conversation_member(c.id);
$$;

-- Browse view: same columns, lesson fields appended (create or replace only allows appending).
create or replace view public.listing_cards with (security_invoker = true) as
 select l.id,
    l.seller_id,
    p.display_name as seller_name,
    p.avatar_url as seller_avatar_url,
    l.category_id,
    c.name as category_name,
    l.title,
    l.description,
    l.price_cents,
    l.condition,
    l.status,
    l.location_text,
    l.created_at,
    l.updated_at,
    (select i.storage_path from public.listing_images i where i.listing_id = l.id order by i."position" limit 1) as cover_path,
    (select count(*) from public.listing_images i where i.listing_id = l.id) as image_count,
    l.latitude,
    l.longitude,
    l.expires_at,
    l.renew_count,
    l.status_changed_at,
    case when l.seller_id = app.current_user_id() or app.is_admin() then l.sold_to else null::uuid end as sold_to,
    l.kind,
    l.lesson_format,
    l.lesson_minutes,
    l.price_unit,
    l.lesson_sessions,
    l.lesson_levels,
    l.lesson_mode,
    l.availability_text
   from public.listings l
     join public.profiles p on p.id = l.seller_id
     join public.listing_categories c on c.id = l.category_id
  where not exists (
    select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = l.seller_id
  );

-- Safety queue: child-safety reports are due in 2 hours (others 24) and sort first.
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
         r.created_at,
         r.created_at + case when r.category = 'child_safety' then interval '2 hours' else interval '24 hours' end,
         r.resolved_at,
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
  order by (r.status = 'open') desc, (r.category = 'child_safety' and r.status = 'open') desc, r.created_at asc
  limit 500;
end;
$$;

-- Terms version 2 adds the lessons section. The app update asks for version 2 before the database switches to it
-- (migration 20261002000003), so accept_terms takes the current version or the next one.
create or replace function public.accept_terms(p_version integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_version is null or p_version not between app.current_terms_version() and app.current_terms_version() + 1 then
    raise exception 'stale_terms' using errcode = '22023';
  end if;
  insert into public.user_terms (user_id, version, accepted_at)
  values (auth.uid(), p_version, now())
  on conflict (user_id) do update set version = greatest(public.user_terms.version, excluded.version), accepted_at = excluded.accepted_at;
end;
$$;
