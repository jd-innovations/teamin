import { dueLabel, SANCTION_MESSAGES } from '@/lib/adminSafety';
import { BANNED_TEXT, SUSPENDED_TEXT, moderationErrorText } from '@/lib/moderation';
import { REPORT_CATEGORY_LABEL } from '@/lib/reports';

describe('dueLabel', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');

  it('counts down before the due time', () => {
    expect(dueLabel('2026-11-28T15:20:00Z', now)).toEqual({ text: '3h 20m left', overdue: false });
    expect(dueLabel('2026-11-28T12:45:00Z', now)).toEqual({ text: '45m left', overdue: false });
  });

  it('counts up once overdue', () => {
    expect(dueLabel('2026-11-28T10:00:00Z', now)).toEqual({ text: 'Overdue 2h 0m', overdue: true });
  });
});

describe('sanction copy', () => {
  it('has a fixed message for every report category', () => {
    for (const category of Object.keys(REPORT_CATEGORY_LABEL)) {
      expect(SANCTION_MESSAGES[category as keyof typeof SANCTION_MESSAGES]).toMatch(/\S/);
    }
  });

  it('explains suspended and banned errors', () => {
    expect(moderationErrorText({ code: '42501', message: 'account_suspended' })).toBe(SUSPENDED_TEXT);
    expect(moderationErrorText({ code: '42501', message: 'account_banned' })).toBe(BANNED_TEXT);
  });
});
