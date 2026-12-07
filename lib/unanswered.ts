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
