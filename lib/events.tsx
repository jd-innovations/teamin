import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { MOCK_EVENTS, MOCK_RESPONSES, type Event, type EventKind, type EventResponse, type EventResponseChoice } from '@/lib/mock/events';
import { assumedMembers } from '@/lib/assumeGoing';
import { useGroups } from '@/lib/groups';
import { useSession, type SessionUser } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export type { Event, EventKind, EventResponse, EventResponseChoice };

/**
 * Schedule data layer. Same shape as lib/groups.tsx: a cache of upcoming
 * events for the user's groups plus their responses, behind a repository
 * that is either Supabase or an in-memory mock.
 */

export interface CreateEventInput {
  groupId: string;
  title: string;
  kind: EventKind;
  startsAt: string;
  endsAt: string | null;
  locationName: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  capacity: number | null;
  notes: string;
  /**
   * Repeating events: every occurrence's start/end (local times already resolved, see
   * lib/recurrence). Omit for a one-off event, which uses startsAt/endsAt.
   */
  occurrences?: { startsAt: string; endsAt: string | null }[];
  /** "Answer by" in days before the start; undefined leaves it as it is (lib/answerBy). */
  answerDays?: number | null;
  /** "Count everyone as going"; undefined leaves it as it is (Batch C). */
  assumeGoing?: boolean;
}

export type UpdateEventInput = Omit<CreateEventInput, 'groupId' | 'occurrences'>;

export interface GameResultInput {
  opponent: string;
  scoreUs: number | null;
  scoreThem: number | null;
}

export interface RespondInput {
  eventId: string;
  response: EventResponseChoice;
  guestCount: number;
  notes: string;
}

export interface EventSummary extends Event {
  /** Confirmed attendees including guests (yes, not waitlisted). */
  goingCount: number;
  /** Members with no answer, counted as going when the event has assumeGoing (0 otherwise). Not in goingCount. */
  assumedCount: number;
  /** True when I haven't answered and the event counts me as going. */
  myAssumed: boolean;
  waitlistCount: number;
  myResponse: EventResponse | null;
  isFull: boolean;
}

interface EventsContextValue {
  events: EventSummary[];
  isLoading: boolean;
  /** Whose data is loaded (user id), so launch can wait for the signed-in person's first load. */
  loadedUserId: string | null;
  error: string | null;
  refresh: () => Promise<void>;
  getEvent: (id: string) => EventSummary | undefined;
  getResponses: (eventId: string) => EventResponse[];
  /** Creates one event or a whole series; resolves to the first occurrence. */
  createEvent: (input: CreateEventInput) => Promise<Event>;
  /**
   * Managers only. Edits one event; with following, also the later occurrences of its series
   * (everything but their dates). Members are notified when the time or place changes.
   */
  updateEvent: (eventId: string, input: UpdateEventInput, following: boolean) => Promise<void>;
  /** Managers only (RLS). With following, also deletes later occurrences of the series. */
  deleteEvent: (eventId: string, following: boolean) => Promise<void>;
  /** Managers only, games only. */
  setResult: (eventId: string, input: GameResultInput) => Promise<void>;
  respond: (input: RespondInput) => Promise<EventResponse>;
}

const EventsContext = createContext<EventsContextValue | null>(null);

interface Snapshot {
  events: Event[];
  responses: EventResponse[];
}

interface EventsRepository {
  loadUpcoming(user: SessionUser): Promise<Snapshot>;
  create(input: CreateEventInput, user: SessionUser): Promise<Event[]>;
  update(eventId: string, input: UpdateEventInput, following: boolean): Promise<Event[]>;
  remove(eventId: string, following: boolean): Promise<void>;
  setResult(eventId: string, input: GameResultInput): Promise<void>;
  respond(input: RespondInput, user: SessionUser): Promise<{ response: EventResponse; responses: EventResponse[] }>;
}

const RECENT_DAYS = 30;
/** Events that started more than this long ago drop out of the upcoming list. */
const UPCOMING_GRACE_MS = 3_600_000;

/** The event itself, plus later occurrences of its series when deleting "this and following". */
function isRemoved(e: Event, target: Event, following: boolean): boolean {
  if (e.id === target.id) return true;
  return following && target.seriesId !== null && e.seriesId === target.seriesId && e.startsAt >= target.startsAt;
}

const withResult = (e: Event, input: GameResultInput): Event => ({
  ...e,
  opponent: input.opponent.trim(),
  scoreUs: input.scoreUs,
  scoreThem: input.scoreThem,
});

function attendeeCount(responses: EventResponse[]): number {
  return responses.filter((r) => r.response === 'yes' && !r.waitlisted).reduce((n, r) => n + 1 + r.guestCount, 0);
}

// ---------------------------------------------------------------------------
// Mock repository
// ---------------------------------------------------------------------------

function createMockRepository(): EventsRepository {
  let events: Event[] = [...MOCK_EVENTS];
  let responses: EventResponse[] = [...MOCK_RESPONSES];

  return {
    async loadUpcoming() {
      // The mock has no group-membership filter; groups g-001/g-002 are the mock user's.
      return { events: [...events], responses: [...responses] };
    },
    async create(input, user) {
      const { occurrences, answerDays, assumeGoing, ...details } = input;
      const dates = occurrences && occurrences.length > 0 ? occurrences : [{ startsAt: input.startsAt, endsAt: input.endsAt }];
      const seriesId = dates.length > 1 ? `s-${Date.now().toString(36)}` : null;
      const created: Event[] = dates.map((d, i) => ({
        ...details,
        ...d,
        id: `e-${Date.now().toString(36)}-${i}`,
        title: input.title.trim(),
        locationName: input.locationName.trim(),
        address: input.address.trim(),
        notes: input.notes.trim(),
        createdBy: user.id,
        createdAt: new Date().toISOString(),
        seriesId,
        opponent: '',
        scoreUs: null,
        scoreThem: null,
        answerDays: answerDays ?? null,
        assumeGoing: assumeGoing ?? false,
      }));
      events = [...events, ...created];
      return created;
    },
    async update(eventId, input, following) {
      const target = events.find((e) => e.id === eventId);
      if (!target) throw new Error('event_not_found');
      const shared = {
        title: input.title.trim(),
        kind: input.kind,
        locationName: input.locationName.trim(),
        address: input.address.trim(),
        latitude: input.latitude,
        longitude: input.longitude,
        capacity: input.capacity,
        notes: input.notes.trim(),
        ...(input.answerDays !== undefined ? { answerDays: input.answerDays } : {}),
        ...(input.assumeGoing !== undefined ? { assumeGoing: input.assumeGoing } : {}),
      };
      const changed: Event[] = [];
      events = events.map((e) => {
        if (e.id === eventId) {
          const next = { ...e, ...shared, startsAt: input.startsAt, endsAt: input.endsAt };
          changed.push(next);
          return next;
        }
        if (following && target.seriesId && e.seriesId === target.seriesId && e.startsAt > target.startsAt) {
          const next = { ...e, ...shared };
          changed.push(next);
          return next;
        }
        return e;
      });
      return changed;
    },
    async remove(eventId, following) {
      const target = events.find((e) => e.id === eventId);
      if (!target) return;
      events = events.filter((e) => !isRemoved(e, target, following));
    },
    async setResult(eventId, input) {
      events = events.map((e) => (e.id === eventId ? withResult(e, input) : e));
    },
    async respond(input, user) {
      const event = events.find((e) => e.id === input.eventId);
      if (!event) throw new Error('Event not found');
      const others = responses.filter((r) => !(r.eventId === input.eventId && r.userId === user.id));
      const seatsTaken = attendeeCount(others.filter((r) => r.eventId === input.eventId));
      const wanted = 1 + input.guestCount;
      const waitlisted =
        input.response === 'yes' && event.capacity !== null && seatsTaken + wanted > event.capacity;
      const response: EventResponse = {
        eventId: input.eventId,
        userId: user.id,
        displayName: user.displayName,
        response: input.response,
        guestCount: input.guestCount,
        notes: input.notes.trim(),
        waitlisted,
        respondedAt: new Date().toISOString(),
      };
      responses = [...others, response];
      return { response, responses: responses.filter((r) => r.eventId === input.eventId) };
    },
  };
}

// ---------------------------------------------------------------------------
// Supabase repository
// ---------------------------------------------------------------------------

interface EventRow {
  id: string;
  group_id: string;
  title: string;
  kind: EventKind;
  starts_at: string;
  ends_at: string | null;
  location_name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  capacity: number | null;
  notes: string;
  created_by: string;
  created_at: string;
  series_id: string | null;
  opponent: string;
  score_us: number | null;
  score_them: number | null;
  answer_days?: number | null;
  assume_going?: boolean;
}

interface ResponseRow {
  event_id: string;
  user_id: string;
  display_name: string;
  response: EventResponseChoice;
  guest_count: number;
  notes: string;
  waitlisted: boolean;
  responded_at: string;
}

const toEvent = (r: EventRow): Event => ({
  id: r.id,
  groupId: r.group_id,
  title: r.title,
  kind: r.kind,
  startsAt: r.starts_at,
  endsAt: r.ends_at,
  locationName: r.location_name,
  address: r.address,
  latitude: r.latitude,
  longitude: r.longitude,
  capacity: r.capacity,
  notes: r.notes,
  createdBy: r.created_by,
  createdAt: r.created_at,
  seriesId: r.series_id ?? null,
  opponent: r.opponent ?? '',
  scoreUs: r.score_us ?? null,
  scoreThem: r.score_them ?? null,
  answerDays: r.answer_days ?? null,
  assumeGoing: r.assume_going ?? false,
});

const toResponse = (r: ResponseRow): EventResponse => ({
  eventId: r.event_id,
  userId: r.user_id,
  displayName: r.display_name,
  response: r.response,
  guestCount: r.guest_count,
  notes: r.notes,
  waitlisted: r.waitlisted,
  respondedAt: r.responded_at,
});

function createSupabaseRepository(client: NonNullable<typeof supabase>): EventsRepository {
  async function loadResponses(eventIds: string[]): Promise<EventResponse[]> {
    if (eventIds.length === 0) return [];
    const { data, error } = await client.from('event_response_details').select('*').in('event_id', eventIds);
    if (error) throw error;
    return (data as ResponseRow[]).map(toResponse);
  }

  return {
    async loadUpcoming() {
      // The last 30 days too, so finished events can still be opened for scores and attendance.
      // The provider's `events` list stays upcoming-only.
      const since = new Date(Date.now() - RECENT_DAYS * 86_400_000).toISOString();
      const { data, error } = await client.from('events').select('*').gte('starts_at', since).order('starts_at');
      if (error) throw error;
      const events = (data as EventRow[]).map(toEvent);
      return { events, responses: await loadResponses(events.map((e) => e.id)) };
    },
    async create(input) {
      // One RPC for one-offs and series alike: the server validates the dates, and the events
      // insert policy checks the caller manages the group.
      const dates = input.occurrences && input.occurrences.length > 0 ? input.occurrences : [{ startsAt: input.startsAt, endsAt: input.endsAt }];
      const { data, error } = await client.rpc('create_event_series', {
        p_group_id: input.groupId,
        p_title: input.title.trim(),
        p_kind: input.kind,
        p_location_name: input.locationName.trim(),
        p_address: input.address.trim(),
        p_latitude: input.latitude,
        p_longitude: input.longitude,
        p_capacity: input.capacity,
        p_notes: input.notes.trim(),
        p_starts: dates.map((d) => d.startsAt),
        p_ends: dates.some((d) => d.endsAt) ? dates.map((d) => d.endsAt) : null,
      });
      if (error) throw error;
      let created = (data as EventRow[]).map(toEvent);
      // These are set separately so create_event_series keeps its signature for older builds.
      if (input.answerDays && created[0]) {
        const { error: daysError } = await client.rpc('set_event_answer_days', { p_event: created[0].id, p_days: input.answerDays, p_following: true });
        if (daysError) throw daysError;
        created = created.map((e) => ({ ...e, answerDays: input.answerDays ?? null }));
      }
      if (input.assumeGoing && created[0]) {
        const { error: assumeError } = await client.rpc('set_event_assume_going', { p_event: created[0].id, p_on: true, p_following: true });
        if (assumeError) throw assumeError;
        created = created.map((e) => ({ ...e, assumeGoing: true }));
      }
      return created;
    },
    async update(eventId, input, following) {
      const { data, error } = await client.rpc('update_event', {
        p_event_id: eventId,
        p_title: input.title.trim(),
        p_kind: input.kind,
        p_starts_at: input.startsAt,
        p_ends_at: input.endsAt,
        p_location_name: input.locationName.trim(),
        p_address: input.address.trim(),
        p_latitude: input.latitude,
        p_longitude: input.longitude,
        p_capacity: input.capacity,
        p_notes: input.notes.trim(),
        p_following: following,
      });
      if (error) throw error;
      let changed = (data as EventRow[]).map(toEvent);
      if (input.answerDays !== undefined) {
        const { error: daysError } = await client.rpc('set_event_answer_days', { p_event: eventId, p_days: input.answerDays, p_following: following });
        if (daysError) throw daysError;
        changed = changed.map((e) => ({ ...e, answerDays: input.answerDays ?? null }));
      }
      if (input.assumeGoing !== undefined) {
        const { error: assumeError } = await client.rpc('set_event_assume_going', { p_event: eventId, p_on: input.assumeGoing, p_following: following });
        if (assumeError) throw assumeError;
        changed = changed.map((e) => ({ ...e, assumeGoing: input.assumeGoing ?? false }));
      }
      return changed;
    },
    async remove(eventId, following) {
      const { error } = await client.rpc('delete_event', { p_event_id: eventId, p_following: following });
      if (error) throw error;
    },
    async setResult(eventId, input) {
      const { error } = await client
        .from('events')
        .update({ opponent: input.opponent.trim(), score_us: input.scoreUs, score_them: input.scoreThem })
        .eq('id', eventId);
      if (error) throw error;
    },
    async respond(input, user) {
      const { error } = await client.rpc('respond_to_event', {
        p_event_id: input.eventId,
        p_response: input.response,
        p_guest_count: input.guestCount,
        p_notes: input.notes.trim(),
      });
      if (error) throw error;
      const responses = await loadResponses([input.eventId]);
      const mine = responses.find((r) => r.userId === user.id);
      if (!mine) throw new Error('Response was not saved.');
      return { response: mine, responses };
    },
  };
}

const repository: EventsRepository = supabase ? createSupabaseRepository(supabase) : createMockRepository();

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function EventsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useSession();
  const { getMembers } = useGroups();
  const [events, setEvents] = useState<Event[]>([]);
  const [responses, setResponses] = useState<EventResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const snapshot = await repository.loadUpcoming(user);
      setEvents(snapshot.events);
      setResponses(snapshot.responses);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the schedule.');
    } finally {
      setIsLoading(false);
      setLoadedUserId(user.id);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Pick up other managers' changes (and keep reminders in step) when the app returns to the
  // front, e.g. after tapping a "Changed" notification. At most once a minute.
  useEffect(() => {
    let last = Date.now();
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || Date.now() - last < 60_000) return;
      last = Date.now();
      void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const summarize = useCallback(
    (event: Event): EventSummary => {
      const rs = responses.filter((r) => r.eventId === event.id);
      const goingCount = attendeeCount(rs);
      const myResponse = rs.find((r) => r.userId === user.id) ?? null;
      const assumed = event.assumeGoing ? assumedMembers(getMembers(event.groupId), rs) : [];
      return {
        ...event,
        goingCount,
        assumedCount: assumed.length,
        myAssumed: event.assumeGoing && !myResponse,
        waitlistCount: rs.filter((r) => r.waitlisted).length,
        myResponse,
        isFull: event.capacity !== null && goingCount >= event.capacity,
      };
    },
    [responses, user.id, getMembers],
  );

  const allSummaries = useMemo(
    () => events.map(summarize).sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    [events, summarize],
  );
  // Recomputed with the cache; an event that ends while the app is open leaves on the next change.
  const summaries = useMemo(() => {
    const cutoff = Date.now() - UPCOMING_GRACE_MS;
    return allSummaries.filter((e) => new Date(e.startsAt).getTime() >= cutoff);
  }, [allSummaries]);

  // Includes the last 30 days, so a finished game can still be opened.
  const getEvent = useCallback((id: string) => allSummaries.find((e) => e.id === id), [allSummaries]);

  const getResponses = useCallback(
    (eventId: string) =>
      responses
        .filter((r) => r.eventId === eventId)
        .sort((a, b) => a.respondedAt.localeCompare(b.respondedAt)),
    [responses],
  );

  const createEvent = useCallback(
    async (input: CreateEventInput) => {
      const created = await repository.create(input, user);
      setEvents((prev) => [...prev, ...created]);
      return created[0];
    },
    [user],
  );

  const updateEvent = useCallback(async (eventId: string, input: UpdateEventInput, following: boolean) => {
    const changed = await repository.update(eventId, input, following);
    const byId = new Map(changed.map((e) => [e.id, e]));
    setEvents((prev) => prev.map((e) => byId.get(e.id) ?? e));
  }, []);

  const deleteEvent = useCallback(async (eventId: string, following: boolean) => {
    await repository.remove(eventId, following);
    setEvents((prev) => {
      const target = prev.find((e) => e.id === eventId);
      return target ? prev.filter((e) => !isRemoved(e, target, following)) : prev;
    });
  }, []);

  const setResult = useCallback(async (eventId: string, input: GameResultInput) => {
    await repository.setResult(eventId, input);
    setEvents((prev) => prev.map((e) => (e.id === eventId ? withResult(e, input) : e)));
  }, []);

  const respond = useCallback(
    async (input: RespondInput) => {
      const result = await repository.respond(input, user);
      setResponses((prev) => [...prev.filter((r) => r.eventId !== input.eventId), ...result.responses]);
      return result.response;
    },
    [user],
  );

  const value = useMemo<EventsContextValue>(
    () => ({ events: summaries, isLoading, loadedUserId, error, refresh, getEvent, getResponses, createEvent, updateEvent, deleteEvent, setResult, respond }),
    [summaries, isLoading, loadedUserId, error, refresh, getEvent, getResponses, createEvent, updateEvent, deleteEvent, setResult, respond],
  );

  return <EventsContext.Provider value={value}>{children}</EventsContext.Provider>;
}

export function useEvents(): EventsContextValue {
  const ctx = useContext(EventsContext);
  if (!ctx) throw new Error('useEvents must be used within EventsProvider');
  return ctx;
}
