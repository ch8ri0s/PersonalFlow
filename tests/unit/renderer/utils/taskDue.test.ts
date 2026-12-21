/**
 * Task due-date labels (M9): relative day names, localized dates, optional time.
 */
import { describe, it, expect } from 'vitest';
import {
  formatDueLabel,
  formatDueDateOnly,
} from '../../../../src/renderer/src/utils/taskDue';

const TZ = 'Europe/Zurich';
// Wed 2026-03-25 15:00 Zurich
const NOW = Date.UTC(2026, 2, 25, 14, 0);
const midnight = (m: number, d: number) => Date.UTC(2026, m - 1, d - 1, 23, 0); // CET (+1)

const t = (key: string, opts?: Record<string, unknown>) =>
  opts ? `${key}|${JSON.stringify(opts)}` : key;

const label = (
  due: { dueAt: number | null; dueHasTime: boolean },
  locale = 'en'
) => formatDueLabel(due, { now: NOW, tz: TZ, locale, t });

describe('formatDueLabel', () => {
  it('returns an empty string without a due date', () => {
    expect(label({ dueAt: null, dueHasTime: false })).toBe('');
  });

  it('uses relative names for yesterday, today and tomorrow', () => {
    expect(label({ dueAt: midnight(3, 24), dueHasTime: false })).toBe(
      'tasks.due.yesterday'
    );
    expect(label({ dueAt: midnight(3, 25), dueHasTime: false })).toBe(
      'tasks.due.today'
    );
    expect(label({ dueAt: midnight(3, 26), dueHasTime: false })).toBe(
      'tasks.due.tomorrow'
    );
  });

  it('a timed task earlier today is still "today" with its time', () => {
    const nineAm = Date.UTC(2026, 2, 25, 8, 0);
    const result = label({ dueAt: nineAm, dueHasTime: true });
    expect(result).toBe(
      'tasks.due.dateTime|{"date":"tasks.due.today","time":"9:00 AM"}'
    );
  });

  it('other days use a localized medium date (no time when date-only)', () => {
    expect(label({ dueAt: midnight(4, 2), dueHasTime: false })).toBe(
      'Apr 2, 2026'
    );
    expect(label({ dueAt: midnight(4, 2), dueHasTime: false }, 'fr')).toBe(
      '2 avr. 2026'
    );
  });

  it('other days with a time combine the date and the time', () => {
    const due = Date.UTC(2026, 3, 2, 12, 30); // 14:30 CEST
    expect(label({ dueAt: due, dueHasTime: true })).toBe(
      'tasks.due.dateTime|{"date":"Apr 2, 2026","time":"2:30 PM"}'
    );
  });

  it('uses the local calendar day across a DST change', () => {
    // Sunday 29 Mar 2026 is the 23-hour DST day; "tomorrow" from Sat 28 Mar.
    const sat = Date.UTC(2026, 2, 28, 11, 0);
    const sunMidnight = Date.UTC(2026, 2, 28, 23, 0);
    expect(
      formatDueLabel(
        { dueAt: sunMidnight, dueHasTime: false },
        { now: sat, tz: TZ, locale: 'en', t }
      )
    ).toBe('tasks.due.tomorrow');
  });
});

describe('formatDueDateOnly', () => {
  it('formats an instant as a localized medium date in the zone', () => {
    expect(formatDueDateOnly(midnight(11, 3), TZ, 'en')).toBe('Nov 3, 2026');
  });
});
