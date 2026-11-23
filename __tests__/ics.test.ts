import { buildCalendar, escapeText, foldLine, formatUtc, type IcsEvent } from '../supabase/functions/calendar/ics';

const base: IcsEvent = {
  id: 'e1',
  title: 'Practice',
  groupName: 'Riverside Hawks',
  kind: 'practice',
  startsAt: '2026-03-14T23:00:00.000Z',
  endsAt: null,
  locationName: 'Riverside Park',
  address: '',
  notes: '',
  latitude: null,
  longitude: null,
};

describe('escapeText', () => {
  it('escapes the characters RFC 5545 reserves', () => {
    expect(escapeText('a,b;c\\d')).toBe('a\\,b\\;c\\\\d');
    expect(escapeText('line one\r\nline two\nthree')).toBe('line one\\nline two\\nthree');
  });

  it('cannot inject new calendar properties through a title', () => {
    const ics = buildCalendar([{ ...base, title: 'Game\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nSUMMARY:Fake' }]);
    expect(ics.match(/^BEGIN:VEVENT/gm)).toHaveLength(1);
    expect(ics.match(/^SUMMARY:/gm)).toHaveLength(1);
  });

  it('drops control characters', () => {
    expect(escapeText('a\u0000b\u0007c')).toBe('abc');
  });
});

describe('formatUtc', () => {
  it('formats as basic UTC date-time', () => {
    expect(formatUtc('2026-03-14T23:05:09.123Z')).toBe('20260314T230509Z');
  });
});

describe('foldLine', () => {
  it('leaves short lines alone and folds long ones at 75 octets', () => {
    expect(foldLine('SUMMARY:short')).toBe('SUMMARY:short');
    const folded = foldLine(`DESCRIPTION:${'x'.repeat(200)}`);
    for (const part of folded.split('\r\n')) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.split('\r\n').slice(1).every((p) => p.startsWith(' '))).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe(`DESCRIPTION:${'x'.repeat(200)}`);
  });

  it('never splits a multi-byte character', () => {
    const folded = foldLine(`SUMMARY:${'é'.repeat(60)}`);
    expect(folded.replace(/\r\n /g, '')).toBe(`SUMMARY:${'é'.repeat(60)}`);
  });
});

describe('buildCalendar', () => {
  it('builds a valid feed with one event per row', () => {
    const ics = buildCalendar(
      [base, { ...base, id: 'e2', kind: 'game', endsAt: '2026-03-15T01:00:00.000Z', address: '1 Main St, Austin', latitude: 30.25, longitude: -97.75 }],
      new Date('2026-03-01T00:00:00Z'),
    );
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('UID:e1@teamjoined');
    expect(ics).toContain('DTSTART:20260314T230000Z');
    expect(ics).toContain('DTEND:20260315T000000Z'); // default one hour
    expect(ics).toContain('DTEND:20260315T010000Z');
    expect(ics).toContain('LOCATION:Riverside Park\\, 1 Main St\\, Austin');
    expect(ics).toContain('GEO:30.250000;-97.750000');
    expect(ics).toContain('SUMMARY:Practice (Riverside Hawks)');
    expect(ics.split('\r\n').every((l) => !l.includes('\n'))).toBe(true);
  });

  it('is a valid empty calendar with no events', () => {
    const ics = buildCalendar([]);
    expect(ics).not.toContain('BEGIN:VEVENT');
    expect(ics).toContain('X-WR-CALNAME:Team Joined');
  });
});
