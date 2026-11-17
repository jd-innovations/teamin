-- Direct conversations expose the other participant's id so the chat screen
-- can offer "Report user" / "Block user". Column added at the end; the rest of
-- the view is unchanged from 20260917000002_blocks_and_reports.sql.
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
      where cm.conversation_id = c.id and cm.user_id <> app.current_user_id()) as other_member_names,
    case when c.type = 'direct' then
      (select cm.user_id from public.conversation_members cm where cm.conversation_id = c.id and cm.user_id <> app.current_user_id() limit 1)
    end as direct_other_user_id
  from public.conversations c
  left join public.groups g on g.id = c.group_id
  where not (
    c.type = 'direct' and exists (
      select 1 from public.conversation_members cm
      join public.user_blocks b on b.blocker_id = app.current_user_id() and b.blocked_id = cm.user_id
      where cm.conversation_id = c.id
    )
  );
