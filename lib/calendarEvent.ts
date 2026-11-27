/**
 * One event as a calendar entry ("Add to Calendar"; docs/team-tools-design.md). Pure functions, no
 * platform variants, so lib/addToCalendar.ios.ts and the web file can both import this.
 * The subscription feed (supabase/functions/calendar/ics.ts) builds its own file; the UID here
 * matches it (<id>@teamjoined), so the same event never shows up twice in one calendar.
 */
import { INVITE_ORIGIN } from './invite';

export interface CalendarDetails {
  id: string;
  title: string;
  start: Date;
  end: Date;
  location: string;
  notes: string;
  url: string;
}

const KIND_LABEL: Record<string, string> = { game: 'Game', practice: 'Practice', social: 'Social' };

export function calendarDetails(
  event: { id: string; title: string; kind: string; startsAt: string; endsAt: string | null; locationName: string; address: string; notes: string },
  groupName: string,
): CalendarDetails {
  const start = new Date(event.startsAt);
  const end = event.endsAt ? new Date(event.endsAt) : new Date(start.getTime() + 3_600_000);
  const url = `${INVITE_ORIGIN}/events/${encodeURIComponent(event.id)}`;
  const location = [event.locationName, event.address].map((s) => s.trim()).filter(Boolean).join(', ');
  const notes = [`${KIND_LABEL[event.kind] ?? 'Event'} · ${groupName}`, event.notes.trim(), `Open in TeamIn: ${url}`].filter(Boolean).join('\n\n');
  return { id: event.id, title: `${event.title} (${groupName})`, start, end, location, notes, url };
}

/** RFC 5545 TEXT escaping: backslash, semicolon, comma, newlines; control characters dropped. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
}

/** 20260314T180000Z */
export function icsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** Folds a line to 75 octets (continuation lines start with a space). */
function fold(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const ch of line) {
    const n = encoder.encode(ch).length;
    if (size + n > (parts.length === 0 ? 75 : 74)) {
      parts.push(current);
      current = '';
      size = 0;
    }
    current += ch;
    size += n;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

/** A one-event .ics file (no calendar name or refresh, so apps import it instead of subscribing). */
export function singleEventIcs(d: CalendarDetails, now: Date = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TeamIn//Event//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${d.id}@teamjoined`,
    `DTSTAMP:${icsUtc(now)}`,
    `DTSTART:${icsUtc(d.start)}`,
    `DTEND:${icsUtc(d.end)}`,
    `SUMMARY:${escapeIcsText(d.title)}`,
    ...(d.location ? [`LOCATION:${escapeIcsText(d.location)}`] : []),
    `DESCRIPTION:${escapeIcsText(d.notes)}`,
    `URL:${d.url}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** Google Calendar's "create event" page, prefilled. */
export function googleCalendarUrl(d: CalendarDetails): string {
  const params = [
    ['action', 'TEMPLATE'],
    ['text', d.title],
    ['dates', `${icsUtc(d.start)}/${icsUtc(d.end)}`],
    ['details', d.notes],
    ['location', d.location],
  ];
  return `https://calendar.google.com/calendar/render?${params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}

/** A safe file name for the download: "Practice vs Hawks.ics". */
export function icsFileName(title: string): string {
  const base = title.replace(/[^\p{L}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  return `${base || 'event'}.ics`;
}
