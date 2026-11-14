-- Security review fix: the bucket-wide SELECT policy let anyone list every
-- object in group-covers, exposing all group ids and covers. The bucket is
-- public, so cover URLs keep working without it; only listing is lost, and the
-- app never lists, overwrites, or deletes storage objects.
--
-- Applied by hand in the Supabase SQL editor on 2026-11-13: the Supabase MCP
-- declines destructive statements in non-interactive sessions.
drop policy "group covers are publicly readable" on storage.objects;
