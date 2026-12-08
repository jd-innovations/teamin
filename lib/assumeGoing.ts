import type { EventResponse } from '@/lib/mock/events';
import type { GroupMember } from '@/lib/mock/groups';

/**
 * "Everyone's going unless they say no" (docs/flow-improvements-plan.md, Batch C). With `events.assume_going` on,
 * members with no answer count as going. They aren't reminded, and they don't take capacity spots: only real "Going"
 * answers fill an event, so the waitlist works as before.
 */

/** Roster members with no answer: the people counted as going. Keeps the roster order. */
export function assumedMembers(members: GroupMember[], responses: EventResponse[]): GroupMember[] {
  const answered = new Set(responses.map((r) => r.userId));
  return members.filter((m) => !answered.has(m.userId));
}

/**
 * The going count for cards and headers. "8 going", "12 going (4 assumed)", "8 of 10 spots filled · 4 more assumed".
 * With a capacity, assumed people are listed apart because they don't fill spots.
 */
export function goingText(going: number, assumed: number, capacity: number | null, style: 'long' | 'short' = 'long'): string {
  if (capacity !== null) {
    const filled = style === 'long' ? `${going} of ${capacity} spots filled` : `${going}/${capacity} going`;
    return assumed > 0 ? `${filled} · ${assumed} more assumed` : filled;
  }
  return assumed > 0 ? `${going + assumed} going (${assumed} assumed)` : `${going} going`;
}

/** What someone who hasn't answered sees above the picker. */
export const ASSUMED_PROMPT = 'You’re counted as going. Tap Can’t go if you can’t make it.';
