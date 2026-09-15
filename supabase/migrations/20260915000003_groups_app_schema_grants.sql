-- API roles need USAGE on the app schema so policy helper functions resolve
-- when called from RLS expressions and from the SQL editor probes.
grant usage on schema app to anon, authenticated;
grant execute on function app.current_user_id() to anon, authenticated;
grant execute on function app.is_group_member(uuid, uuid) to anon, authenticated;
grant execute on function app.is_group_admin(uuid, uuid) to anon, authenticated;
grant execute on function app.generate_join_code() to anon, authenticated;
