-- Team tools, feature 8: co-managers run the schedule. Admins keep group settings, members and
-- roles. Every team-tools policy and RPC checks app.can_manage_group().

create or replace function app.can_manage_group(p_group_id uuid, p_user_id uuid default app.current_user_id())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = p_user_id and role in ('admin', 'manager')
  );
$$;

revoke execute on function app.can_manage_group(uuid, uuid) from public, anon;
grant execute on function app.can_manage_group(uuid, uuid) to authenticated;

alter policy "group admins can create events" on public.events
  with check (app.can_manage_group(group_id) and created_by = app.current_user_id());

alter policy "group admins can update events" on public.events
  using (app.can_manage_group(group_id))
  with check (app.can_manage_group(group_id));

alter policy "group admins can delete events" on public.events
  using (app.can_manage_group(group_id));
