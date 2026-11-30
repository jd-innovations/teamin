import { lessonFormErrors, lessonLengthText, lessonLevelsText, lessonPriceText, lessonSummary } from '@/lib/lessons';
import { categoryLabel, listingPriceText, statusLabel } from '@/lib/listings';

describe('lesson price text', () => {
  it('shows the unit', () => {
    expect(lessonPriceText(6000, 'hour', null)).toBe('$60 / hour');
    expect(lessonPriceText(4550, 'session', null)).toBe('$45.50 / lesson');
    expect(lessonPriceText(20000, 'package', 4)).toBe('$200 / 4 lessons');
    expect(lessonPriceText(0, 'free', null)).toBe('Free intro');
  });

  it('keeps gear prices as they were', () => {
    expect(listingPriceText({ priceCents: 2500, lesson: null })).toBe('$25');
    expect(listingPriceText({ priceCents: 0, lesson: null })).toBe('Free');
  });
});

describe('lesson labels', () => {
  it('formats length, levels and the summary line', () => {
    expect(lessonLengthText(45)).toBe('45 min');
    expect(lessonLengthText(60)).toBe('60 min');
    expect(lessonLengthText(90)).toBe('1.5 hr');
    expect(lessonLevelsText(['advanced', 'beginner'])).toBe('Beginner, Advanced');
    expect(lessonLevelsText(['beginner', 'intermediate', 'advanced'])).toBe('All levels');
    expect(lessonSummary({ format: 'small_group', minutes: 60, mode: 'online' })).toBe('Small group · 60 min · Online');
  });

  it('words pending as Paused for lessons only', () => {
    expect(statusLabel({ kind: 'lesson', status: 'pending' })).toBe('Paused');
    expect(statusLabel({ kind: 'gear', status: 'pending' })).toBe('Pending');
    expect(categoryLabel('Other equipment', 'lesson')).toBe('Other sport');
    expect(categoryLabel('Other equipment', 'gear')).toBe('Other equipment');
  });
});

describe('lessonFormErrors', () => {
  const ok = { priceText: '60', priceUnit: 'hour' as const, sessionsText: '4', levels: ['beginner' as const], availability: '', adultConfirmed: true };

  it('accepts a complete lesson', () => {
    expect(lessonFormErrors(ok)).toEqual({});
    expect(lessonFormErrors({ ...ok, priceUnit: 'free', priceText: '' })).toEqual({});
  });

  it('requires the 18+ confirmation, a level, a price and a package size', () => {
    expect(lessonFormErrors({ ...ok, adultConfirmed: false }).adult).toMatch(/adults/);
    expect(lessonFormErrors({ ...ok, levels: [] }).levels).toBeDefined();
    expect(lessonFormErrors({ ...ok, priceText: '0' }).price).toBeDefined();
    expect(lessonFormErrors({ ...ok, priceUnit: 'package', sessionsText: '1' }).sessions).toBeDefined();
    expect(lessonFormErrors({ ...ok, availability: 'x'.repeat(201) }).availability).toBeDefined();
  });
});
