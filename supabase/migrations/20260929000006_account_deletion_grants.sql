-- Account deletion (docs/account-deletion-design.md): only the service role calls these. Both functions
-- also check the role themselves; this removes the default grants so the API doesn't offer them at all.
-- Applied by hand in the SQL editor (the Supabase MCP declines revoke statements).
revoke execute on function public.erase_account_service(uuid) from public, anon, authenticated;
revoke execute on function public.account_file_paths(uuid) from public, anon, authenticated;
grant execute on function public.erase_account_service(uuid) to service_role;
grant execute on function public.account_file_paths(uuid) to service_role;
