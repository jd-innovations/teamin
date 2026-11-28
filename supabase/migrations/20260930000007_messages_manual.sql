-- Admin dashboard phase 4 (docs/messages-design.md), applied by hand in the SQL editor: the Supabase MCP declines
-- delete and revoke statements.

-- Keep the notification log 90 days.
create or replace function app.prune_notification_log()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.notification_log where created_at < now() - interval '90 days';
$$;

select cron.schedule('notification-log-prune', '17 3 * * *', 'select app.prune_notification_log()');

-- Each function checks the caller itself; this removes the default grants so the API doesn't offer them to people
-- who can't use them.
revoke execute on function public.admin_broadcast_count(text, jsonb) from public, anon;
revoke execute on function public.admin_send_broadcast(uuid) from public, anon;
revoke execute on function public.admin_test_broadcast(uuid) from public, anon;
revoke execute on function public.broadcast_claim(uuid) from public, anon, authenticated;
revoke execute on function public.broadcast_recipients_service(uuid) from public, anon, authenticated;
revoke execute on function public.broadcast_finish(uuid, int, int, int, int, int, text) from public, anon, authenticated;
