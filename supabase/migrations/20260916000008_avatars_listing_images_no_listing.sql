-- Same fix as 20260916000007 for the other two public buckets: bucket-wide
-- SELECT policies let anyone list every object (and so every user id with an
-- avatar or listing photo). Both buckets are public, so object URLs keep
-- working; the app never lists, overwrites, or deletes storage objects.
--
-- Applied by hand in the Supabase SQL editor on 2026-11-13: the Supabase MCP
-- declines destructive statements in non-interactive sessions.
drop policy "avatars are publicly readable" on storage.objects;
drop policy "listing images are publicly readable" on storage.objects;
