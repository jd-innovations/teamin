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

-- Phase 3: events relative to the day the seed runs, so they stay upcoming.
insert into public.events (id, group_id, title, starts_at, ends_at, location_name, address, latitude, longitude, capacity, notes, created_by, kind) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Practice',
   ((current_date + 1) + time '17:30') at time zone 'America/Chicago', ((current_date + 1) + time '19:00') at time zone 'America/Chicago',
   'Riverside Park, Field 3', '1200 Riverside Dr, Austin, TX 78704', 30.2445, -97.7501, null,
   'Bring both jerseys. Shin guards required.', '00000000-0000-4000-8000-000000000001', 'practice'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Game vs. Barton Creek FC',
   ((current_date + 4) + time '09:00') at time zone 'America/Chicago', ((current_date + 4) + time '10:30') at time zone 'America/Chicago',
   'Zilker Park Soccer Fields', '2100 Barton Springs Rd, Austin, TX 78704', 30.2669, -97.7729, 14,
   'Arrive 30 minutes early for warm-up. Home kit.', '00000000-0000-4000-8000-000000000001', 'game'),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'Thursday run',
   ((current_date + 2) + time '19:15') at time zone 'America/Chicago', ((current_date + 2) + time '21:00') at time zone 'America/Chicago',
   'Northwest Rec Center', '2913 Northland Dr, Austin, TX 78757', 30.3407, -97.7472, 10,
   'First ten in get the first game.', '00000000-0000-4000-8000-000000000007', 'practice'),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'Team pizza night',
   ((current_date + 9) + time '18:00') at time zone 'America/Chicago', null,
   'Home Slice Pizza', '1415 S Congress Ave, Austin, TX 78704', 30.2497, -97.7495, null,
   'Parents and siblings welcome. Add guest count when you respond.', '00000000-0000-4000-8000-000000000002', 'social')
on conflict (id) do nothing;

insert into public.event_responses (event_id, user_id, response, guest_count, notes, waitlisted) values
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', 'yes', 0, '', false),
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000004', 'maybe', 0, 'Might be late from school.', false),
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000005', 'no', 0, '', false),
  ('20000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003', 'yes', 0, '', false),
  ('20000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000006', 'yes', 0, '', false),
  ('20000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000007', 'yes', 0, '', false),
  ('20000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000008', 'yes', 1, 'Bringing my cousin.', false),
  ('20000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000002', 'yes', 2, '', false)
on conflict (event_id, user_id) do nothing;

-- Phase 4: a few messages in the seeded group conversations (created by trigger).
with hawks as (select id from public.conversations where group_id = '10000000-0000-4000-8000-000000000001'),
     pickup as (select id from public.conversations where group_id = '10000000-0000-4000-8000-000000000002')
insert into public.messages (id, conversation_id, sender_id, body, created_at) values
  ('30000000-0000-4000-8000-000000000001', (select id from hawks), '00000000-0000-4000-8000-000000000001', 'Reminder: practice tomorrow at 5:30. Bring both jerseys.', now() - interval '60 minutes'),
  ('30000000-0000-4000-8000-000000000002', (select id from hawks), '00000000-0000-4000-8000-000000000003', 'Which field?', now() - interval '30 minutes'),
  ('30000000-0000-4000-8000-000000000003', (select id from hawks), '00000000-0000-4000-8000-000000000002', 'Field 3 is confirmed for tomorrow.', now() - interval '12 minutes'),
  ('30000000-0000-4000-8000-000000000004', (select id from pickup), '00000000-0000-4000-8000-000000000007', 'Gym opens at 7.', now() - interval '180 minutes')
on conflict (id) do nothing;

insert into public.message_reactions (message_id, user_id, emoji) values
  ('30000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', '👍'),
  ('30000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000004', '👍'),
  ('30000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '🙌')
on conflict do nothing;

-- Phase 5: marketplace listings (no photos in seed).
insert into public.listings (id, seller_id, category_id, title, description, price_cents, condition, location_text, created_at) values
  ('40000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'soccer', 'Youth soccer cleats, size 4', 'Adidas Predator, worn one season. Studs in great shape. Outgrown, not worn out.', 2500, 'good', 'South Austin', now() - interval '1 day'),
  ('40000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000007', 'basketball', 'Indoor/outdoor basketball, size 7', 'Wilson Evolution. Barely used indoors. Holds air fine.', 3000, 'like_new', 'North Austin', now() - interval '3 days'),
  ('40000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', 'soccer', 'Pop-up training goals (pair)', 'Two 4ft pop-up goals with carry bag and stakes. Used for backyard drills.', 4000, 'good', 'Riverside', now() - interval '6 days'),
  ('40000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000010', 'swimming', 'Kickboard and pull buoy set', 'Speedo kickboard plus TYR pull buoy. Clean, no cracks.', 1500, 'good', 'Lakeview', now() - interval '10 days')
on conflict (id) do nothing;
