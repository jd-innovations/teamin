import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { MOCK_EVENTS, MOCK_RESPONSES, type Event, type EventKind, type EventResponse, type EventResponseChoice } from '@/lib/mock/events';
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
  waitlistCount: number;
  myResponse: EventResponse | null;
  isFull: boolean;
}

interface EventsContextValue {
  events: EventSummary[];
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  getEvent: (id: string) => EventSummary | undefined;
  getResponses: (eventId: string) => EventResponse[];
  createEvent: (input: CreateEventInput) => Promise<Event>;
  respond: (input: RespondInput) => Promise<EventResponse>;
}

const EventsContext = createContext<EventsContextValue | null>(null);

interface Snapshot {
  events: Event[];
  responses: EventResponse[];
}

interface EventsRepository {
  loadUpcoming(user: SessionUser): Promise<Snapshot>;
  create(input: CreateEventInput, user: SessionUser): Promise<Event>;
  respond(input: RespondInput, user: SessionUser): Promise<{ response: EventResponse; responses: EventResponse[] }>;
}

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
      const event: Event = {
        ...input,
        id: `e-${Date.now().toString(36)}`,
        title: input.title.trim(),
        locationName: input.locationName.trim(),
        address: input.address.trim(),
        notes: input.notes.trim(),
        createdBy: user.id,
        createdAt: new Date().toISOString(),
      };
      events = [...events, event];
      return event;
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
      const since = new Date(Date.now() - 3_600_000).toISOString();
      const { data, error } = await client.from('events').select('*').gte('starts_at', since).order('starts_at');
      if (error) throw error;
      const events = (data as EventRow[]).map(toEvent);
      return { events, responses: await loadResponses(events.map((e) => e.id)) };
    },
    async create(input, user) {
      const { data, error } = await client
        .from('events')
        .insert({
          group_id: input.groupId,
          title: input.title.trim(),
          kind: input.kind,
          starts_at: input.startsAt,
          ends_at: input.endsAt,
          location_name: input.locationName.trim(),
          address: input.address.trim(),
          latitude: input.latitude,
          longitude: input.longitude,
          capacity: input.capacity,
          notes: input.notes.trim(),
          created_by: user.id,
        })
        .select('*')
        .single();
      if (error) throw error;
      return toEvent(data as EventRow);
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
  const [events, setEvents] = useState<Event[]>([]);
  const [responses, setResponses] = useState<EventResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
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
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const summarize = useCallback(
    (event: Event): EventSummary => {
      const rs = responses.filter((r) => r.eventId === event.id);
      const goingCount = attendeeCount(rs);
      return {
        ...event,
        goingCount,
        waitlistCount: rs.filter((r) => r.waitlisted).length,
        myResponse: rs.find((r) => r.userId === user.id) ?? null,
        isFull: event.capacity !== null && goingCount >= event.capacity,
      };
    },
    [responses, user.id],
  );

  const summaries = useMemo(
    () => events.map(summarize).sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    [events, summarize],
  );

  const getEvent = useCallback((id: string) => summaries.find((e) => e.id === id), [summaries]);

  const getResponses = useCallback(
    (eventId: string) =>
      responses
        .filter((r) => r.eventId === eventId)
        .sort((a, b) => a.respondedAt.localeCompare(b.respondedAt)),
    [responses],
  );

  const createEvent = useCallback(
    async (input: CreateEventInput) => {
      const event = await repository.create(input, user);
      setEvents((prev) => [...prev, event]);
      return event;
    },
    [user],
  );

  const respond = useCallback(
    async (input: RespondInput) => {
      const result = await repository.respond(input, user);
      setResponses((prev) => [...prev.filter((r) => r.eventId !== input.eventId), ...result.responses]);
      return result.response;
    },
    [user],
  );

  const value = useMemo<EventsContextValue>(
    () => ({ events: summaries, isLoading, error, refresh, getEvent, getResponses, createEvent, respond }),
    [summaries, isLoading, error, refresh, getEvent, getResponses, createEvent, respond],
  );

  return <EventsContext.Provider value={value}>{children}</EventsContext.Provider>;
}

export function useEvents(): EventsContextValue {
  const ctx = useContext(EventsContext);
  if (!ctx) throw new Error('useEvents must be used within EventsProvider');
  return ctx;
}
