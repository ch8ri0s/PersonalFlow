// SPDX-License-Identifier: EUPL-1.2
/**
 * Task due-date labels for the UI (M9). Days are local calendar days in the
 * given zone, so "today" / "tomorrow" stay right across DST changes.
 */

type Translate = (key: string, options?: Record<string, unknown>) => string;

export interface DueInput {
  dueAt: number | null;
  dueHasTime: boolean;
}

export interface DueLabelOptions {
  now: number;
  tz: string;
  locale: string;
  t: Translate;
}

const DAY_MS = 86_400_000;

/** Whole days since the epoch of the local calendar date of `ms` in `tz`. */
function localDayNumber(ms: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(new Date(ms));
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(get('year'), get('month') - 1, get('day')) / DAY_MS;
}

/** Narrow no-break spaces in ICU output break plain-text comparisons. */
const plainSpaces = (text: string): string =>
  text.replaceAll(/[\u202F\u00A0]/g, ' ');

export function formatDueDateOnly(
  ms: number,
  tz: string,
  locale: string
): string {
  return plainSpaces(
    new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeZone: tz,
    }).format(new Date(ms))
  );
}

function formatTime(ms: number, tz: string, locale: string): string {
  return plainSpaces(
    new Intl.DateTimeFormat(locale, {
      timeStyle: 'short',
      timeZone: tz,
    }).format(new Date(ms))
  );
}

/** "Today", "Tomorrow", "Apr 2, 2026", or "Apr 2, 2026 at 2:30 PM". */
export function formatDueLabel(
  due: DueInput,
  { now, tz, locale, t }: DueLabelOptions
): string {
  if (due.dueAt === null) return '';

  const diff = localDayNumber(due.dueAt, tz) - localDayNumber(now, tz);
  let day: string;
  if (diff === 0) day = t('tasks.due.today');
  else if (diff === 1) day = t('tasks.due.tomorrow');
  else if (diff === -1) day = t('tasks.due.yesterday');
  else day = formatDueDateOnly(due.dueAt, tz, locale);

  if (!due.dueHasTime) return day;
  return t('tasks.due.dateTime', {
    date: day,
    time: formatTime(due.dueAt, tz, locale),
  });
}
