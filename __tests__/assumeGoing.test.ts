import { assumedMembers, goingText } from '@/lib/assumeGoing';
import type { EventResponse } from '@/lib/mock/events';
import type { GroupMember } from '@/lib/mock/groups';

const member = (userId: string): GroupMember =>
  ({ groupId: 'g', userId, role: 'member', joinedAt: '2026-01-01T00:00:00Z', displayName: userId, avatarUrl: null }) as GroupMember;
const answer = (userId: string): EventResponse => ({
  eventId: 'e',
  userId,
  displayName: userId,
  response: 'no',
  guestCount: 0,
  notes: '',
  waitlisted: false,
  respondedAt: '2026-01-01T00:00:00Z',
});

describe('assume going', () => {
  it('lists members with no answer, in roster order', () => {
    const roster = ['a', 'b', 'c', 'd'].map(member);
    expect(assumedMembers(roster, [answer('b'), answer('d')]).map((m) => m.userId)).toEqual(['a', 'c']);
    expect(assumedMembers(roster, [])).toHaveLength(4);
  });

  it('counts assumed people in the going text', () => {
    expect(goingText(8, 0, null)).toBe('8 going');
    expect(goingText(8, 4, null)).toBe('12 going (4 assumed)');
  });

  it('keeps assumed people apart from capacity', () => {
    expect(goingText(8, 0, 10)).toBe('8 of 10 spots filled');
    expect(goingText(8, 4, 10)).toBe('8 of 10 spots filled · 4 more assumed');
    expect(goingText(8, 4, 10, 'short')).toBe('8/10 going · 4 more assumed');
  });
});
