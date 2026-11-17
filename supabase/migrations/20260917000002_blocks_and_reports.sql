-- Safety: block users, and report listings and users (App Store guideline 1.2
-- for user-generated content: filter, report, block).
--
-- Blocking is private to the blocker. Whoever blocks stops seeing the other
-- person's messages, listings and direct conversations, and stops getting
-- their pushes. A block in either direction stops a direct conversation from
-- being opened or continued. Group chats stay shared: the blocked person can
-- still post there, but the blocker no longer sees it.

-- ---------------------------------------------------------------------------
-- Blocks
-- ---------------------------------------------------------------------------
create table public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create index user_blocks_blocked_idx on public.user_blocks(blocked_id);

alter table public.user_blocks enable row level security;

create policy "users see their own blocks"
  on public.user_blocks for select
  using (blocker_id = app.current_user_id());

create policy "users block as themselves"
  on public.user_blocks for insert
  with check (blocker_id = app.current_user_id());

create policy "users remove their own blocks"
  on public.user_blocks for delete
  using (blocker_id = app.current_user_id());

-- Either direction. Security definer because RLS hides the other user's blocks.
create or replace function app.is_block_between(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_blocks
    where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a)
  );
$$;

revoke execute on function app.is_block_between(uuid, uuid) from public, anon;
grant execute on function app.is_block_between(uuid, uuid) to authenticated, service_role;

-- Blocked users' display names and avatars for the "Blocked users" screen.
-- Invoker view: user_blocks RLS limits it to the caller's own blocks.
create view public.my_blocks
with (security_invoker = true)
as
  select b.blocked_id, p.display_name, p.avatar_url, b.created_at
  from public.user_blocks b
  join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = app.current_user_id();

-- No sending into a direct conversation when either side has blocked the other.
create or replace function app.assert_not_blocked_direct()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1
    from public.conversations c
    join public.conversation_members cm on cm.conversation_id = c.id and cm.user_id <> new.sender_id
    where c.id = new.conversation_id and c.type = 'direct' and app.is_block_between(new.sender_id, cm.user_id)
  ) then
    raise exception 'user_blocked' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger messages_block_blocked before insert on public.messages
  for each row execute function app.assert_not_blocked_direct();

-- Same rule when opening a direct conversation.
create or replace function public.get_or_create_direct_conversation(p_other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := app.current_user_id();
  v_key text;
  v_id uuid;
begin
  if p_other_user_id = v_user then
    raise exception 'cannot_message_self' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_other_user_id) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;
  if app.is_block_between(v_user, p_other_user_id) then
    raise exception 'user_blocked' using errcode = '42501';
  end if;
  v_key := least(v_user::text, p_other_user_id::text) || ':' || greatest(v_user::text, p_other_user_id::text);

  select id into v_id from public.conversations where direct_key = v_key;
  if v_id is null then
    insert into public.conversations (type, direct_key) values ('direct', v_key) returning id into v_id;
    insert into public.conversation_members (conversation_id, user_id) values (v_id, v_user), (v_id, p_other_user_id);
  end if;
  return v_id;
end;
$$;

-- create or replace keeps existing grants, but restate them per the project rule.
revoke execute on function public.get_or_create_direct_conversation(uuid) from public, anon;
grant execute on function public.get_or_create_direct_conversation(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Hide blocked users' content from the blocker (same columns, added filters)
-- ---------------------------------------------------------------------------
create or replace view public.message_details
with (security_invoker = true)
as
  select m.id, m.conversation_id, m.sender_id, p.display_name as sender_name, p.avatar_url as sender_avatar_url,
         case when m.deleted_at is null then m.body else '' end as body,
         m.created_at, m.deleted_at
  from public.messages m
  join public.profiles p on p.id = m.sender_id
  where not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = m.sender_id);

create or replace view public.conversation_summaries
with (security_invoker = true)
as
  select c.id, c.type, c.group_id, g.name as group_name, c.created_at,
    (select max(m.created_at) from public.messages m
      where m.conversation_id = c.id
        and not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = m.sender_id)) as last_message_at,
    (select case when m.deleted_at is null then m.body else '' end from public.messages m
      where m.conversation_id = c.id
        and not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = m.sender_id)
      order by m.created_at desc limit 1) as last_message_body,
    (select p.display_name from public.messages m join public.profiles p on p.id = m.sender_id
      where m.conversation_id = c.id
        and not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = m.sender_id)
      order by m.created_at desc limit 1) as last_message_sender,
    (select count(*) from public.messages m
      join public.conversation_members me on me.conversation_id = c.id and me.user_id = app.current_user_id()
      where m.conversation_id = c.id and m.created_at > me.last_read_at and m.sender_id <> app.current_user_id()
        and not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = m.sender_id)) as unread_count,
    (select string_agg(p.display_name, ', ' order by p.display_name) from public.conversation_members cm join public.profiles p on p.id = cm.user_id
      where cm.conversation_id = c.id and cm.user_id <> app.current_user_id()) as other_member_names
  from public.conversations c
  left join public.groups g on g.id = c.group_id
  where not (
    c.type = 'direct' and exists (
      select 1 from public.conversation_members cm
      join public.user_blocks b on b.blocker_id = app.current_user_id() and b.blocked_id = cm.user_id
      where cm.conversation_id = c.id
    )
  );

create or replace view public.listing_cards
with (security_invoker = true)
as
  select l.id, l.seller_id, p.display_name as seller_name, p.avatar_url as seller_avatar_url,
         l.category_id, c.name as category_name, l.title, l.description, l.price_cents, l.condition,
         l.status, l.location_text, l.created_at, l.updated_at,
         (select i.storage_path from public.listing_images i where i.listing_id = l.id order by i.position limit 1) as cover_path,
         (select count(*) from public.listing_images i where i.listing_id = l.id) as image_count
  from public.listings l
  join public.profiles p on p.id = l.seller_id
  join public.listing_categories c on c.id = l.category_id
  where not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = l.seller_id);

-- ---------------------------------------------------------------------------
-- Reports on listings and users (message reports stay in message_reports)
-- ---------------------------------------------------------------------------
create type public.report_target as enum ('listing', 'user');

create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type public.report_target not null,
  listing_id uuid references public.listings(id) on delete cascade,
  reported_user_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 500),
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  check ((target_type = 'listing') = (listing_id is not null)),
  check (reported_user_id <> reporter_id)
);

create unique index content_reports_one_per_listing on public.content_reports(reporter_id, listing_id) where target_type = 'listing';
create unique index content_reports_one_per_user on public.content_reports(reporter_id, reported_user_id) where target_type = 'user';
create index content_reports_reported_user_idx on public.content_reports(reported_user_id);
create index content_reports_listing_idx on public.content_reports(listing_id);
create index content_reports_resolved_by_idx on public.content_reports(resolved_by);

-- A listing report always points at the listing's real seller, whatever the client sent.
create or replace function app.content_report_fill_seller()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.target_type = 'listing' then
    select seller_id into new.reported_user_id from public.listings where id = new.listing_id;
    if new.reported_user_id is null then
      raise exception 'listing_not_found' using errcode = 'P0002';
    end if;
  end if;
  return new;
end;
$$;

create trigger content_reports_fill_seller before insert on public.content_reports
  for each row execute function app.content_report_fill_seller();
create trigger content_reports_block_banned before insert on public.content_reports
  for each row execute function app.assert_not_banned();

alter table public.content_reports enable row level security;

create policy "reporters can see their own content reports"
  on public.content_reports for select
  using (reporter_id = app.current_user_id());

create policy "users report as themselves"
  on public.content_reports for insert
  with check (reporter_id = app.current_user_id() and status = 'open' and resolved_at is null and resolved_by is null);

create policy "admins read all content reports"
  on public.content_reports for select
  using (app.is_admin());

create policy "admins resolve content reports"
  on public.content_reports for update
  using (app.is_admin()) with check (app.is_admin());

create view public.admin_content_report_queue
with (security_invoker = true)
as
  select r.id as report_id, r.target_type, r.reason, r.status, r.created_at as reported_at, r.resolved_at,
         r.listing_id, l.title as listing_title, l.status as listing_status,
         u.id as reported_user_id, u.display_name as reported_user_name, u.banned_at as reported_user_banned_at,
         p.id as reporter_id, p.display_name as reporter_name
  from public.content_reports r
  join public.profiles u on u.id = r.reported_user_id
  join public.profiles p on p.id = r.reporter_id
  left join public.listings l on l.id = r.listing_id;
