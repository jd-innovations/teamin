import { MOCK_USER } from '@/lib/session';

/**
 * Group domain types. Shaped to match the Supabase tables coming in the
 * backend half of Phase 2 (`groups`, `group_members`), so the UI does not
 * change when mock data is swapped for live queries.
 */

/** admin: everything. manager (co-manager): runs the schedule. member: everyone else. */
export type GroupRole = 'admin' | 'manager' | 'member';

export interface Group {
  id: string;
  name: string;
  /** Sport or activity, free text for now. */
  sport: string;
  description: string;
  /** Short shareable code members enter to join. */
  joinCode: string;
  createdBy: string;
  createdAt: string; // ISO
  coverImageUrl: string | null;
  /** Home field, gym or park; empty when not set. */
  locationName: string;
  latitude: number | null;
  longitude: number | null;
  /** Join requests need an admin's OK (docs/join-requests-design.md). Absent in mock data = off. */
  approveMembers?: boolean;
  /** Automatic reminders to people who haven't answered (Batch B). Absent in mock data = off. */
  autoRemind?: boolean;
}

export interface GroupMember {
  groupId: string;
  userId: string;
  displayName: string;
  role: GroupRole;
  joinedAt: string; // ISO
  avatarUrl: string | null;
}

/** Seed data. The mock user is admin of the first group and a member of the second. */
export const MOCK_GROUPS: Group[] = [
  {
    id: 'g-001',
    name: 'Riverside Hawks U12',
    sport: 'Soccer',
    description: 'Spring league squad. Practices Tue/Thu at Riverside Park, games Saturday mornings.',
    joinCode: 'HAWK42',
    createdBy: MOCK_USER.id,
    createdAt: '2026-08-14T15:00:00Z',
    coverImageUrl: null,
    locationName: 'Riverside Park',
    latitude: 30.2445,
    longitude: -97.7501,
  },
  {
    id: 'g-002',
    name: 'Thursday Night Pickup',
    sport: 'Basketball',
    description: 'Open run at the community center gym. Show up by 7:15 to get in the first game.',
    joinCode: 'TNP7PM',
    createdBy: 'u-marcus',
    createdAt: '2026-06-02T18:30:00Z',
    coverImageUrl: null,
    locationName: '',
    latitude: null,
    longitude: null,
  },
  {
    id: 'g-003',
    name: 'Lakeview Masters Swim',
    sport: 'Swimming',
    description: 'Coached masters workouts, all lanes welcome.',
    joinCode: 'SWMR23',
    createdBy: 'u-priya',
    createdAt: '2026-03-20T12:00:00Z',
    coverImageUrl: null,
    locationName: '',
    latitude: null,
    longitude: null,
  },
];

export const MOCK_MEMBERS: GroupMember[] = [
  // Riverside Hawks
  { groupId: 'g-001', userId: MOCK_USER.id, displayName: MOCK_USER.displayName, role: 'admin', joinedAt: '2026-08-14T15:00:00Z', avatarUrl: null },
  { groupId: 'g-001', userId: 'u-dana', displayName: 'Dana Whitfield', role: 'admin', joinedAt: '2026-08-14T16:10:00Z', avatarUrl: null },
  { groupId: 'g-001', userId: 'u-sam', displayName: 'Sam Okafor', role: 'member', joinedAt: '2026-08-15T09:00:00Z', avatarUrl: null },
  { groupId: 'g-001', userId: 'u-lee', displayName: 'Lee Nakamura', role: 'member', joinedAt: '2026-08-15T11:40:00Z', avatarUrl: null },
  { groupId: 'g-001', userId: 'u-ava', displayName: 'Ava Costa', role: 'member', joinedAt: '2026-08-16T08:15:00Z', avatarUrl: null },
  { groupId: 'g-001', userId: 'u-noah', displayName: 'Noah Brennan', role: 'member', joinedAt: '2026-08-18T19:05:00Z', avatarUrl: null },
  // Thursday Night Pickup
  { groupId: 'g-002', userId: 'u-marcus', displayName: 'Marcus Hill', role: 'admin', joinedAt: '2026-06-02T18:30:00Z', avatarUrl: null },
  { groupId: 'g-002', userId: MOCK_USER.id, displayName: MOCK_USER.displayName, role: 'member', joinedAt: '2026-06-09T20:00:00Z', avatarUrl: null },
  { groupId: 'g-002', userId: 'u-tomas', displayName: 'Tomás Reyes', role: 'member', joinedAt: '2026-06-09T20:02:00Z', avatarUrl: null },
  { groupId: 'g-002', userId: 'u-kim', displayName: 'Kim Park', role: 'member', joinedAt: '2026-06-16T19:50:00Z', avatarUrl: null },
  // Lakeview Masters Swim (mock user is NOT a member; joinable via code)
  { groupId: 'g-003', userId: 'u-priya', displayName: 'Priya Raman', role: 'admin', joinedAt: '2026-03-20T12:00:00Z', avatarUrl: null },
  { groupId: 'g-003', userId: 'u-eli', displayName: 'Eli Johansson', role: 'member', joinedAt: '2026-03-22T07:30:00Z', avatarUrl: null },
];
