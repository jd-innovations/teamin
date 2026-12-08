import type { EventResponse } from '@/lib/mock/events';
import type { GroupMember } from '@/lib/mock/groups';
import { reminderState, remindButtonText, unansweredCountText, unansweredMembers } from '@/lib/unanswered';

const member = (userId: string, role: GroupMember['role'] = 'member'): GroupMember => ({
  groupId: 'g1',
  userId,
  displayName: `Person ${userId}`,
  role,
  joinedAt: '2026-11-01T00:00:00Z',
  avatarUrl: null,
});

const response = (userId: string, over: Partial<EventResponse> = {}): EventResponse => ({
  eventId: 'e1',
  userId,
  displayName: `Person ${userId}`,
  response: 'yes',
  guestCount: 0,
  notes: '',
  waitlisted: false,
  respondedAt: '2026-11-02T00:00:00Z',
  ...over,
});

describe('unansweredMembers', () => {
  it('lists the roster minus everyone who answered, in roster order', () => {
    const members = [member('a', 'admin'), member('b'), member('c'), member('d')];
    const responses = [response('b'), response('d', { response: 'no' })];
    expect(unansweredMembers(members, responses).map((m) => m.userId)).toEqual(['a', 'c']);
  });

  it('counts maybe and waitlisted answers as answered', () => {
    const members = [member('a'), member('b')];
    const responses = [response('a', { response: 'maybe' }), response('b', { waitlisted: true })];
    expect(unansweredMembers(members, responses)).toEqual([]);
  });

  it('ignores answers from people no longer on the roster', () => {
    expect(unansweredMembers([member('a')], [response('gone')]).map((m) => m.userId)).toEqual(['a']);
  });

  it('is everyone when nobody has answered', () => {
    expect(unansweredMembers([member('a'), member('b')], [])).toHaveLength(2);
  });
});

describe('unansweredCountText', () => {
  it('uses singular and plural', () => {
    expect(unansweredCountText(1)).toBe('1 person hasn’t answered yet.');
    expect(unansweredCountText(5)).toBe('5 people haven’t answered yet.');
  });
});

describe('remindButtonText', () => {
  it('says person or people', () => {
    expect(remindButtonText(1)).toBe('Remind 1 person');
    expect(remindButtonText(4)).toBe('Remind 4 people');
  });
});

describe('reminderState', () => {
  // Local times, so the day words don't depend on the machine's time zone.
  const sent = new Date(2026, 11, 7, 16, 12);

  it('allows a reminder when none was sent', () => {
    expect(reminderState(null)).toEqual({ canRemind: true });
    expect(reminderState(undefined)).toEqual({ canRemind: true });
  });

  it('locks for 24 hours, naming today and tomorrow', () => {
    const state = reminderState(sent.toISOString(), new Date(2026, 11, 7, 18, 0));
    expect(state.canRemind).toBe(false);
    if (state.canRemind) return;
    expect(state.sentText).toMatch(/^Reminded today at 4:12\sPM$/);
    expect(state.againText).toMatch(/^You can remind again tomorrow at 4:12\sPM\.$/);
  });

  it('says yesterday and today the next morning', () => {
    const state = reminderState(sent.toISOString(), new Date(2026, 11, 8, 9, 0));
    if (state.canRemind) throw new Error('expected locked');
    expect(state.sentText).toMatch(/^Reminded yesterday at/);
    expect(state.againText).toMatch(/^You can remind again today at/);
  });

  it('unlocks once 24 hours have passed', () => {
    expect(reminderState(sent.toISOString(), new Date(2026, 11, 8, 16, 12))).toEqual({ canRemind: true });
  });

  it('ignores a bad date', () => {
    expect(reminderState('not a date')).toEqual({ canRemind: true });
  });
});
