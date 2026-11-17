-- Covering indexes for foreign keys flagged by the Supabase performance advisor
-- (unindexed_foreign_keys). These speed up joins and cascading deletes, e.g. when
-- delete_my_account() removes a profile.

create index if not exists events_created_by_idx on public.events (created_by);
create index if not exists message_reactions_user_idx on public.message_reactions (user_id);
create index if not exists message_reports_reporter_idx on public.message_reports (reporter_id);
create index if not exists message_reports_resolved_by_idx on public.message_reports (resolved_by);
create index if not exists messages_sender_idx on public.messages (sender_id);
create index if not exists promo_codes_created_by_idx on public.promo_codes (created_by);
