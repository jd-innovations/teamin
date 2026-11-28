-- Admin dashboard phase 1: admin_search refuses non-staff itself; this removes the default anon grant
-- so the API doesn't offer it to signed-out callers. Applied by hand (the Supabase MCP declines revoke).
revoke execute on function public.admin_search(text) from public, anon;
