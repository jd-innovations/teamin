-- Messaging overhaul, stage 1 (docs/messaging-design.md): Supabase Realtime replaces the socket relay,
-- read receipts on server time, a send rate limit, push suppression while a chat is on screen, and
-- message integrity (senders may only delete their own messages, never rewrite or backdate them).

-- ---------------------------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------------------------

-- Client-generated id so an optimistic copy can be matched to the stored row.
alter table public.messages add column client_id uuid;
create unique index messages_sender_client_idx on public.messages (sender_id, client_id) where client_id is not null;

-- Set by set_conversation_viewing() while the chat is on screen; notify skips these recipients.
alter table public.conversation_members add column viewing_until timestamptz;

-- ---------------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------------

-- Safe uuid parse for Realtime topics: null on garbage instead of an error.
create or replace function app.try_uuid(t text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return t::uuid;
exception when others then
  return null;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Message integrity and rate limit
-- ---------------------------------------------------------------------------------------------

-- Server time only, never pre-deleted, and at most 30 messages per sender per minute.
create or replace function app.message_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.created_at := now();
  new.deleted_at := null;
  if (select count(*) from public.messages m where m.sender_id = new.sender_id and m.created_at > now() - interval '1 minute') >= 30 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;
  return new;
end;
$$;

create trigger messages_before_insert before insert on public.messages
  for each row execute function app.message_before_insert();

-- Senders (and admins) may only delete: deleted_at from null to now. Everything else is fixed, so a
-- reported message cannot be rewritten or backdated. Service-role maintenance is unaffected.
create or replace function app.message_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if new.id is distinct from old.id
     or new.conversation_id is distinct from old.conversation_id
     or new.sender_id is distinct from old.sender_id
     or new.body is distinct from old.body
     or new.created_at is distinct from old.created_at
     or new.client_id is distinct from old.client_id
     or (old.deleted_at is not null and new.deleted_at is distinct from old.deleted_at) then
    raise exception 'message_immutable' using errcode = '42501';
  end if;
  if old.deleted_at is null and new.deleted_at is not null then
    new.deleted_at := now();
  end if;
  return new;
end;
$$;

create trigger messages_before_update before update on public.messages
  for each row execute function app.message_before_update();

-- ---------------------------------------------------------------------------------------------
-- Realtime fan-out (private Broadcast). Sent after the row is stored, so a broadcast never carries
-- anything the database rejected. Payloads hold only what members can already read.
-- ---------------------------------------------------------------------------------------------

create or replace function app.message_broadcast()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform realtime.send(
      jsonb_build_object(
        'id', new.id, 'conversation_id', new.conversation_id, 'sender_id', new.sender_id,
        'sender_name', p.display_name, 'sender_avatar_url', p.avatar_url,
        'body', new.body, 'created_at', new.created_at, 'client_id', new.client_id),
      'message', 'conversation:' || new.conversation_id::text, true)
    from public.profiles p where p.id = new.sender_id;
    perform realtime.send(jsonb_build_object('conversation_id', new.conversation_id), 'inbox', 'user:' || cm.user_id::text, true)
    from public.conversation_members cm where cm.conversation_id = new.conversation_id;
  elsif old.deleted_at is null and new.deleted_at is not null then
    perform realtime.send(jsonb_build_object('id', new.id, 'conversation_id', new.conversation_id),
      'message_deleted', 'conversation:' || new.conversation_id::text, true);
  end if;
  return null;
end;
$$;

create trigger messages_broadcast after insert or update of deleted_at on public.messages
  for each row execute function app.message_broadcast();

create or replace function app.reaction_broadcast()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message_id uuid := coalesce(new.message_id, old.message_id);
  v_user_id uuid := coalesce(new.user_id, old.user_id);
  v_emoji text := coalesce(new.emoji, old.emoji);
begin
  perform realtime.send(
    jsonb_build_object('message_id', v_message_id, 'user_id', v_user_id, 'emoji', v_emoji, 'added', tg_op = 'INSERT'),
    'reaction', 'conversation:' || m.conversation_id::text, true)
  from public.messages m where m.id = v_message_id;
  return null;
end;
$$;

create trigger message_reactions_broadcast after insert or delete on public.message_reactions
  for each row execute function app.reaction_broadcast();

create or replace function app.read_marker_broadcast()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(jsonb_build_object('user_id', new.user_id, 'last_read_at', new.last_read_at),
    'read', 'conversation:' || new.conversation_id::text, true);
  return null;
end;
$$;

create trigger conversation_members_read_broadcast after update of last_read_at on public.conversation_members
  for each row when (new.last_read_at is distinct from old.last_read_at)
  execute function app.read_marker_broadcast();

revoke execute on function app.message_before_insert(), app.message_broadcast(), app.reaction_broadcast(), app.read_marker_broadcast()
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Realtime authorization: members hear their chats, each user hears only their own inbox topic,
-- and members may broadcast (typing) only into chats they belong to.
-- ---------------------------------------------------------------------------------------------

create policy "members receive their chat topics" on realtime.messages
  for select to authenticated
  using (
    (realtime.topic() like 'conversation:%' and app.is_conversation_member(app.try_uuid(substr(realtime.topic(), 14))))
    or realtime.topic() = 'user:' || (select auth.uid())::text
  );

create policy "members broadcast into their chats" on realtime.messages
  for insert to authenticated
  with check (
    realtime.messages.extension = 'broadcast'
    and realtime.topic() like 'conversation:%'
    and app.is_conversation_member(app.try_uuid(substr(realtime.topic(), 14)))
  );

-- ---------------------------------------------------------------------------------------------
-- RPCs (server time; each touches only the caller's own membership row)
-- ---------------------------------------------------------------------------------------------

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns timestamptz
language sql
set search_path = ''
as $$
  update public.conversation_members set last_read_at = now()
  where conversation_id = p_conversation_id and user_id = app.current_user_id()
  returning last_read_at;
$$;

create or replace function public.set_conversation_viewing(p_conversation_id uuid, p_viewing boolean)
returns void
language sql
set search_path = ''
as $$
  update public.conversation_members
  set viewing_until = case when p_viewing then now() + interval '45 seconds' else null end
  where conversation_id = p_conversation_id and user_id = app.current_user_id();
$$;

revoke execute on function public.mark_conversation_read(uuid), public.set_conversation_viewing(uuid, boolean) from public, anon;
grant execute on function public.mark_conversation_read(uuid), public.set_conversation_viewing(uuid, boolean) to authenticated;

-- Same as 20260917000002_blocks_and_reports.sql (block filter kept) with client_id appended.
create or replace view public.message_details
with (security_invoker = true)
as
  select m.id, m.conversation_id, m.sender_id, p.display_name as sender_name, p.avatar_url as sender_avatar_url,
         case when m.deleted_at is null then m.body else '' end as body,
         m.created_at, m.deleted_at, m.client_id
  from public.messages m
  join public.profiles p on p.id = m.sender_id
  where not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = m.sender_id);
