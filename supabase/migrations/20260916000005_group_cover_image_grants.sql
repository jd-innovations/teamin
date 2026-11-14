-- Recreating join_group_by_code (previous migration) dropped its prior grants.
-- Restore: authenticated only, matching auth_revoke_public.sql's original intent.
revoke execute on function public.join_group_by_code(text) from public;
grant execute on function public.join_group_by_code(text) to authenticated;
