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

async function readMap(): Promise<Record<string, string>> {
  try {
    const raw = await storage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

async function writeMap(map: Record<string, string>): Promise<void> {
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
    if (map[eventId]) await Notifications.cancelScheduledNotificationAsync(map[eventId]).catch(() => undefined);

    const id = await Notifications.scheduleNotificationAsync({
      content: { title, body: `Starts in ${REMINDER_LEAD_MINUTES} minutes.`, data: { eventId } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: fireAt },
    });
    map[eventId] = id;
    await writeMap(map);
    return true;
  },

  async clear(eventId: string): Promise<void> {
    const map = await readMap();
    const id = map[eventId];
    if (id) await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
    delete map[eventId];
    await writeMap(map);
  },
};
