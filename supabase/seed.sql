-- Development seed. Mirrors lib/mock/groups.ts so the app looks the same
-- whether it is running against the mock store or Supabase.
-- Safe to re-run: every insert is idempotent.

insert into public.profiles (id, display_name) values
  ('00000000-0000-4000-8000-000000000001', 'Jordan Dev'),
  ('00000000-0000-4000-8000-000000000002', 'Dana Whitfield'),
  ('00000000-0000-4000-8000-000000000003', 'Sam Okafor'),
  ('00000000-0000-4000-8000-000000000004', 'Lee Nakamura'),
  ('00000000-0000-4000-8000-000000000005', 'Ava Costa'),
  ('00000000-0000-4000-8000-000000000006', 'Noah Brennan'),
  ('00000000-0000-4000-8000-000000000007', 'Marcus Hill'),
  ('00000000-0000-4000-8000-000000000008', 'Tomás Reyes'),
  ('00000000-0000-4000-8000-000000000009', 'Kim Park'),
  ('00000000-0000-4000-8000-000000000010', 'Priya Raman'),
  ('00000000-0000-4000-8000-000000000011', 'Eli Johansson')
on conflict (id) do nothing;

-- The insert trigger adds each creator as admin automatically.
insert into public.groups (id, name, sport, description, join_code, created_by, created_at) values
  ('10000000-0000-4000-8000-000000000001', 'Riverside Hawks U12', 'Soccer',
   'Spring league squad. Practices Tue/Thu at Riverside Park, games Saturday mornings.',
   'HAWK42', '00000000-0000-4000-8000-000000000001', '2026-08-14T15:00:00Z'),
  ('10000000-0000-4000-8000-000000000002', 'Thursday Night Pickup', 'Basketball',
   'Open run at the community center gym. Show up by 7:15 to get in the first game.',
   'TNP7PM', '00000000-0000-4000-8000-000000000007', '2026-06-02T18:30:00Z'),
  ('10000000-0000-4000-8000-000000000003', 'Lakeview Masters Swim', 'Swimming',
   'Coached masters workouts, all lanes welcome.',
   'SWMR23', '00000000-0000-4000-8000-000000000010', '2026-03-20T12:00:00Z')
on conflict (id) do nothing;

insert into public.group_members (group_id, user_id, role, joined_at) values
  -- Riverside Hawks (creator 001 added by trigger)
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'admin',  '2026-08-14T16:10:00Z'),
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', 'member', '2026-08-15T09:00:00Z'),
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000004', 'member', '2026-08-15T11:40:00Z'),
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000005', 'member', '2026-08-16T08:15:00Z'),
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000006', 'member', '2026-08-18T19:05:00Z'),
  -- Thursday Night Pickup (creator 007 added by trigger)
  ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'member', '2026-06-09T20:00:00Z'),
  ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000008', 'member', '2026-06-09T20:02:00Z'),
  ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000009', 'member', '2026-06-16T19:50:00Z'),
  -- Lakeview Masters Swim (creator 010 added by trigger; mock user is NOT a member)
  ('10000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000011', 'member', '2026-03-22T07:30:00Z')
on conflict (group_id, user_id) do nothing;
