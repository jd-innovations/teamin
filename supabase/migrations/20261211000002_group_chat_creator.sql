-- The person who creates a team wasn't in its team chat.
--
-- Two AFTER INSERT triggers on groups fire in name order: groups_add_creator_as_admin adds the creator to
-- group_members first, and group_members_sync_conversation finds no conversation yet, so it adds nobody; then
-- groups_create_conversation creates the chat with no members. Everyone who joins later is added, the creator never.
--
-- 1. The chat-creating trigger now also adds everyone already in the team.
-- 2. Backfill: every team member who is missing from their team's chat is added.

create or replace function app.create_group_conversation()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_conversation uuid;
begin
  insert into public.conversations (type, group_id) values ('group', new.id) returning id into v_conversation;
  insert into public.conversation_members (conversation_id, user_id)
  select v_conversation, gm.user_id from public.group_members gm where gm.group_id = new.id
  on conflict do nothing;
  return new;
end;
$$;

insert into public.conversation_members (conversation_id, user_id)
select c.id, gm.user_id
  from public.conversations c
  join public.group_members gm on gm.group_id = c.group_id
 where c.type = 'group'
on conflict do nothing;
