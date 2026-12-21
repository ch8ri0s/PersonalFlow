// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure local due-date parser for tasks (M9).
 *
 * Understands: today, tomorrow, weekday names ("fri", "next friday"),
 * "in N days", ISO `YYYY-MM-DD` / `YYYY-MM-DDTHH:mm`, and an optional
 * trailing time ("tomorrow 14:30", "fri at 9:05"). No dependency: time-zone
 * math goes through `Intl.DateTimeFormat`.
 *
 * Pure: the caller passes `now` and `tz`; nothing reads the clock or the
 * process time zone. Day arithmetic is on the local CALENDAR (never N*24h),
 * so it is DST-safe.
 */

export interface ParseDueInput {
  text: string;
  /** Current instant, UTC ms. */
  now: number;
  /** IANA zone, e.g. "Europe/Zurich". */
  tz: string;
}

export interface ParsedDue {
  /** UTC ms. Date-only dues are local midnight of that date in `tz`. */
  due_at: number;
  due_has_time: boolean;
}

export interface LocalParts {
  year: number;
  month: number; // 1..12
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 0 = Sunday
}

const MAX_DAYS = 3650;

const WEEKDAYS: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  weds: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(tz: string): Intl.DateTimeFormat {
  let f = formatterCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      weekday: 'short',
    });
    formatterCache.set(tz, f);
  }
  return f;
}

/** Wall-clock fields of an instant in `tz`. Throws on an invalid zone. */
export function localParts(ms: number, tz: string): LocalParts {
  const out: Record<string, string> = {};
  for (const p of getFormatter(tz).formatToParts(new Date(ms))) {
    out[p.type] = p.value;
  }
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour) % 24,
    minute: Number(out.minute),
    weekday: WEEKDAY_INDEX[out.weekday] ?? 0,
  };
}

function wallClockAsUtc(p: LocalParts): number {
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
}

/** UTC instant for a wall-clock time in `tz` (gap times shift forward). */
export function zonedToUtc(
  date: CalendarDate,
  time: { hour: number; minute: number },
  tz: string
): number {
  const wall = Date.UTC(
    date.year,
    date.month - 1,
    date.day,
    time.hour,
    time.minute
  );
  let guess = wall;
  // Two passes settle the offset, including across a DST transition.
  for (let i = 0; i < 2; i += 1) {
    const offset = wallClockAsUtc(localParts(guess, tz)) - guess;
    guess = wall - offset;
  }
  return guess;
}

export interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

export function addCalendarDays(d: CalendarDate, n: number): CalendarDate {
  const dt = new Date(Date.UTC(d.year, d.month - 1, d.day + n));
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  };
}

function isRealDate(year: number, month: number, day: number): boolean {
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

// Time follows a space (optionally "at"), or an ISO "T" right after a digit.
const CLOCK_SUFFIX = /(\d{1,2}):(\d{2})$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const IN_DAYS = /^in\s+(\d+)\s+days?$/;

function splitTime(text: string): {
  base: string;
  time: { hour: number; minute: number } | null;
} | null {
  const m = CLOCK_SUFFIX.exec(text);
  const base = m ? baseBeforeClock(text.slice(0, m.index)) : null;
  if (!m || base === null) return { base: text, time: null };
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) return null;
  return { base: base.trim(), time: { hour, minute } };
}

/**
 * What precedes the clock: `<base> `, `<base> at `, or `<digit>t` (ISO).
 * Linear scan; null when the clock is not a separate time suffix.
 */
function baseBeforeClock(before: string): string | null {
  if (before.endsWith('t') && /\d$/.test(before.slice(0, -1))) {
    return before.slice(0, -1);
  }
  const trimmed = before.trimEnd();
  if (trimmed === before) return null;
  const withoutAt = trimmed.slice(0, -2);
  if (trimmed.endsWith('at') && withoutAt.trimEnd() !== withoutAt) {
    return withoutAt;
  }
  return trimmed;
}

function resolveBase(base: string, today: LocalParts): CalendarDate | null {
  const todayDate: CalendarDate = {
    year: today.year,
    month: today.month,
    day: today.day,
  };
  if (base === 'today') return todayDate;
  if (base === 'tomorrow') return addCalendarDays(todayDate, 1);

  const weekdayName = base.startsWith('next ') ? base.slice(5).trim() : base;
  const wd = WEEKDAYS[weekdayName];
  if (wd !== undefined) {
    const ahead = ((wd - today.weekday + 6) % 7) + 1; // 1..7, never today
    return addCalendarDays(todayDate, ahead);
  }

  const inDays = IN_DAYS.exec(base);
  if (inDays) {
    const n = Number(inDays[1]);
    if (n < 1 || n > MAX_DAYS) return null;
    return addCalendarDays(todayDate, n);
  }

  const iso = ISO_DATE.exec(base);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    return isRealDate(year, month, day) ? { year, month, day } : null;
  }
  return null;
}

/** Parse a natural-language due date. Returns null when not understood. */
export function parseDue(input: ParseDueInput): ParsedDue | null {
  const { text, now, tz } = input;
  if (typeof text !== 'string' || !Number.isFinite(now)) return null;

  let today: LocalParts;
  try {
    today = localParts(now, tz);
  } catch {
    return null;
  }

  const normalized = text.trim().toLowerCase().replaceAll(/\s+/g, ' ');
  if (!normalized) return null;

  const split = splitTime(normalized);
  if (!split?.base) return null;

  const date = resolveBase(split.base, today);
  if (!date) return null;

  const hour = split.time?.hour ?? 0;
  const minute = split.time?.minute ?? 0;
  return {
    due_at: zonedToUtc(date, { hour, minute }, tz),
    due_has_time: split.time !== null,
  };
}
