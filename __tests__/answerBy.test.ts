import {
  answerByDate,
  answerBySummary,
  answerByState,
  answerDaysLabel,
  autoRemindDate,
  defaultAnswerDays,
  isLateAnswer,
} from '@/lib/answerBy';

const start = '2026-12-12T16:00:00.000Z';
const DAY = 86_400_000;

describe('answer by', () => {
  it('defaults games to 2 days, others to none', () => {
    expect(defaultAnswerDays('game')).toBe(2);
    expect(defaultAnswerDays('practice')).toBeNull();
    expect(defaultAnswerDays('social')).toBeNull();
  });

  it('labels the choices', () => {
    expect(answerDaysLabel(null)).toBe('None');
    expect(answerDaysLabel(1)).toBe('1 day before');
    expect(answerDaysLabel(3)).toBe('3 days before');
  });

  it('counts whole days back from the start', () => {
    expect(answerByDate(start, null)).toBeNull();
    expect(answerByDate(start, 2)?.toISOString()).toBe('2026-12-10T16:00:00.000Z');
  });

  it('times the automatic reminder like the server', () => {
    expect(autoRemindDate(start, null)?.toISOString()).toBe('2026-12-10T16:00:00.000Z');
    expect(autoRemindDate(start, 2)?.toISOString()).toBe('2026-12-09T16:00:00.000Z');
  });

  it('says open, passed or none', () => {
    const before = new Date(new Date(start).getTime() - 3 * DAY);
    const after = new Date(new Date(start).getTime() - 1 * DAY);
    expect(answerByState(start, null, before).kind).toBe('none');
    const open = answerByState(start, 2, before);
    expect(open.kind).toBe('open');
    expect(open.kind !== 'none' && open.text.startsWith('Answer by ')).toBe(true);
    const passed = answerByState(start, 2, after);
    expect(passed.kind).toBe('passed');
    expect(passed.kind !== 'none' && passed.text.startsWith('Was due ')).toBe(true);
  });

  it('marks late answers only after the deadline', () => {
    expect(isLateAnswer('2026-12-10T15:59:00.000Z', start, 2)).toBe(false);
    expect(isLateAnswer('2026-12-10T16:01:00.000Z', start, 2)).toBe(true);
    expect(isLateAnswer('2026-12-12T15:00:00.000Z', start, null)).toBe(false);
  });

  it('summarizes the form choice', () => {
    const now = new Date(new Date(start).getTime() - 5 * DAY);
    expect(answerBySummary(start, null, true, now).auto).toMatch(/^Automatic reminder: .* \(2 days before\)/);
    expect(answerBySummary(start, 2, true, now).seen).toMatch(/^Members see "Answer by /);
    expect(answerBySummary(start, 2, true, now).auto).toMatch(/1 day before the deadline/);
    expect(answerBySummary(start, 2, false, now).auto).toMatch(/off for this team/);
    const late = new Date(new Date(start).getTime() - 1 * DAY);
    expect(answerBySummary(start, null, true, late).auto).toMatch(/Too close/);
  });
});
