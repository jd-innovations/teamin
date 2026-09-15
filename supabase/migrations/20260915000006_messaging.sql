-- Phase 4: conversations, messages, reactions, reports.
-- Schema follows the reference repo's taxonomy (conversations, conversation_members,
-- messages, message_reactions). Real-time delivery is the separate socket relay;
-- these tables are the persistence/history layer.

create type public.conversation_type as enum ('group', 'direct');

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  type public.conversation_type not null,
  -- One conversation per group; null for direct.
  group_id uuid unique references public.groups(id) on delete cascade,
  -- Sorted "uuidA:uuidB" for direct conversations, so a pair maps to one row.
  direct_key text unique,
  created_at timestamptz not null default now(),
  check ((type = 'group' and group_id is not null and direct_key is null)
      or (type = 'direct' and group_id is null and direct_key is not null))
);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index conversation_members_user_idx on public.conversation_members(user_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index messages_conversation_created_idx on public.messages(conversation_id, created_at desc);

create table public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

create type public.report_status as enum ('open', 'actioned', 'dismissed');

create table public.message_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id),
  reason text not null check (char_length(reason) between 1 and 500),
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id),
  unique (message_id, reporter_id)
);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function app.is_conversation_member(p_conversation_id uuid, p_user_id uuid default app.current_user_id())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.conversation_members
    where conversation_id = p_conversation_id and user_id = p_user_id
  );
$$;

grant execute on function app.is_conversation_member(uuid, uuid) to anon, authenticated;

-- Every group gets a conversation; group membership mirrors into it.
create or replace function app.create_group_conversation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.conversations (type, group_id) values ('group', new.id);
  return new;
end;
$$;

create trigger groups_create_conversation
  after insert on public.groups
  for each row execute function app.create_group_conversation();

create or replace function app.sync_group_conversation_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conversation uuid;
begin
  select id into v_conversation from public.conversations where group_id = coalesce(new.group_id, old.group_id);
  if v_conversation is null then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    insert into public.conversation_members (conversation_id, user_id)
    values (v_conversation, new.user_id)
    on conflict do nothing;
  elsif tg_op = 'DELETE' then
    delete from public.conversation_members where conversation_id = v_conversation and user_id = old.user_id;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger group_members_sync_conversation
  after insert or delete on public.group_members
  for each row execute function app.sync_group_conversation_member();

-- Backfill for groups that existed before this migration.
insert into public.conversations (type, group_id)
select 'group', g.id from public.groups g
where not exists (select 1 from public.conversations c where c.group_id = g.id);

insert into public.conversation_members (conversation_id, user_id)
select c.id, m.user_id
from public.group_members m
join public.conversations c on c.group_id = m.group_id
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_reactions enable row level security;
alter table public.message_reports enable row level security;

create policy "members can read their conversations"
  on public.conversations for select
  using (app.is_conversation_member(id));

create policy "members can read conversation membership"
  on public.conversation_members for select
  using (app.is_conversation_member(conversation_id));

create policy "members update their own read marker"
  on public.conversation_members for update
  using (user_id = app.current_user_id())
  with check (user_id = app.current_user_id());

create policy "members can read messages"
  on public.messages for select
  using (app.is_conversation_member(conversation_id));

create policy "members can send messages as themselves"
  on public.messages for insert
  with check (sender_id = app.current_user_id() and app.is_conversation_member(conversation_id));

-- Soft delete only: senders may mark their own messages deleted.
create policy "senders can delete their own messages"
  on public.messages for update
  using (sender_id = app.current_user_id())
  with check (sender_id = app.current_user_id());

create policy "members can read reactions"
  on public.message_reactions for select
  using (exists (select 1 from public.messages m where m.id = message_id and app.is_conversation_member(m.conversation_id)));

create policy "members can react as themselves"
  on public.message_reactions for insert
  with check (user_id = app.current_user_id()
    and exists (select 1 from public.messages m where m.id = message_id and app.is_conversation_member(m.conversation_id)));

create policy "users can remove their own reactions"
  on public.message_reactions for delete
  using (user_id = app.current_user_id());

create policy "reporters can see their own reports"
  on public.message_reports for select
  using (reporter_id = app.current_user_id());

create policy "members can report messages they can read"
  on public.message_reports for insert
  with check (reporter_id = app.current_user_id()
    and exists (select 1 from public.messages m where m.id = message_id and app.is_conversation_member(m.conversation_id)));

-- ---------------------------------------------------------------------------
-- Direct conversations: find-or-create for a pair of users.
-- ---------------------------------------------------------------------------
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
  v_key := least(v_user::text, p_other_user_id::text) || ':' || greatest(v_user::text, p_other_user_id::text);

  select id into v_id from public.conversations where direct_key = v_key;
  if v_id is null then
    insert into public.conversations (type, direct_key) values ('direct', v_key) returning id into v_id;
    insert into public.conversation_members (conversation_id, user_id) values (v_id, v_user), (v_id, p_other_user_id);
  end if;
  return v_id;
end;
$$;

grant execute on function public.get_or_create_direct_conversation(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Views for the client
-- ---------------------------------------------------------------------------
create view public.message_details
with (security_invoker = true)
as
  select m.id, m.conversation_id, m.sender_id, p.display_name as sender_name, p.avatar_url as sender_avatar_url,
         case when m.deleted_at is null then m.body else '' end as body,
         m.created_at, m.deleted_at
  from public.messages m
  join public.profiles p on p.id = m.sender_id;

create view public.conversation_summaries
with (security_invoker = true)
as
  select c.id, c.type, c.group_id, g.name as group_name, c.created_at,
         (select max(m.created_at) from public.messages m where m.conversation_id = c.id) as last_message_at,
         (select case when m.deleted_at is null then m.body else '' end from public.messages m
            where m.conversation_id = c.id order by m.created_at desc limit 1) as last_message_body,
         (select p.display_name from public.messages m join public.profiles p on p.id = m.sender_id
            where m.conversation_id = c.id order by m.created_at desc limit 1) as last_message_sender,
         (select count(*) from public.messages m
            join public.conversation_members me on me.conversation_id = c.id and me.user_id = app.current_user_id()
            where m.conversation_id = c.id and m.created_at > me.last_read_at and m.sender_id <> app.current_user_id()) as unread_count,
         (select string_agg(p.display_name, ', ' order by p.display_name)
            from public.conversation_members cm join public.profiles p on p.id = cm.user_id
            where cm.conversation_id = c.id and cm.user_id <> app.current_user_id()) as other_member_names
  from public.conversations c
  left join public.groups g on g.id = c.group_id;
