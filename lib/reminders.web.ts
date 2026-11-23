import { storage } from '@/lib/storage';

/**
 * Web implementation. Web push is deferred per the PRD, so on web a reminder
 * is only a remembered preference: the toggle persists and will be honored by
 * the push system once it exists. `supported` lets the UI say so.
 */

export const REMINDER_LEAD_MINUTES = 60;
const STORAGE_KEY = 'tj.reminders';

async function readSet(): Promise<Set<string>> {
  try {
    const raw = await storage.getItem(STORAGE_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

async function writeSet(set: Set<string>): Promise<void> {
  await storage.setItem(STORAGE_KEY, JSON.stringify([...set]));
}

export const reminders = {
  supported: false,

  async isSet(eventId: string): Promise<boolean> {
    return (await readSet()).has(eventId);
  },

  async set(eventId: string, _title: string, startsAt: string): Promise<boolean> {
    if (new Date(startsAt).getTime() - REMINDER_LEAD_MINUTES * 60_000 <= Date.now()) return false;
    const set = await readSet();
    set.add(eventId);
    await writeSet(set);
    return true;
  },

  async clear(eventId: string): Promise<void> {
    const set = await readSet();
    set.delete(eventId);
    await writeSet(set);
  },

  /** Nothing is scheduled on web, so there's nothing to re-time. */
  async sync(_lookup: (eventId: string) => { title: string; startsAt: string } | null | undefined): Promise<void> {},
};
