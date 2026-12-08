import { MOCK_USER } from '@/lib/session';

/**
 * Schedule domain types. Shaped to match the Supabase tables in the backend
 * half of Phase 3 (`events`, `event_responses`).
 */

export type EventResponseChoice = 'yes' | 'no' | 'maybe';
export type EventKind = 'practice' | 'game' | 'social';

export interface Event {
  id: string;
  groupId: string;
  title: string;
  /** What kind of gathering this is, for badging and filtering. */
  kind: EventKind;
  /** ISO timestamps. */
  startsAt: string;
  endsAt: string | null;
  locationName: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  /** Max "yes" attendees (including guests). null = unlimited. */
  capacity: number | null;
  notes: string;
  createdBy: string;
  createdAt: string;
  /** Shared by every occurrence of a repeating event; null for one-off events. */
  seriesId: string | null;
  /** Games only: opponent name ('' if not set) and the final score (both null until entered). */
  opponent: string;
  scoreUs: number | null;
  scoreThem: number | null;
  /** "Answer by": whole days before the start (1–7), or null for no deadline (lib/answerBy). */
  answerDays: number | null;
  /** Members with no answer count as going (Batch C). They aren't reminded and don't take capacity spots. */
  assumeGoing: boolean;
}

export interface EventResponse {
  eventId: string;
  userId: string;
  displayName: string;
  response: EventResponseChoice;
  guestCount: number;
  notes: string;
  /** True when a "yes" arrived after capacity was reached. */
  waitlisted: boolean;
  respondedAt: string;
}

/** Relative to "now" so the seed always has upcoming events. */
function daysFromNow(days: number, hour: number, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

export const MOCK_EVENTS: Event[] = [
  {
    id: 'e-001',
    groupId: 'g-001',
    title: 'Practice',
    kind: 'practice',
    startsAt: daysFromNow(1, 17, 30),
    endsAt: daysFromNow(1, 19, 0),
    locationName: 'Riverside Park, Field 3',
    address: '1200 Riverside Dr, Austin, TX 78704',
    latitude: 30.2445,
    longitude: -97.7501,
    capacity: null,
    notes: 'Bring both jerseys. Shin guards required.',
    createdBy: MOCK_USER.id,
    createdAt: daysFromNow(-5, 9),
    seriesId: null,
    opponent: '',
    scoreUs: null,
    scoreThem: null,
    answerDays: null,
    assumeGoing: false,
  },
  {
    id: 'e-002',
    groupId: 'g-001',
    title: 'Game vs. Barton Creek FC',
    kind: 'game',
    startsAt: daysFromNow(4, 9, 0),
    endsAt: daysFromNow(4, 10, 30),
    locationName: 'Zilker Park Soccer Fields',
    address: '2100 Barton Springs Rd, Austin, TX 78704',
    latitude: 30.2669,
    longitude: -97.7729,
    capacity: 14,
    notes: 'Arrive 30 minutes early for warm-up. Home kit.',
    createdBy: MOCK_USER.id,
    createdAt: daysFromNow(-4, 9),
    seriesId: null,
    opponent: '',
    scoreUs: null,
    scoreThem: null,
    answerDays: null,
    assumeGoing: false,
  },
  {
    id: 'e-003',
    groupId: 'g-002',
    title: 'Thursday run',
    kind: 'practice',
    startsAt: daysFromNow(2, 19, 15),
    endsAt: daysFromNow(2, 21, 0),
    locationName: 'Northwest Rec Center',
    address: '2913 Northland Dr, Austin, TX 78757',
    latitude: 30.3407,
    longitude: -97.7472,
    capacity: 10,
    notes: 'First ten in get the first game.',
    createdBy: 'u-marcus',
    createdAt: daysFromNow(-7, 12),
    seriesId: null,
    opponent: '',
    scoreUs: null,
    scoreThem: null,
    answerDays: null,
    assumeGoing: false,
  },
  {
    id: 'e-004',
    groupId: 'g-001',
    title: 'Team pizza night',
    kind: 'social',
    startsAt: daysFromNow(9, 18, 0),
    endsAt: null,
    locationName: 'Home Slice Pizza',
    address: '1415 S Congress Ave, Austin, TX 78704',
    latitude: 30.2497,
    longitude: -97.7495,
    capacity: null,
    notes: 'Parents and siblings welcome. Add guest count when you respond.',
    createdBy: 'u-dana',
    createdAt: daysFromNow(-2, 20),
    seriesId: null,
    opponent: '',
    scoreUs: null,
    scoreThem: null,
    answerDays: null,
    assumeGoing: false,
  },
];

export const MOCK_RESPONSES: EventResponse[] = [
  { eventId: 'e-001', userId: 'u-sam', displayName: 'Sam Okafor', response: 'yes', guestCount: 0, notes: '', waitlisted: false, respondedAt: daysFromNow(-3, 10) },
  { eventId: 'e-001', userId: 'u-lee', displayName: 'Lee Nakamura', response: 'maybe', guestCount: 0, notes: 'Might be late from school.', waitlisted: false, respondedAt: daysFromNow(-3, 11) },
  { eventId: 'e-001', userId: 'u-ava', displayName: 'Ava Costa', response: 'no', guestCount: 0, notes: '', waitlisted: false, respondedAt: daysFromNow(-2, 8) },
  { eventId: 'e-002', userId: 'u-sam', displayName: 'Sam Okafor', response: 'yes', guestCount: 0, notes: '', waitlisted: false, respondedAt: daysFromNow(-3, 10) },
  { eventId: 'e-002', userId: 'u-noah', displayName: 'Noah Brennan', response: 'yes', guestCount: 0, notes: '', waitlisted: false, respondedAt: daysFromNow(-3, 12) },
  { eventId: 'e-003', userId: 'u-marcus', displayName: 'Marcus Hill', response: 'yes', guestCount: 0, notes: '', waitlisted: false, respondedAt: daysFromNow(-6, 12) },
  { eventId: 'e-003', userId: 'u-tomas', displayName: 'Tomás Reyes', response: 'yes', guestCount: 1, notes: 'Bringing my cousin.', waitlisted: false, respondedAt: daysFromNow(-5, 12) },
  { eventId: 'e-004', userId: 'u-dana', displayName: 'Dana Whitfield', response: 'yes', guestCount: 2, notes: '', waitlisted: false, respondedAt: daysFromNow(-2, 20) },
];
