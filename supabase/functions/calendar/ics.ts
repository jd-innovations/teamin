// Builds an iCalendar (RFC 5545) feed. No dependencies, so the app's Jest tests can import it.

export interface IcsEvent {
  id: string;
  title: string;
  groupName: string;
  kind: string;
  startsAt: string;
  endsAt: string | null;
  locationName: string;
  address: string;
  notes: string;
  latitude: number | null;
  longitude: number | null;
}

/** Escapes a TEXT value: backslash, semicolon, comma, and newlines (CR dropped). */
export function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
}

/** 20260314T180000Z */
export function formatUtc(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** Folds a content line to 75 octets per line (continuation lines start with a space). */
export function foldLine(line: string): string {
  const bytes = new TextEncoder();
  if (bytes.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const ch of line) {
    const n = bytes.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74; // continuation lines lose one octet to the space
    if (size + n > limit) {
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

const KIND_LABEL: Record<string, string> = { game: 'Game', practice: 'Practice', social: 'Social' };

export function buildCalendar(events: IcsEvent[], now: Date = new Date()): string {
  const stamp = formatUtc(now.toISOString());
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Team Joined//Schedule//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Team Joined',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];
  for (const e of events) {
    const end = e.endsAt ?? new Date(new Date(e.startsAt).getTime() + 3_600_000).toISOString();
    const location = [e.locationName, e.address].map((s) => s.trim()).filter(Boolean).join(', ');
    const description = [`${KIND_LABEL[e.kind] ?? 'Event'} · ${e.groupName}`, e.notes.trim()].filter(Boolean).join('\n\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@teamjoined`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${formatUtc(e.startsAt)}`,
      `DTEND:${formatUtc(end)}`,
      `SUMMARY:${escapeText(`${e.title} (${e.groupName})`)}`,
    );
    if (location) lines.push(`LOCATION:${escapeText(location)}`);
    if (e.latitude !== null && e.longitude !== null && Number.isFinite(e.latitude) && Number.isFinite(e.longitude)) {
      lines.push(`GEO:${e.latitude.toFixed(6)};${e.longitude.toFixed(6)}`);
    }
    lines.push(`DESCRIPTION:${escapeText(description)}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
