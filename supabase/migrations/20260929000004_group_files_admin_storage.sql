-- Moderation (docs/moderation-design.md, section 5): site admins remove reported group files from the
-- dashboard. Storage deletes return the removed rows, so admins need read as well as delete.
create policy "site admins read group files objects"
  on storage.objects for select
  using (bucket_id = 'group-files' and app.is_admin());

create policy "site admins delete group files objects"
  on storage.objects for delete
  using (bucket_id = 'group-files' and app.is_admin());
