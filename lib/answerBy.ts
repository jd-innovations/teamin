import type { EventKind } from '@/lib/mock/events';

/**
 * "Answer by" and automatic reminders (docs/flow-improvements-plan.md, Batch B). An event stores the deadline as whole
 * days before its start (`events.answer_days`, 1–7 or null), so every date of a repeating event gets its own. The
 * server (`app.auto_remind_at`) uses the same rules for the automatic reminder: 1 day before the deadline, or 2 days
 * before the start when there is none. Days are 24-hour steps, as in the database (UTC).
 */

const DAY_MS = 86_400_000;

/** Choices in the event form: none, or 1–3 days before the start. */
export const ANSWER_DAY_CHOICES: (number | null)[] = [null, 1, 2, 3];

/** Games ask for answers 2 days ahead; other events have no deadline unless the organizer picks one. */
export function defaultAnswerDays(kind: EventKind): number | null {
  return kind === 'game' ? 2 : null;
}

export function answerDaysLabel(days: number | null): string {
  if (days === null) return 'None';
  return days === 1 ? '1 day before' : `${days} days before`;
}

/** The deadline, or null when the event has none. */
export function answerByDate(startsAt: string, days: number | null | undefined): Date | null {
  if (!days) return null;
  const start = new Date(startsAt).getTime();
  if (Number.isNaN(start)) return null;
  return new Date(start - days * DAY_MS);
}

/** When the team's automatic reminder goes out (if the team has it on). */
export function autoRemindDate(startsAt: string, days: number | null | undefined): Date | null {
  const start = new Date(startsAt).getTime();
  if (Number.isNaN(start)) return null;
  return days ? new Date(start - days * DAY_MS - DAY_MS) : new Date(start - 2 * DAY_MS);
}

/** "Thu 10:00 AM" within the next or last 6 days, else "Dec 10, 10:00 AM". */
export function shortWhen(at: Date, now: Date = new Date()): string {
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const near = Math.abs(at.getTime() - now.getTime()) < 6 * DAY_MS;
  const day = near
    ? at.toLocaleDateString('en-US', { weekday: 'short' })
    : at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return near ? `${day} ${time}` : `${day}, ${time}`;
}

export type AnswerByState =
  | { kind: 'none' }
  | { kind: 'open'; text: string }
  | { kind: 'passed'; text: string };

/** For someone who hasn't answered: "Answer by Thu 10:00 AM", or "Was due Thu 10:00 AM" once it's passed. */
export function answerByState(startsAt: string, days: number | null | undefined, now: Date = new Date()): AnswerByState {
  const due = answerByDate(startsAt, days);
  if (!due) return { kind: 'none' };
  return due.getTime() > now.getTime()
    ? { kind: 'open', text: `Answer by ${shortWhen(due, now)}` }
    : { kind: 'passed', text: `Was due ${shortWhen(due, now)}` };
}

/** True when an answer was given (or last changed) after the deadline. Organizers see these marked "Late". */
export function isLateAnswer(respondedAt: string, startsAt: string, days: number | null | undefined): boolean {
  const due = answerByDate(startsAt, days);
  if (!due) return false;
  const at = new Date(respondedAt).getTime();
  return !Number.isNaN(at) && at > due.getTime();
}

/** Event form line: what members see and when the automatic reminder goes out. */
export function answerBySummary(
  startsAt: string | null,
  days: number | null,
  autoRemind: boolean,
  now: Date = new Date(),
): { seen: string; auto: string } {
  if (!startsAt) return { seen: '', auto: '' };
  const due = answerByDate(startsAt, days);
  const seen = due ? `Members see "Answer by ${shortWhen(due, now)}".` : 'No answer-by time.';
  if (!autoRemind) return { seen, auto: 'Automatic reminders are off for this team. You can still tap Remind.' };
  const at = autoRemindDate(startsAt, days);
  if (!at || at.getTime() <= now.getTime()) {
    return { seen, auto: 'Too close to send the automatic reminder. You can still tap Remind.' };
  }
  const when = due ? '1 day before the deadline' : '2 days before';
  return { seen, auto: `Automatic reminder: ${shortWhen(at, now)} (${when}), to anyone who hasn't answered.` };
}
