-- INSERT ... RETURNING evaluates the SELECT policy before the AFTER trigger
-- has added the creator to group_members, so the creator must be able to see
-- their own group directly. Creators are always admins, so this widens nothing.
drop policy "members can read their groups" on public.groups;
create policy "members and creator can read the group"
  on public.groups for select
  using (created_by = app.current_user_id() or app.is_group_member(id));
