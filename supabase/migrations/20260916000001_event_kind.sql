-- Event kind (game / practice / social), so the Schedule UI can badge and
-- filter by type. Additive: existing events default to 'practice'.

create type public.event_kind as enum ('practice', 'game', 'social');

alter table public.events
  add column kind public.event_kind not null default 'practice';

-- Backfill seed events with sensible kinds inferred from their titles.
update public.events set kind = 'game' where title = 'Game vs. Barton Creek FC';
update public.events set kind = 'social' where title = 'Team pizza night';
-- "Practice" and "Thursday run" keep the default 'practice'.
