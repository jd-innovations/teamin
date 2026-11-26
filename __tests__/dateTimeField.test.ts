// jest-expo resolves .ios files, like the iOS bundle. Guards against a platform file importing
// itself (that left these helpers undefined on iPhone and crashed the event form).
jest.mock('@expo/ui/swift-ui', () => ({ Host: () => null, DatePicker: () => null }));
jest.mock('@expo/ui/swift-ui/modifiers', () => ({ datePickerStyle: () => ({}), labelsHidden: () => ({}) }));

import { DateTimeField, fromLocalDate, toLocalDate } from '@/components/DateTimeField';

describe('DateTimeField helpers', () => {
  it('load on iOS', () => {
    expect(typeof DateTimeField).toBe('function');
    expect(typeof toLocalDate).toBe('function');
    expect(typeof fromLocalDate).toBe('function');
  });

  it('round-trip dates and times', () => {
    expect(fromLocalDate('date', toLocalDate('date', '2026-03-09'))).toBe('2026-03-09');
    expect(fromLocalDate('time', toLocalDate('time', '07:05'))).toBe('07:05');
    expect(fromLocalDate('time', toLocalDate('time', '23:59'))).toBe('23:59');
  });

  it('fall back for empty values', () => {
    expect(fromLocalDate('time', toLocalDate('time', ''))).toBe('18:00');
    expect(fromLocalDate('date', toLocalDate('date', 'nope'))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
