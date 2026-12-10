import type { LogEntry } from '@/lib/adminMessages';
import { toLogRows } from '@/lib/notificationLog';
import { EVENT_LABEL, NOTIFICATION_GROUPS, isPaused, switchKeyFor } from '@/lib/notificationTypes';

const type = (key: string) => NOTIFICATION_GROUPS.flatMap((g) => g.types).find((t) => t.key === key)!;

const entry = (over: Partial<LogEntry>): LogEntry => ({
  id: 1,
  createdAt: '2026-12-10T12:00:00Z',
  event: 'event_created',
  channel: 'push',
  status: 'sent',
  error: null,
  title: 'New game · Hawks',
  body: 'Scrimmage',
  userId: 'u1',
  userName: 'Pat',
  groupId: 'g1',
  groupName: 'Hawks',
  broadcastId: null,
  ...over,
});

describe('notification switches', () => {
  it('pauses a type by its own switch or the master switch', () => {
    expect(isPaused({ event_created: { push: false, email: true } }, type('event_created'), 'push')).toBe(true);
    expect(isPaused({ event_created: { push: false, email: true } }, type('event_created'), 'email')).toBe(false);
    expect(isPaused({ all: { push: true, email: false } }, type('announcement'), 'email')).toBe(true);
  });

  it('never pauses safety notices or channels a type does not use', () => {
    const off = { all: { push: false, email: false }, sanction: { push: false, email: false } };
    expect(isPaused(off, type('sanction'), 'push')).toBe(false);
    expect(isPaused(off, type('report_resolved'), 'email')).toBe(false);
    expect(isPaused(off, type('message'), 'email')).toBe(false);
  });

  it('maps broadcast log events to the broadcast switch, except tests', () => {
    expect(switchKeyFor('broadcast_promotion')).toBe('broadcast');
    expect(switchKeyFor('broadcast_test')).toBe('broadcast_test');
    expect(switchKeyFor('message')).toBe('message');
  });

  it('has a label for every type the notify function sends', () => {
    for (const e of ['message', 'event_remind', 'event_cancelled', 'join_request', 'join_approved', 'join_declined', 'broadcast_test']) {
      expect(EVENT_LABEL[e]).toBeTruthy();
    }
  });
});

describe('notification log rows', () => {
  it('shows names, team and what it said', () => {
    const [row] = toLogRows([entry({})]);
    expect(row.to).toBe('Pat · Hawks');
    expect(row.said).toBe('New game · Hawks — Scrimmage');
    expect(row.type).toBe('New event · Push');
  });

  it('never shows chat text', () => {
    const [row] = toLogRows([entry({ event: 'message', title: 'Chat message from Sam', body: null })]);
    expect(row.said).toBe("Chat message from Sam · message text isn't kept");
  });

  it('labels the moderation inbox and paused rows', () => {
    const [row] = toLogRows([entry({ event: 'report_filed', channel: 'email', userId: null, userName: null, groupName: null, status: 'paused' })]);
    expect(row.to).toBe('Moderation inbox');
    expect(row.result).toBe('Paused (not sent)');
  });

  it('folds a broadcast into one row with totals', () => {
    const rows = toLogRows([
      entry({ id: 3, event: 'broadcast_announcement', broadcastId: 'b1', userId: 'u3', status: 'failed', groupName: null }),
      entry({ id: 2, event: 'broadcast_announcement', broadcastId: 'b1', userId: 'u2', channel: 'email', groupName: null }),
      entry({ id: 1, event: 'broadcast_announcement', broadcastId: 'b1', userId: 'u1', groupName: null }),
      entry({ id: 4 }),
    ]);
    expect(rows).toHaveLength(2);
    const b = rows[0];
    expect(b.to).toBe('3 people');
    expect(b.result).toBe('2 sent · 1 failed');
    expect(b.type).toBe('Broadcast: announcement · Push + Email');
    expect(b.statuses.has('failed')).toBe(true);
  });
});
