-- Admin dashboard phase 2 (docs/safety-center-design.md): every function below checks the caller itself
-- (staff, or auth.uid()); this removes the default anon grants so the API doesn't offer them to signed-out
-- callers. Applied by hand in the SQL editor (the Supabase MCP declines revoke statements).
revoke execute on function public.admin_safety_queue(boolean) from public, anon;
revoke execute on function public.my_sanction() from public, anon;
revoke execute on function public.submit_appeal(text) from public, anon;
revoke execute on function public.resolve_appeal(uuid, text, text) from public, anon;
revoke execute on function public.admin_list_terms() from public, anon;
revoke execute on function public.admin_upsert_term(text, text) from public, anon;
revoke execute on function public.admin_set_term_active(text, boolean) from public, anon;
revoke execute on function public.admin_test_text(text) from public, anon;
