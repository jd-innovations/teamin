-- Admin dashboard phase 1 (docs/admin-foundation-design.md): site moderators. Committed on its own so the
-- next migration can use the value.
alter type public.app_role add value if not exists 'moderator';
