-- Lessons in the marketplace (docs/lessons-design.md), part 1: new enum values. Kept apart from part 2 because a
-- value added to an enum can't be used in the same transaction.

create type public.listing_kind as enum ('gear', 'lesson');

alter type public.report_category add value if not exists 'child_safety';
