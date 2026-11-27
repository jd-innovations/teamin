-- Direct UPDATE/DELETE on group_members is revoked from clients; leave_group, remove_group_member
-- and set_group_member_role (20260927000001) are the only way to change membership. The old
-- policies let a group admin rewrite a row's user_id or group_id (pulling anyone into a group),
-- demote other admins, or leave a group with no admin. The policies stay, inert without the
-- privilege. Group deletion still cascades to members; delete_my_account (SECURITY DEFINER) is
-- unaffected.
revoke update, delete on public.group_members from anon, authenticated;
