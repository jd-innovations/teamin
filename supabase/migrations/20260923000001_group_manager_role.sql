-- Team tools, feature 8: a co-manager role. Added on its own because a new enum value can't be
-- used in the same transaction that adds it (see 20260923000002).
alter type public.group_role add value if not exists 'manager';
