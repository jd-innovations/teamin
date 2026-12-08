import type { EventResponse } from '@/lib/mock/events';
import type { GroupMember } from '@/lib/mock/groups';

/**
 * Team members with no answer for an event: the roster minus everyone who answered (a waitlisted "Going" counts as an
 * answer). Keeps the roster's order (admins, co-managers, members, by join date). Only organizers see the names;
 * members see the count, so nobody is named as silent in front of the team.
 */
export function unansweredMembers(members: GroupMember[], responses: EventResponse[]): GroupMember[] {
  const answered = new Set(responses.map((r) => r.userId));
  return members.filter((m) => !answered.has(m.userId));
}

/** "1 person hasn't answered yet." / "5 people haven't answered yet." */
export function unansweredCountText(count: number): string {
  return count === 1 ? '1 person hasn’t answered yet.' : `${count} people haven’t answered yet.`;
}

/** Organizers can remind people once per event per day (remind_unanswered). */
export const REMIND_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** "Remind 1 person" / "Remind 4 people". */
export function remindButtonText(count: number): string {
  return count === 1 ? 'Remind 1 person' : `Remind ${count} people`;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "today", "yesterday" or "Mon, Dec 7", for the reminded line. */
function dayWord(at: Date, now: Date): string {
  const days = Math.round((startOfDay(now) - startOfDay(at)) / 86_400_000);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days === -1) return 'tomorrow';
  return `on ${at.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}`;
}

const timeText = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/**
 * Whether an organizer can send a reminder now, and the lines to show while they can't:
 * "Reminded today at 4:12 PM" (or "Reminded automatically …") / "You can remind again tomorrow at 4:12 PM."
 */
export function reminderState(
  lastSentAt: string | null | undefined,
  now: Date = new Date(),
  automatic = false,
): { canRemind: true } | { canRemind: false; sentText: string; againText: string } {
  if (!lastSentAt) return { canRemind: true };
  const sent = new Date(lastSentAt);
  const next = new Date(sent.getTime() + REMIND_INTERVAL_MS);
  if (Number.isNaN(sent.getTime()) || next.getTime() <= now.getTime()) return { canRemind: true };
  return {
    canRemind: false,
    sentText: `${automatic ? 'Reminded automatically' : 'Reminded'} ${dayWord(sent, now)} at ${timeText(sent)}`,
    againText: `You can remind again ${dayWord(next, now)} at ${timeText(next)}.`,
  };
}
