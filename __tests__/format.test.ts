import { parseLocalDateTime, toDateKey } from '@/lib/format';

describe('parseLocalDateTime (event date/time entry)', () => {
  it('accepts yyyy-mm-dd and 24h hh:mm in local time', () => {
    const iso = parseLocalDateTime('2026-03-14', '9:05');
    expect(iso).not.toBeNull();
    const d = new Date(iso!);
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 2, 14, 9, 5]);
  });

  it('trims surrounding spaces', () => {
    expect(parseLocalDateTime(' 2026-03-14 ', ' 18:30 ')).not.toBeNull();
  });

  it.each([
    ['2026-02-30', '10:00'], // no such day
    ['2026-13-01', '10:00'], // no such month
    ['2026-03-14', '24:00'],
    ['2026-03-14', '10:60'],
    ['03/14/2026', '10:00'],
    ['2026-03-14', '10am'],
    ['', ''],
  ])('rejects %s %s', (date, time) => {
    expect(parseLocalDateTime(date, time)).toBeNull();
  });

  it('round-trips through toDateKey', () => {
    expect(toDateKey(parseLocalDateTime('2026-12-31', '23:59')!)).toBe('2026-12-31');
  });
});
