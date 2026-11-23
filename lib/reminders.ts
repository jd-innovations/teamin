import * as Notifications from 'expo-notifications';

import { storage } from '@/lib/storage';

/**
 * Event reminders, native implementation: a local notification scheduled
 * on-device. Phase 7 moves these to server-driven push where appropriate.
 * The stored map of eventId → notificationId lets us cancel later.
 * Web uses reminders.web.ts (preference only, no scheduling).
 */

export const REMINDER_LEAD_MINUTES = 60;
const STORAGE_KEY = 'tj.reminders';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/** Notification id plus the start time it was scheduled for (older entries are a bare id). */
type Entry = { id: string; startsAt: string | null };

async function readMap(): Promise<Record<string, Entry>> {
  try {
    const raw = await storage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string | Entry>) : {};
    return Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, typeof v === 'string' ? { id: v, startsAt: null } : v]));
  } catch {
    return {};
  }
}

async function writeMap(map: Record<string, Entry>): Promise<void> {
  await storage.setItem(STORAGE_KEY, JSON.stringify(map));
}

export const reminders = {
  /** Whether the platform can actually deliver a reminder. */
  supported: true,

  async isSet(eventId: string): Promise<boolean> {
    return Boolean((await readMap())[eventId]);
  },

  async set(eventId: string, title: string, startsAt: string): Promise<boolean> {
    const fireAt = new Date(new Date(startsAt).getTime() - REMINDER_LEAD_MINUTES * 60_000);
    if (fireAt.getTime() <= Date.now()) return false;

    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== 'granted') return false;

    const map = await readMap();
    if (map[eventId]) await Notifications.cancelScheduledNotificationAsync(map[eventId].id).catch(() => undefined);

    const id = await Notifications.scheduleNotificationAsync({
      content: { title, body: `Starts in ${REMINDER_LEAD_MINUTES} minutes.`, data: { eventId } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: fireAt },
    });
    map[eventId] = { id, startsAt };
    await writeMap(map);
    return true;
  },

  async clear(eventId: string): Promise<void> {
    const map = await readMap();
    const entry = map[eventId];
    if (entry) await Notifications.cancelScheduledNotificationAsync(entry.id).catch(() => undefined);
    delete map[eventId];
    await writeMap(map);
  },

  /**
   * Re-times reminders whose event moved and drops ones whose event is gone. `lookup` returns the
   * event (undefined = not loaded yet, so leave it; null = deleted).
   */
  async sync(lookup: (eventId: string) => { title: string; startsAt: string } | null | undefined): Promise<void> {
    const map = await readMap();
    for (const [eventId, entry] of Object.entries(map)) {
      const event = lookup(eventId);
      if (event === undefined) continue;
      if (event === null) {
        await reminders.clear(eventId);
      } else if (entry.startsAt !== event.startsAt) {
        // set() replaces the old notification; it returns false (and we drop it) if it's now too late.
        if (!(await reminders.set(eventId, event.title, event.startsAt))) await reminders.clear(eventId);
      }
    }
  },
};
