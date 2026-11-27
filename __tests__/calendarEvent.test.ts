import { calendarDetails, escapeIcsText, googleCalendarUrl, icsFileName, singleEventIcs } from '@/lib/calendarEvent';

const event = {
  id: 'abc-123',
  title: 'Practice; bring water, cones',
  kind: 'practice',
  startsAt: '2026-12-01T23:00:00.000Z',
  endsAt: null,
  locationName: 'Riverside Park',
  address: '1 Main St, Austin',
  notes: 'Line one\nLine two',
};

describe('calendarDetails', () => {
  it('fills title, a one-hour default end, location and a TeamIn link', () => {
    const d = calendarDetails(event, 'Hawks U12');
    expect(d.title).toBe('Practice; bring water, cones (Hawks U12)');
    expect(d.end.getTime() - d.start.getTime()).toBe(3_600_000);
    expect(d.location).toBe('Riverside Park, 1 Main St, Austin');
    expect(d.url).toBe('https://jointeamin.com/events/abc-123');
    expect(d.notes).toContain('Practice · Hawks U12');
  });
});

describe('singleEventIcs', () => {
  const ics = singleEventIcs(calendarDetails(event, 'Hawks U12'), new Date('2026-11-27T00:00:00Z'));

  it('is one event with the feed UID and no subscription headers', () => {
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain('UID:abc-123@teamjoined');
    expect(ics).toContain('DTSTART:20261201T230000Z');
    expect(ics).toContain('DTEND:20261202T000000Z');
    expect(ics).not.toContain('X-WR-CALNAME');
    expect(ics).not.toContain('REFRESH-INTERVAL');
    expect(ics.endsWith('\r\n')).toBe(true);
  });

  it('escapes text so event content cannot add calendar fields', () => {
    expect(ics).toContain('SUMMARY:Practice\\; bring water\\, cones (Hawks U12)');
    expect(escapeIcsText('a\r\nEND:VEVENT\nBEGIN:VEVENT')).toBe('a\\nEND:VEVENT\\nBEGIN:VEVENT');
    expect(ics.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
  });
});

describe('googleCalendarUrl and icsFileName', () => {
  it('encodes every field', () => {
    const url = googleCalendarUrl(calendarDetails(event, 'Hawks & Co'));
    expect(url.startsWith('https://calendar.google.com/calendar/render?action=TEMPLATE&text=')).toBe(true);
    expect(url).toContain('dates=20261201T230000Z%2F20261202T000000Z');
    expect(url).toContain('Hawks%20%26%20Co');
    expect(url).not.toMatch(/[\s\n]/);
  });

  it('makes a safe file name', () => {
    expect(icsFileName('Game vs. "Eagles" / <script>')).toBe('Game vs Eagles script.ics');
    expect(icsFileName('***')).toBe('event.ics');
  });
});

describe('addToCalendar on iOS without the native module (builds before 1.0.3)', () => {
  it('loads without importing itself and offers nothing', () => {
    jest.isolateModules(() => {
      jest.doMock('expo', () => ({ requireOptionalNativeModule: () => null }));
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require('@/lib/addToCalendar.ios');
      expect(mod.addToCalendarMode).toBeNull();
    });
  });
});
