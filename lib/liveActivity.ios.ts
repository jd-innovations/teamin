import { requireOptionalNativeModule } from 'expo';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { useEvents, type EventSummary } from '@/lib/events';
import { useGroups } from '@/lib/groups';
import { storage } from '@/lib/storage';
import type { NextEventProps } from '@/widgets/NextEventActivity';

import type { LiveActivityState } from './liveActivity';

/**
 * Live Activity for the user's next event (docs: CLAUDE.md, "Live Activities notes").
 *
 * The widget extension only exists in builds made after expo-widgets was added (version 1.0.2);
 * older builds lack the ExpoWidgets native module, so everything here turns into a no-op there.
 * One activity at a time. It is started either by the user ("Show on Lock Screen") or
 * automatically for the next event they said Going to, in the AUTO_WINDOW before it starts.
 * The countdown ticks on the device, so the app only starts, relabels and ends the activity.
 */

export const LIVE_ACTIVITY_WINDOW_MS = 8 * 3_600_000; // iOS keeps an activity active for up to 8 hours
const AUTO_WINDOW_MS = 4 * 3_600_000;
const END_AFTER_START_MS = 2 * 3_600_000;
const CURRENT_KEY = 'tj.liveActivity';
const AUTO_KEY = 'tj.liveActivityAuto';

type Factory = typeof import('@/widgets/NextEventActivity').default;
type Activity = ReturnType<Factory['start']>;

const factory: Factory | null = requireOptionalNativeModule('ExpoWidgets') ? require('@/widgets/NextEventActivity').default : null;

interface Current {
  activityId: string;
  eventId: string;
  manual: boolean;
  rsvp: string;
}

let current: Current | null = null;
let autoEnabled = true;
let loaded = false;
let queue: Promise<void> = Promise.resolve();
let snapshot: LiveActivityState = { supported: factory !== null, eventId: null, autoEnabled: true };
const listeners = new Set<() => void>();

function publish() {
  snapshot = { supported: factory !== null, eventId: current?.eventId ?? null, autoEnabled };
  listeners.forEach((l) => l());
}

async function persist() {
  await storage.setItem(CURRENT_KEY, current ? JSON.stringify(current) : '');
}

function findActivity(id: string): Activity | undefined {
  try {
    return factory?.getInstances().find((a) => a.getId() === id);
  } catch {
    return undefined;
  }
}

async function load() {
  if (loaded) return;
  loaded = true;
  const [saved, auto] = await Promise.all([storage.getItem(CURRENT_KEY), storage.getItem(AUTO_KEY)]);
  autoEnabled = auto !== 'false';
  try {
    current = saved ? (JSON.parse(saved) as Current) : null;
  } catch {
    current = null;
  }
  // The user may have swiped it away, or iOS ended it, while the app was closed.
  if (current && !findActivity(current.activityId)) current = null;
  publish();
}

const KIND: Record<EventSummary['kind'], { label: string; symbol: NextEventProps['symbol'] }> = {
  practice: { label: 'Practice', symbol: 'figure.run' },
  game: { label: 'Game', symbol: 'sportscourt.fill' },
  social: { label: 'Social', symbol: 'person.3.fill' },
};

function rsvpLabel(event: EventSummary): string {
  const r = event.myResponse;
  // No answer on an event that counts everyone as going (Batch C).
  if (!r) return event.myAssumed ? 'Going' : '';
  if (r.waitlisted) return 'Waitlisted';
  return r.response === 'yes' ? 'Going' : r.response === 'maybe' ? 'Maybe' : 'Not going';
}

function propsFor(event: EventSummary, groupName: string): NextEventProps {
  return {
    title: event.title,
    subtitle: `${KIND[event.kind].label} · ${groupName}`,
    place: event.locationName,
    startsAt: new Date(event.startsAt).getTime(),
    symbol: KIND[event.kind].symbol,
    rsvp: rsvpLabel(event),
  };
}

async function endCurrent(policy: 'default' | 'immediate') {
  if (!current) return;
  const activity = findActivity(current.activityId);
  current = null;
  await persist();
  publish();
  try {
    await activity?.end(policy);
  } catch {
    // Already gone.
  }
}

async function start(event: EventSummary, groupName: string, manual: boolean) {
  if (!factory) return;
  await endCurrent('immediate');
  try {
    const activity = factory.start(propsFor(event, groupName), `teamjoined://events/${event.id}`, new Date(event.startsAt));
    current = { activityId: activity.getId(), eventId: event.id, manual, rsvp: rsvpLabel(event) };
  } catch {
    // Live Activities turned off for the app in Settings, or the system refused.
    current = null;
  }
  await persist();
  publish();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLiveActivity(): LiveActivityState & {
  showEvent: (eventId: string) => Promise<void>;
  hide: () => Promise<void>;
  setAutoEnabled: (enabled: boolean) => void;
} {
  const state = useSyncExternalStore(subscribe, () => snapshot);
  const { getEvent } = useEvents();
  const { getGroup } = useGroups();

  const showEvent = useCallback(
    async (eventId: string) => {
      const event = getEvent(eventId);
      if (!event) return;
      await load();
      const task = () => start(event, getGroup(event.groupId)?.name ?? 'Group', true);
      queue = queue.then(task, task);
      await queue;
    },
    [getEvent, getGroup],
  );

  const hide = useCallback(async () => {
    const task = () => endCurrent('immediate');
    queue = queue.then(task, task);
    await queue;
  }, []);

  const setAutoEnabled = useCallback((enabled: boolean) => {
    autoEnabled = enabled;
    void storage.setItem(AUTO_KEY, String(enabled));
    publish();
  }, []);

  return { ...state, showEvent, hide, setAutoEnabled };
}

/**
 * Keeps the activity in step with the schedule: relabels it when the RSVP changes, ends it after
 * the event (or when an automatic one is no longer Going), and starts one for the next Going event
 * in the hours before it. Runs when the schedule changes and when the app comes to the front.
 * Mounted once, in the root layout.
 */
export function useLiveActivitySync(): void {
  const { events, getEvent } = useEvents();
  const { getGroup } = useGroups();
  const state = useSyncExternalStore(subscribe, () => snapshot);

  const sync = useCallback(async () => {
    if (!factory) return;
    await load();
    const now = Date.now();

    if (current) {
      const event = getEvent(current.eventId);
      const over = !event || new Date(event.startsAt).getTime() + END_AFTER_START_MS < now;
      const droppedOut = !current.manual && event && rsvpLabel(event) !== 'Going';
      if (over || droppedOut) {
        // A finished event fades out normally; one you stopped going to disappears now.
        await endCurrent(over ? 'default' : 'immediate');
      } else if (event && rsvpLabel(event) !== current.rsvp) {
        const activity = findActivity(current.activityId);
        current = { ...current, rsvp: rsvpLabel(event) };
        await persist();
        try {
          await activity?.update(propsFor(event, getGroup(event.groupId)?.name ?? 'Group'), new Date(event.startsAt));
        } catch {
          // The activity ended on its own; the next sync clears it.
        }
      }
    }

    if (!current && autoEnabled) {
      const next = events.find((e) => {
        const t = new Date(e.startsAt).getTime();
        return t > now && t - now <= AUTO_WINDOW_MS && rsvpLabel(e) === 'Going';
      });
      if (next) await start(next, getGroup(next.groupId)?.name ?? 'Group', false);
    }
  }, [events, getEvent, getGroup]);

  // Runs one sync at a time, so two quick triggers can't start two activities.
  const run = useCallback(() => {
    queue = queue.then(sync, sync);
  }, [sync]);

  useEffect(() => {
    run();
  }, [run, state.autoEnabled]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') run();
    });
    return () => sub.remove();
  }, [run]);
}
