/**
 * Lessons in the marketplace (docs/lessons-design.md): coaching offered as a listing, no payments. Labels, price text
 * and validation shared by the form, cards, the listing screen and chats. Values match the database check
 * `listings_kind_fields`.
 */

export type ListingKind = 'gear' | 'lesson';
export type LessonFormat = 'private' | 'small_group' | 'clinic';
export type LessonPriceUnit = 'session' | 'hour' | 'package' | 'free';
export type LessonMode = 'in_person' | 'online' | 'both';
export type LessonLevel = 'beginner' | 'intermediate' | 'advanced';

export interface LessonDetails {
  format: LessonFormat;
  minutes: number;
  priceUnit: LessonPriceUnit;
  /** Lessons in a package; only for priceUnit 'package'. */
  sessions: number | null;
  levels: LessonLevel[];
  mode: LessonMode;
  availability: string;
}

export const LESSON_FORMAT_LABEL: Record<LessonFormat, string> = { private: 'Private', small_group: 'Small group', clinic: 'Clinic' };
export const LESSON_MODE_LABEL: Record<LessonMode, string> = { in_person: 'In person', online: 'Online', both: 'In person or online' };
export const LESSON_LEVEL_LABEL: Record<LessonLevel, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
export const LESSON_PRICE_UNIT_LABEL: Record<LessonPriceUnit, string> = { hour: 'Per hour', session: 'Per lesson', package: 'Package', free: 'Free' };
export const LESSON_MINUTES = [30, 45, 60, 90, 120] as const;
export const LESSON_LEVELS: LessonLevel[] = ['beginner', 'intermediate', 'advanced'];
export const AVAILABILITY_MAX = 200;
export const PACKAGE_MIN = 2;
export const PACKAGE_MAX = 50;

/** Shown wherever lessons are arranged: TeamIn neither handles payment nor vets coaches. */
export const LESSON_PAYMENT_NOTE = "TeamIn doesn't handle payment or check coaches' backgrounds. Agree on times and payment with the coach directly.";

export const LESSON_SAFETY_TIPS = [
  'Meet at a public court, field or facility.',
  'A parent or guardian should attend lessons with anyone under 18.',
  "Don't pay in advance for lessons you haven't had.",
  'Report anything that feels wrong. We review safety reports first.',
];

export const LESSON_SAFETY_SHORT = "Meet in public, a parent attends with anyone under 18, and don't pay ahead. Report anything that feels wrong.";

function money(cents: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);
}

/** "$60 / hour", "$50 / lesson", "$200 / 4 lessons", "Free intro". */
export function lessonPriceText(priceCents: number, unit: LessonPriceUnit, sessions: number | null): string {
  if (unit === 'free' || priceCents === 0) return 'Free intro';
  if (unit === 'hour') return `${money(priceCents)} / hour`;
  if (unit === 'package') return `${money(priceCents)} / ${sessions ?? PACKAGE_MIN} lessons`;
  return `${money(priceCents)} / lesson`;
}

/** "60 min" or "1.5 hr". */
export function lessonLengthText(minutes: number): string {
  return minutes < 60 || minutes % 30 !== 0 || minutes === 60 ? `${minutes} min` : `${minutes / 60} hr`;
}

/** "Beginner to Advanced", "Beginner, Advanced", "Intermediate". */
export function lessonLevelsText(levels: LessonLevel[]): string {
  const sorted = LESSON_LEVELS.filter((l) => levels.includes(l));
  if (sorted.length === 3) return 'All levels';
  return sorted.map((l) => LESSON_LEVEL_LABEL[l]).join(', ');
}

/** One line for cards and the listing screen: "Private · 60 min · Online". */
export function lessonSummary(lesson: Pick<LessonDetails, 'format' | 'minutes' | 'mode'>): string {
  return [LESSON_FORMAT_LABEL[lesson.format], lessonLengthText(lesson.minutes), LESSON_MODE_LABEL[lesson.mode]].join(' · ');
}

export interface LessonFormInput {
  priceText: string;
  priceUnit: LessonPriceUnit;
  sessionsText: string;
  levels: LessonLevel[];
  availability: string;
  adultConfirmed: boolean;
}

/** Field errors for the lesson part of the listing form (null = fine). */
export function lessonFormErrors(input: LessonFormInput): { price?: string; sessions?: string; levels?: string; availability?: string; adult?: string } {
  const errors: { price?: string; sessions?: string; levels?: string; availability?: string; adult?: string } = {};
  if (input.priceUnit !== 'free') {
    const cents = Math.round(Number(input.priceText.replace(/[^0-9.]/g, '')) * 100);
    if (input.priceText.trim() === '' || Number.isNaN(cents) || cents <= 0) errors.price = 'Enter a price, or choose Free.';
  }
  if (input.priceUnit === 'package') {
    const n = Number(input.sessionsText);
    if (!Number.isInteger(n) || n < PACKAGE_MIN || n > PACKAGE_MAX) errors.sessions = `Enter ${PACKAGE_MIN} to ${PACKAGE_MAX} lessons.`;
  }
  if (input.levels.length === 0) errors.levels = 'Pick at least one level.';
  if (input.availability.trim().length > AVAILABILITY_MAX) errors.availability = `Keep it under ${AVAILABILITY_MAX} characters.`;
  if (!input.adultConfirmed) errors.adult = 'Only adults can offer lessons on TeamIn.';
  return errors;
}
