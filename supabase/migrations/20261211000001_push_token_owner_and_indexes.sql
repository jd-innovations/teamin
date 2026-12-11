-- Pre-launch check (2026-12-11).
--
-- 1. register_push_token(): a phone's push token belongs to whoever is signed in on it now. The app used to upsert
--    push_tokens directly; when the token was already stored for another account (switching accounts on one phone),
--    RLS refused the update, so the phone kept receiving the previous account's pushes and none of its own. The
--    function moves the token to the caller. Push tokens never leave the phone they belong to (push_tokens is
--    readable only by its owner), so knowing one means holding that phone.
-- 2. Covering indexes for the foreign keys the advisor lists (all small admin tables today).
-- 3. app_banners: evaluate auth.uid() once per query instead of once per row.
-- 4. app.generate_join_code gets a fixed search_path (it already qualifies every table and function it uses).

-- 1. Push token owner ---------------------------------------------------------------------------------------------

create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := app.current_user_id();
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$' then
    raise exception 'invalid push token' using errcode = '22023';
  end if;
  insert into public.push_tokens (token, user_id, platform, updated_at)
  values (p_token, v_user, p_platform, now())
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = excluded.updated_at;
end;
$$;

revoke execute on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;

-- 2. Foreign key indexes ------------------------------------------------------------------------------------------

create index if not exists app_banners_created_by_idx on public.app_banners (created_by);
create index if not exists broadcasts_created_by_idx on public.broadcasts (created_by);
create index if not exists content_reports_assigned_to_idx on public.content_reports (assigned_to);
create index if not exists event_cancellations_cancelled_by_idx on public.event_cancellations (cancelled_by);
create index if not exists event_cancellations_group_id_idx on public.event_cancellations (group_id);
create index if not exists message_reports_assigned_to_idx on public.message_reports (assigned_to);
create index if not exists moderation_appeals_resolved_by_idx on public.moderation_appeals (resolved_by);
create index if not exists notification_switches_updated_by_idx on public.notification_switches (updated_by);

-- 3. Banner policy ------------------------------------------------------------------------------------------------

alter policy "members read current banners" on public.app_banners
  using (active and starts_at <= now() and (ends_at is null or ends_at > now()) and (select auth.uid()) is not null);

-- 4. Join code search path ----------------------------------------------------------------------------------------

alter function app.generate_join_code() set search_path = '';
