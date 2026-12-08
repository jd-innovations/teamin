import { cleanCode, customCodeProblem, isJoinCodeShape, requestAge } from '@/lib/joinRequests';
import { parseInviteCode } from '@/lib/invite';

jest.mock('@/lib/supabase', () => ({ supabase: null }));
jest.mock('@/lib/storage', () => ({ storage: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() } }));

describe('custom join codes', () => {
  it('cleans what people type', () => {
    expect(cleanCode(' hawks-12 ')).toBe('HAWKS12');
  });

  it('accepts 6 to 12 letters and numbers with a number', () => {
    expect(customCodeProblem('HAWKS12')).toBeNull();
    expect(customCodeProblem('RIVERSIDE012')).toBeNull();
  });

  it('explains what is wrong', () => {
    expect(customCodeProblem('HAWK1')).toBe('At least 6 letters and numbers.');
    expect(customCodeProblem('RIVERSIDEHAWK1')).toBe('At most 12 letters and numbers.');
    expect(customCodeProblem('HAWKSS')).toBe('Add at least one number.');
    expect(customCodeProblem('TEAMIN1')).toBe("That code isn't available.");
    expect(customCodeProblem('admin12')).toBe("That code isn't available.");
  });

  it('links and typed codes accept the longer codes', () => {
    expect(isJoinCodeShape('HAWKS12')).toBe(true);
    expect(isJoinCodeShape('ABC')).toBe(false);
    expect(parseInviteCode('hawks12')).toBe('HAWKS12');
    expect(parseInviteCode('K7QP4M')).toBe('K7QP4M');
    expect(parseInviteCode('ABCDEFGHIJKLM')).toBeNull();
  });
});

describe('requestAge', () => {
  const now = Date.parse('2026-12-08T12:00:00Z');
  it('reads naturally', () => {
    expect(requestAge('2026-12-08T11:59:50Z', now)).toBe('just now');
    expect(requestAge('2026-12-08T11:30:00Z', now)).toBe('30 min ago');
    expect(requestAge('2026-12-08T10:00:00Z', now)).toBe('2 h ago');
    expect(requestAge('2026-12-07T10:00:00Z', now)).toBe('yesterday');
    expect(requestAge('2026-12-04T12:00:00Z', now)).toBe('4 days ago');
  });
});
