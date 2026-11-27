-- Moderation (docs/moderation-design.md, section 5): more things members can report.
-- Enum values must be committed before use, so this runs on its own before 20260929000002.
alter type public.report_target add value if not exists 'group';
alter type public.report_target add value if not exists 'event';
alter type public.report_target add value if not exists 'announcement';
alter type public.report_target add value if not exists 'group_file';
