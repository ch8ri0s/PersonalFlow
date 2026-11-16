// SPDX-License-Identifier: EUPL-1.2
/**
 * Due buckets for tasks (M9). Buckets are local calendar days: a task due
 * earlier today is "today", not "overdue". DST-safe (days are not 24h).
 */
import {
  addCalendarDays,
  localParts,
  zonedToUtc,
  type CalendarDate,
} from './parseDue';

export type DueBucket = 'overdue' | 'today' | 'upcoming' | 'none';

function calendarDateOf(ms: number, tz: string): CalendarDate {
  const p = localParts(ms, tz);
  return { year: p.year, month: p.month, day: p.day };
}

/** UTC ms of local midnight of the day containing `ms` in `tz`. */
export function startOfLocalDay(ms: number, tz: string): number {
  return zonedToUtc(calendarDateOf(ms, tz), { hour: 0, minute: 0 }, tz);
}

/** UTC ms of local midnight of the day after the one containing `ms`. */
export function startOfNextLocalDay(ms: number, tz: string): number {
  const next = addCalendarDays(calendarDateOf(ms, tz), 1);
  return zonedToUtc(next, { hour: 0, minute: 0 }, tz);
}

export function bucketFor(
  task: { due_at: number | null },
  now: number,
  tz: string
): DueBucket {
  if (task.due_at === null) return 'none';
  if (task.due_at < startOfLocalDay(now, tz)) return 'overdue';
  if (task.due_at < startOfNextLocalDay(now, tz)) return 'today';
  return 'upcoming';
}
