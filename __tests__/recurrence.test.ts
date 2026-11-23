import { MAX_OCCURRENCES, formatRecord, resultLabel, seasonRecord, weeklyOccurrences, type Weekday } from '@/lib/recurrence';

const rule = (over: Partial<Parameters<typeof weeklyOccurrences>[0]> = {}) => ({
  startDate: '2026-03-02', // a Monday
  untilDate: '2026-03-31',
  startTime: '18:00',
  endTime: '19:30',
  weekdays: [2, 4] as Weekday[], // Tue, Thu
  ...over,
});

describe('weeklyOccurrences', () => {
  it('lists every picked weekday in range at the local time', () => {
    const result = weeklyOccurrences(rule());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.occurrences).toHaveLength(9); // Tue/Thu from Mar 3 to Mar 31
    for (const o of result.occurrences) {
      const s = new Date(o.startsAt);
      expect([2, 4]).toContain(s.getDay());
      expect([s.getHours(), s.getMinutes()]).toEqual([18, 0]);
      const e = new Date(o.endsAt!);
      expect([e.getHours(), e.getMinutes()]).toEqual([19, 30]);
    }
    expect(new Date(result.occurrences[0].startsAt).getDate()).toBe(3);
  });

  it('keeps the same local time across a daylight-saving change', () => {
    // US DST starts 2026-03-08; local hours must stay 18:00 either side.
    const result = weeklyOccurrences(rule({ startDate: '2026-03-01', untilDate: '2026-03-15', weekdays: [0] }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.occurrences.map((o) => new Date(o.startsAt).getHours())).toEqual([18, 18, 18]);
  });

  it('includes the until date and allows no end time', () => {
    const result = weeklyOccurrences(rule({ untilDate: '2026-03-03', weekdays: [2], endTime: '' }));
    expect(result).toEqual({ ok: true, occurrences: [expect.objectContaining({ endsAt: null })] });
  });

  it.each([
    [{ startDate: '2026-02-30' }, 'invalid_date'],
    [{ startTime: '25:00' }, 'invalid_time'],
    [{ endTime: '17:00' }, 'invalid_time'],
    [{ weekdays: [] }, 'no_weekdays'],
    [{ untilDate: '2026-03-01' }, 'until_before_start'],
    [{ untilDate: '2026-03-02', weekdays: [5] }, 'none'],
  ] as const)('rejects %o with %s', (over, reason) => {
    expect(weeklyOccurrences(rule(over as never))).toEqual({ ok: false, reason });
  });

  it(`stops at ${MAX_OCCURRENCES} dates`, () => {
    expect(weeklyOccurrences(rule({ untilDate: '2027-03-01', weekdays: [1, 3, 5] }))).toEqual({ ok: false, reason: 'too_many' });
    const weekly = weeklyOccurrences(rule({ untilDate: '2027-02-22', weekdays: [1] }));
    expect(weekly.ok && weekly.occurrences.length).toBe(52);
  });
});

describe('season record', () => {
  const games = [
    { scoreUs: 3, scoreThem: 1 },
    { scoreUs: 0, scoreThem: 2 },
    { scoreUs: 2, scoreThem: 2 },
    { scoreUs: 5, scoreThem: 4 },
  ];

  it('counts wins, losses and ties', () => {
    expect(seasonRecord(games)).toEqual({ wins: 2, losses: 1, ties: 1, played: 4 });
    expect(formatRecord(seasonRecord(games))).toBe('2-1-1');
    expect(formatRecord(seasonRecord(games.filter((g) => g.scoreUs !== g.scoreThem)))).toBe('2-1');
    expect(seasonRecord([])).toEqual({ wins: 0, losses: 0, ties: 0, played: 0 });
  });

  it('labels a single result', () => {
    expect(games.map(resultLabel)).toEqual(['W', 'L', 'T', 'W']);
  });
});
