-- Messaging overhaul, stage 2 (docs/messaging-design.md): mute / archive, photo and meet-up spot
-- messages, and the private chat-images bucket.

-- ---------------------------------------------------------------------------------------------
-- Per-member state
-- ---------------------------------------------------------------------------------------------

alter table public.conversation_members
  add column muted boolean not null default false,
  add column archived_at timestamptz;

-- Mute / archive: only the caller's own membership row. Null leaves a setting unchanged.
create or replace function public.set_conversation_state(p_conversation_id uuid, p_muted boolean default null, p_archived boolean default null)
returns void
language sql
set search_path = ''
as $$
  update public.conversation_members
  set muted = coalesce(p_muted, muted),
      archived_at = case when p_archived is null then archived_at when p_archived then now() else null end
  where conversation_id = p_conversation_id and user_id = app.current_user_id();
$$;

revoke execute on function public.set_conversation_state(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_conversation_state(uuid, boolean, boolean) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Message kinds
-- ---------------------------------------------------------------------------------------------

alter table public.messages
  add column kind text not null default 'text' check (kind in ('text', 'image', 'spot', 'system', 'offer_event')),
  add column meta jsonb not null default '{}'::jsonb;

-- People send text, photos and meet-up spots; system and offer lines come only from server
-- functions. Meta is rebuilt from validated fields only, and the body is set by the server for
-- photos and spots so previews and pushes read naturally.
create or replace function app.message_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_path text;
  v_name text;
  v_lat double precision;
  v_lng double precision;
begin
  if current_user in ('authenticated', 'anon') and new.kind not in ('text', 'image', 'spot') then
    raise exception 'invalid_kind' using errcode = '42501';
  end if;

  if new.kind = 'text' then
    new.meta := '{}'::jsonb;
  elsif new.kind = 'image' then
    v_path := new.meta ->> 'path';
    if v_path is null
       or v_path !~ ('^' || new.conversation_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$') then
      raise exception 'invalid_image' using errcode = '22023';
    end if;
    new.meta := jsonb_strip_nulls(jsonb_build_object(
      'path', v_path,
      'width', case when jsonb_typeof(new.meta -> 'width') = 'number' then least(greatest((new.meta ->> 'width')::numeric, 1), 20000)::int end,
      'height', case when jsonb_typeof(new.meta -> 'height') = 'number' then least(greatest((new.meta ->> 'height')::numeric, 1), 20000)::int end));
    new.body := 'Photo';
  elsif new.kind = 'spot' then
    v_name := btrim(coalesce(new.meta ->> 'name', ''));
    if coalesce(jsonb_typeof(new.meta -> 'latitude'), '') <> 'number'
       or coalesce(jsonb_typeof(new.meta -> 'longitude'), '') <> 'number'
       or char_length(v_name) not between 1 and 200 then
      raise exception 'invalid_spot' using errcode = '22023';
    end if;
    v_lat := (new.meta ->> 'latitude')::double precision;
    v_lng := (new.meta ->> 'longitude')::double precision;
    if v_lat not between -90 and 90 or v_lng not between -180 and 180 then
      raise exception 'invalid_spot' using errcode = '22023';
    end if;
    new.meta := jsonb_build_object('name', v_name, 'latitude', v_lat, 'longitude', v_lng);
    new.body := 'Meet-up spot: ' || v_name;
  end if;
  return new;
end;
$$;

create trigger messages_validate before insert on public.messages
  for each row execute function app.message_validate();

-- Integrity guard from stage 1, now also covering kind and meta.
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
     or new.kind is distinct from old.kind
     or new.meta is distinct from old.meta
     or (old.deleted_at is not null and new.deleted_at is distinct from old.deleted_at) then
    raise exception 'message_immutable' using errcode = '42501';
  end if;
  if old.deleted_at is null and new.deleted_at is not null then
    new.deleted_at := now();
  end if;
  return new;
end;
$$;

-- Broadcast from stage 1, now carrying kind and meta; a new message also brings the chat back
-- out of the archive for everyone but the sender.
create or replace function app.message_broadcast()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.conversation_members set archived_at = null
    where conversation_id = new.conversation_id and user_id <> new.sender_id and archived_at is not null;
    perform realtime.send(
      jsonb_build_object(
        'id', new.id, 'conversation_id', new.conversation_id, 'sender_id', new.sender_id,
        'sender_name', p.display_name, 'sender_avatar_url', p.avatar_url,
        'body', new.body, 'created_at', new.created_at, 'client_id', new.client_id,
        'kind', new.kind, 'meta', new.meta),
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

revoke execute on function app.message_broadcast() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Views (append-only changes; block filters kept)
-- ---------------------------------------------------------------------------------------------

create or replace view public.message_details
with (security_invoker = true)
as
  select m.id, m.conversation_id, m.sender_id, p.display_name as sender_name, p.avatar_url as sender_avatar_url,
         case when m.deleted_at is null then m.body else '' end as body,
         m.created_at, m.deleted_at, m.client_id,
         m.kind,
         case when m.deleted_at is null then m.meta else '{}'::jsonb end as meta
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
    (select string_agg(p.display_name, ', ' order by p.display_name) from public.conversation_members cm
      join public.profiles p on p.id = cm.user_id
      where cm.conversation_id = c.id and cm.user_id <> app.current_user_id()) as other_member_names,
    case when c.type = 'direct' then
      (select cm.user_id from public.conversation_members cm where cm.conversation_id = c.id and cm.user_id <> app.current_user_id() limit 1)
    end as direct_other_user_id,
    (select m.sender_id from public.messages m
      where m.conversation_id = c.id
        and not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = m.sender_id)
      order by m.created_at desc limit 1) as last_message_sender_id,
    (select m.kind from public.messages m
      where m.conversation_id = c.id
        and not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = m.sender_id)
      order by m.created_at desc limit 1) as last_message_kind,
    coalesce((select me.muted from public.conversation_members me where me.conversation_id = c.id and me.user_id = app.current_user_id()), false) as muted,
    (select me.archived_at from public.conversation_members me where me.conversation_id = c.id and me.user_id = app.current_user_id()) as archived_at
  from public.conversations c
  left join public.groups g on g.id = c.group_id
  where not (c.type = 'direct' and exists (
    select 1 from public.conversation_members cm
    join public.user_blocks b on b.blocker_id = app.current_user_id() and b.blocked_id = cm.user_id
    where cm.conversation_id = c.id));

-- ---------------------------------------------------------------------------------------------
-- Storage: chat-images/{conversation_id}/{uuid}.{jpg|png|webp}. Private: members only, read
-- through signed URLs. No update or delete policy, so an upload can never replace another.
-- ---------------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-images', 'chat-images', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "members upload chat photos" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'chat-images'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
    and app.is_conversation_member(app.try_uuid((storage.foldername(name))[1]))
  );

create policy "members view chat photos" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'chat-images'
    and app.is_conversation_member(app.try_uuid((storage.foldername(name))[1]))
  );
