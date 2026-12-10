import type { LogEntry, LogStatus } from '@/lib/adminMessages';
import { EVENT_LABEL } from '@/lib/notificationTypes';

/** Rows for Admin → Notifications → Log (docs/notification-controls-design.md). */

const channelLabel = (c: 'push' | 'email') => (c === 'push' ? 'Push' : 'Email');
const MODERATION_EVENTS = new Set(['report_filed', 'appeal_filed']);

/** One table row: a single notice, or a whole broadcast with totals. */
export interface LogRow {
  key: string;
  createdAt: string;
  type: string;
  to: string;
  said: string;
  result: string;
  channels: Set<'push' | 'email'>;
  statuses: Set<LogStatus>;
}

const resultText = (status: LogStatus, error: string | null) =>
  status === 'sent' ? 'Delivered to provider' : status === 'paused' ? 'Paused (not sent)' : `Failed${error ? `: ${error}` : ''}`;

function saidText(r: LogEntry): string {
  if (!r.title && !r.body) return '';
  if (r.event === 'message') return `${r.title ?? 'Chat message'} · message text isn't kept`;
  return r.body ? `${r.title ?? ''} — ${r.body}` : (r.title ?? '');
}

/** Groups broadcast rows into one per broadcast; everything else stays one row per notice. */
export function toLogRows(entries: LogEntry[]): LogRow[] {
  const rows: LogRow[] = [];
  const broadcasts = new Map<string, LogEntry[]>();
  for (const e of entries) {
    if (e.broadcastId) {
      const list = broadcasts.get(e.broadcastId);
      if (list) list.push(e);
      else {
        broadcasts.set(e.broadcastId, [e]);
        rows.push({ key: `b:${e.broadcastId}`, createdAt: e.createdAt, type: '', to: '', said: '', result: '', channels: new Set(), statuses: new Set() });
      }
      continue;
    }
    rows.push({
      key: String(e.id),
      createdAt: e.createdAt,
      type: `${EVENT_LABEL[e.event] ?? e.event} · ${channelLabel(e.channel)}`,
      to: e.userName ? `${e.userName}${e.groupName ? ` · ${e.groupName}` : ''}` : MODERATION_EVENTS.has(e.event) ? 'Moderation inbox' : (e.groupName ?? '—'),
      said: saidText(e),
      result: resultText(e.status, e.error),
      channels: new Set([e.channel]),
      statuses: new Set([e.status]),
    });
  }
  for (const row of rows) {
    if (!row.key.startsWith('b:')) continue;
    const list = broadcasts.get(row.key.slice(2)) ?? [];
    const first = list[list.length - 1] ?? list[0];
    const people = new Set(list.map((e) => e.userId ?? e.id)).size;
    const n = (s: LogStatus) => list.filter((e) => e.status === s).length;
    row.channels = new Set(list.map((e) => e.channel));
    row.statuses = new Set(list.map((e) => e.status));
    row.createdAt = first.createdAt;
    row.type = `${EVENT_LABEL[first.event] ?? first.event} · ${[...row.channels].map(channelLabel).join(' + ')}`;
    row.to = `${people} ${people === 1 ? 'person' : 'people'}`;
    row.said = saidText(first);
    row.result = [`${n('sent')} sent`, n('failed') ? `${n('failed')} failed` : '', n('paused') ? `${n('paused')} paused` : ''].filter(Boolean).join(' · ');
  }
  return rows;
}

