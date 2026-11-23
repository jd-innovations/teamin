/**
 * Pure helpers for team tools: weekly repeating dates and the season record.
 * No React or Supabase here, so they are unit-tested directly (__tests__/recurrence.test.ts).
 */

export const MAX_OCCURRENCES = 52;
export const MAX_SPAN_DAYS = 366;

/** 0 = Sunday … 6 = Saturday, matching Date.getDay(). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface Occurrence {
  startsAt: string;
  endsAt: string | null;
}

export interface WeeklyRule {
  /** First date, yyyy-mm-dd (local). */
  startDate: string;
  /** Last date allowed, yyyy-mm-dd (local), inclusive. */
  untilDate: string;
  /** hh:mm, 24-hour, local. */
  startTime: string;
  /** hh:mm or empty for no end time. Must be after startTime. */
  endTime: string;
  weekdays: Weekday[];
}

export type WeeklyResult =
  | { ok: true; occurrences: Occurrence[] }
  | { ok: false; reason: 'invalid_date' | 'invalid_time' | 'no_weekdays' | 'until_before_start' | 'too_many' | 'too_long' | 'none' };

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^(\d{1,2}):(\d{2})$/;

function parseDate(value: string): { y: number; m: number; d: number } | null {
  const match = DATE.exec(value.trim());
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(y, m - 1, d);
  if (check.getFullYear() !== y || check.getMonth() !== m - 1 || check.getDate() !== d) return null;
  return { y, m, d };
}

function parseTime(value: string): { h: number; min: number } | null {
  const match = TIME.exec(value.trim());
  if (!match) return null;
  const [h, min] = [Number(match[1]), Number(match[2])];
  if (h > 23 || min > 59) return null;
  return { h, min };
}

/**
 * Every selected weekday from startDate through untilDate, at the given local time. Dates are built
 * with the local Date constructor, so "18:00" stays 18:00 across daylight-saving changes.
 */
export function weeklyOccurrences(rule: WeeklyRule): WeeklyResult {
  const start = parseDate(rule.startDate);
  const until = parseDate(rule.untilDate);
  if (!start || !until) return { ok: false, reason: 'invalid_date' };
  const startTime = parseTime(rule.startTime);
  const endTime = rule.endTime.trim() ? parseTime(rule.endTime) : null;
  if (!startTime || (rule.endTime.trim() && !endTime)) return { ok: false, reason: 'invalid_time' };
  if (endTime && endTime.h * 60 + endTime.min <= startTime.h * 60 + startTime.min) return { ok: false, reason: 'invalid_time' };
  if (rule.weekdays.length === 0) return { ok: false, reason: 'no_weekdays' };

  const first = new Date(start.y, start.m - 1, start.d);
  const last = new Date(until.y, until.m - 1, until.d);
  if (last < first) return { ok: false, reason: 'until_before_start' };

  const days = new Set(rule.weekdays);
  const occurrences: Occurrence[] = [];
  for (let day = new Date(first); day <= last; day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)) {
    if (!days.has(day.getDay() as Weekday)) continue;
    const s = new Date(day.getFullYear(), day.getMonth(), day.getDate(), startTime.h, startTime.min);
    const e = endTime ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), endTime.h, endTime.min) : null;
    occurrences.push({ startsAt: s.toISOString(), endsAt: e ? e.toISOString() : null });
    if (occurrences.length > MAX_OCCURRENCES) return { ok: false, reason: 'too_many' };
  }
  if (occurrences.length === 0) return { ok: false, reason: 'none' };
  const span = (Date.parse(occurrences[occurrences.length - 1].startsAt) - Date.parse(occurrences[0].startsAt)) / 86_400_000;
  if (span > MAX_SPAN_DAYS) return { ok: false, reason: 'too_long' };
  return { ok: true, occurrences };
}

export function weeklyErrorText(reason: Exclude<WeeklyResult, { ok: true }>['reason']): string {
  switch (reason) {
    case 'invalid_date':
      return 'Use yyyy-mm-dd for the dates.';
    case 'invalid_time':
      return 'Check the times (hh:mm, end after start).';
    case 'no_weekdays':
      return 'Pick at least one day.';
    case 'until_before_start':
      return 'The end date is before the first date.';
    case 'too_many':
      return `That's more than ${MAX_OCCURRENCES} dates. Pick an earlier end date.`;
    case 'too_long':
      return 'Repeats can run for up to a year.';
    case 'none':
      return 'None of the picked days fall between those dates.';
  }
}

export interface GameResult {
  scoreUs: number;
  scoreThem: number;
}

export interface SeasonRecord {
  wins: number;
  losses: number;
  ties: number;
  played: number;
}

export function seasonRecord(results: GameResult[]): SeasonRecord {
  const record = { wins: 0, losses: 0, ties: 0, played: results.length };
  for (const r of results) {
    if (r.scoreUs > r.scoreThem) record.wins += 1;
    else if (r.scoreUs < r.scoreThem) record.losses += 1;
    else record.ties += 1;
  }
  return record;
}

/** "5-2-1" with ties only when there are any: "5-2". */
export function formatRecord(r: SeasonRecord): string {
  return r.ties > 0 ? `${r.wins}-${r.losses}-${r.ties}` : `${r.wins}-${r.losses}`;
}

export function resultLabel(r: GameResult): 'W' | 'L' | 'T' {
  return r.scoreUs > r.scoreThem ? 'W' : r.scoreUs < r.scoreThem ? 'L' : 'T';
}
