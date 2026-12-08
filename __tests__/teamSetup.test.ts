import { needsSetup, nextSetupStep, SETUP_WINDOW_MS, setupHint, setupSteps } from '@/lib/teamSetup';

jest.mock('@/lib/storage', () => ({ storage: { getItem: jest.fn(), setItem: jest.fn() } }));

const now = Date.parse('2026-12-07T20:00:00Z');
const base = { createdAt: '2026-12-06T20:00:00Z', memberCount: 1, hasEvent: false, canManage: true };

describe('setupSteps', () => {
  it('starts at 1 of 3 for a brand-new team', () => {
    const steps = setupSteps(base);
    expect(steps.map((s) => s.done)).toEqual([true, false, false]);
    expect(nextSetupStep(steps)?.key).toBe('invite');
    expect(setupHint(steps)).toBe('Next: invite people. Then add an event.');
  });

  it('counts the people who joined', () => {
    expect(setupSteps({ memberCount: 2, hasEvent: false })[1].detail).toBe('1 person joined');
    expect(setupSteps({ memberCount: 4, hasEvent: false })[1].detail).toBe('3 people joined');
  });

  it('counts a sent invite before anyone joins', () => {
    const steps = setupSteps({ memberCount: 1, hasEvent: false, inviteShared: true });
    expect(steps[1]).toMatchObject({ done: true, detail: 'Invite sent. Nobody has joined yet.' });
    expect(nextSetupStep(steps)?.key).toBe('event');
    expect(needsSetup({ ...base, inviteShared: true, hasEvent: true }, now)).toBe(false);
  });

  it('points at the event once people joined', () => {
    const steps = setupSteps({ memberCount: 3, hasEvent: false });
    expect(nextSetupStep(steps)?.key).toBe('event');
    expect(setupHint(steps)).toBe('Next: add an event.');
  });
});

describe('needsSetup', () => {
  it('shows for an organizer of a new team with something left', () => {
    expect(needsSetup(base, now)).toBe(true);
    expect(needsSetup({ ...base, memberCount: 5 }, now)).toBe(true);
    expect(needsSetup({ ...base, hasEvent: true }, now)).toBe(true);
  });

  it('hides when everything is done', () => {
    expect(needsSetup({ ...base, memberCount: 2, hasEvent: true }, now)).toBe(false);
  });

  it('never shows to members', () => {
    expect(needsSetup({ ...base, canManage: false }, now)).toBe(false);
  });

  it('only for teams created in the last 30 days', () => {
    const old = new Date(now - SETUP_WINDOW_MS - 1000).toISOString();
    expect(needsSetup({ ...base, createdAt: old }, now)).toBe(false);
    expect(needsSetup({ ...base, createdAt: 'bad' }, now)).toBe(false);
  });
});
