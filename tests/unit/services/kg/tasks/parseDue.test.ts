/**
 * parseDue: pure local due-date parser (M9, AC-101..AC-108).
 */
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  parseDue,
  localParts,
} from '../../../../../src/services/kg/tasks/parseDue';

const ZURICH = 'Europe/Zurich';
const NY = 'America/New_York';

/** Wednesday 2026-03-25 10:30 in Zurich (CET, +1). */
const NOW_WED = Date.UTC(2026, 2, 25, 9, 30);

describe('parseDue basics', () => {
  it('AC-102: "today" is local midnight, date-only', () => {
    const r = parseDue({ text: 'today', now: NOW_WED, tz: ZURICH });
    expect(r).toEqual({
      due_at: Date.UTC(2026, 2, 24, 23, 0), // 2026-03-25 00:00 CET
      due_has_time: false,
    });
  });

  it('AC-102: "Tomorrow " is case-insensitive and trimmed', () => {
    const r = parseDue({ text: '  Tomorrow ', now: NOW_WED, tz: ZURICH });
    expect(r?.due_at).toBe(Date.UTC(2026, 2, 25, 23, 0));
    expect(r?.due_has_time).toBe(false);
  });

  it('AC-102: uses the local date, not the UTC date', () => {
    // 2026-03-25 23:30 UTC is already 2026-03-26 00:30 in Zurich.
    const now = Date.UTC(2026, 2, 25, 23, 30);
    const r = parseDue({ text: 'today', now, tz: ZURICH });
    expect(r?.due_at).toBe(Date.UTC(2026, 2, 25, 23, 0));
  });

  it('AC-103: weekday names give the next occurrence strictly after today', () => {
    // Wed 25 Mar -> Fri 27 Mar
    expect(parseDue({ text: 'fri', now: NOW_WED, tz: ZURICH })?.due_at).toBe(
      Date.UTC(2026, 2, 26, 23, 0)
    );
    expect(
      parseDue({ text: 'next friday', now: NOW_WED, tz: ZURICH })?.due_at
    ).toBe(Date.UTC(2026, 2, 26, 23, 0));
    // Same weekday as today -> one week later (Wed 1 Apr 00:00 CEST = Mar 31 22:00Z)
    expect(
      parseDue({ text: 'wednesday', now: NOW_WED, tz: ZURICH })?.due_at
    ).toBe(Date.UTC(2026, 2, 31, 22, 0));
    // Earlier weekday wraps to next week (Mon 30 Mar 00:00 CEST = Mar 29 22:00Z)
    expect(parseDue({ text: 'mon', now: NOW_WED, tz: ZURICH })?.due_at).toBe(
      Date.UTC(2026, 2, 29, 22, 0)
    );
  });

  it('AC-104: "in N days" adds calendar days across spring-forward', () => {
    // Sat 28 Mar 12:00 CET; DST starts Sun 29 Mar 02:00.
    const now = Date.UTC(2026, 2, 28, 11, 0);
    const r = parseDue({ text: 'in 2 days', now, tz: ZURICH });
    // Mon 30 Mar 00:00 CEST (+2) = Sun 29 Mar 22:00Z (only 46h after 'now' midnight)
    expect(r?.due_at).toBe(Date.UTC(2026, 2, 29, 22, 0));
  });

  it('AC-104: "in N days" adds calendar days across fall-back', () => {
    // Sat 24 Oct 12:00 CEST; DST ends Sun 25 Oct 03:00.
    const now = Date.UTC(2026, 9, 24, 10, 0);
    const r = parseDue({ text: 'in 2 days', now, tz: ZURICH });
    // Mon 26 Oct 00:00 CET (+1) = Sun 25 Oct 23:00Z
    expect(r?.due_at).toBe(Date.UTC(2026, 9, 25, 23, 0));
  });

  it('AC-104: accepts "in 1 day"', () => {
    const a = parseDue({ text: 'in 1 day', now: NOW_WED, tz: ZURICH });
    const b = parseDue({ text: 'tomorrow', now: NOW_WED, tz: ZURICH });
    expect(a).toEqual(b);
  });

  it('AC-104: rejects zero, negative and absurd day counts', () => {
    for (const t of ['in 0 days', 'in -3 days', 'in 3651 days', 'in x days']) {
      expect(parseDue({ text: t, now: NOW_WED, tz: ZURICH })).toBeNull();
    }
  });

  it('AC-105: ISO date is the calendar date in tz', () => {
    const r = parseDue({ text: '2026-07-04', now: NOW_WED, tz: NY });
    // 00:00 EDT (-4)
    expect(r).toEqual({
      due_at: Date.UTC(2026, 6, 4, 4, 0),
      due_has_time: false,
    });
  });

  it('AC-105: ISO date-time sets due_has_time', () => {
    const r = parseDue({ text: '2026-07-04T14:30', now: NOW_WED, tz: NY });
    expect(r).toEqual({
      due_at: Date.UTC(2026, 6, 4, 18, 30),
      due_has_time: true,
    });
  });

  it('AC-105: trailing HH:mm after a phrase sets the time', () => {
    const r = parseDue({ text: 'tomorrow 14:30', now: NOW_WED, tz: ZURICH });
    // Thu 26 Mar 14:30 CET = 13:30Z
    expect(r).toEqual({
      due_at: Date.UTC(2026, 2, 26, 13, 30),
      due_has_time: true,
    });
    const r2 = parseDue({ text: 'fri at 9:05', now: NOW_WED, tz: ZURICH });
    expect(r2).toEqual({
      due_at: Date.UTC(2026, 2, 27, 8, 5),
      due_has_time: true,
    });
  });

  it.each([
    {
      label: 'spring-forward',
      now: Date.UTC(2026, 2, 7, 17, 0), // Mar 7 12:00 EST
      dueAt: Date.UTC(2026, 2, 8, 13, 30), // Mar 8 09:30 EDT
    },
    {
      label: 'fall-back',
      now: Date.UTC(2026, 9, 31, 16, 0), // Oct 31 12:00 EDT
      dueAt: Date.UTC(2026, 10, 1, 14, 30), // Nov 1 09:30 EST
    },
  ])(
    'AC-105: keeps the requested local time across $label',
    ({ now, dueAt }) => {
      expect(parseDue({ text: 'tomorrow 09:30', now, tz: NY })).toEqual({
        due_at: dueAt,
        due_has_time: true,
      });
    }
  );

  it('AC-105: a weekday ending in "t" keeps its name when a time follows', () => {
    // Sat 28 Mar 2026, 09:00 CET
    expect(parseDue({ text: 'sat 9:00', now: NOW_WED, tz: ZURICH })).toEqual({
      due_at: Date.UTC(2026, 2, 28, 8, 0),
      due_has_time: true,
    });
    expect(
      parseDue({ text: 'sat at 09:00', now: NOW_WED, tz: ZURICH })?.due_at
    ).toBe(Date.UTC(2026, 2, 28, 8, 0));
  });

  it('AC-106: invalid input yields null and never throws', () => {
    const bad = [
      '',
      '   ',
      'soonish',
      'next',
      '2026-02-30',
      '2026-13-01',
      '2026-07-04T25:00',
      'tomorrow 24:00',
      'tomorrow 12:60',
      'in days',
    ];
    for (const t of bad) {
      expect(parseDue({ text: t, now: NOW_WED, tz: ZURICH })).toBeNull();
    }
  });

  it('AC-106: invalid tz or non-finite now yields null', () => {
    expect(
      parseDue({ text: 'today', now: NOW_WED, tz: 'Mars/Base' })
    ).toBeNull();
    expect(parseDue({ text: 'today', now: NaN, tz: ZURICH })).toBeNull();
  });

  it('AC-101: is pure, same input gives same output', () => {
    const a = parseDue({ text: 'in 3 days', now: NOW_WED, tz: NY });
    const b = parseDue({ text: 'in 3 days', now: NOW_WED, tz: NY });
    expect(a).toEqual(b);
  });
});

const DST_ZONES = [
  'Europe/Zurich',
  'America/New_York',
  'Australia/Sydney',
  'Pacific/Auckland',
  'Europe/London',
  'America/Los_Angeles',
  'Asia/Kolkata',
  'UTC',
];

const arbZone = fc.constantFrom(...DST_ZONES);
const arbNow = fc.integer({
  min: Date.UTC(2020, 0, 1),
  max: Date.UTC(2036, 0, 1),
});

function addDays(y: number, m: number, d: number, n: number) {
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return {
    y: dt.getUTCFullYear(),
    m: dt.getUTCMonth() + 1,
    d: dt.getUTCDate(),
  };
}

describe('parseDue properties (DST safe)', () => {
  it('AC-107: "in N days" is exactly N local calendar days later at 00:00', () => {
    fc.assert(
      fc.property(
        arbNow,
        arbZone,
        fc.integer({ min: 1, max: 400 }),
        (now, tz, n) => {
          const r = parseDue({ text: `in ${n} days`, now, tz });
          expect(r).not.toBeNull();
          const base = localParts(now, tz);
          const want = addDays(base.year, base.month, base.day, n);
          const got = localParts(r!.due_at, tz);
          expect([got.year, got.month, got.day]).toEqual([
            want.y,
            want.m,
            want.d,
          ]);
          expect([got.hour, got.minute]).toEqual([0, 0]);
        }
      ),
      { numRuns: 300 }
    );
  });

  it('AC-108: phrases without a time are date-only local midnight', () => {
    const phrase = fc.constantFrom(
      'today',
      'tomorrow',
      'mon',
      'tuesday',
      'next wed',
      'thu',
      'friday',
      'sat',
      'sun'
    );
    fc.assert(
      fc.property(arbNow, arbZone, phrase, (now, tz, text) => {
        const r = parseDue({ text, now, tz });
        expect(r).not.toBeNull();
        expect(r!.due_has_time).toBe(false);
        const got = localParts(r!.due_at, tz);
        expect([got.hour, got.minute]).toEqual([0, 0]);
      }),
      { numRuns: 300 }
    );
  });

  it('AC-103: weekday result is 1..7 days ahead and lands on that weekday', () => {
    const names: Array<[string, number]> = [
      ['sun', 0],
      ['mon', 1],
      ['tue', 2],
      ['wed', 3],
      ['thu', 4],
      ['fri', 5],
      ['sat', 6],
    ];
    fc.assert(
      fc.property(
        arbNow,
        arbZone,
        fc.constantFrom(...names),
        (now, tz, [text, wd]) => {
          const r = parseDue({ text, now, tz });
          expect(r).not.toBeNull();
          const base = localParts(now, tz);
          const got = localParts(r!.due_at, tz);
          expect(got.weekday).toBe(wd);
          const ahead =
            (Date.UTC(got.year, got.month - 1, got.day) -
              Date.UTC(base.year, base.month - 1, base.day)) /
            86400000;
          expect(ahead).toBeGreaterThanOrEqual(1);
          expect(ahead).toBeLessThanOrEqual(7);
        }
      ),
      { numRuns: 300 }
    );
  });

  it('AC-105: ISO dates round-trip through tz', () => {
    fc.assert(
      fc.property(
        arbZone,
        fc.integer({ min: 2000, max: 2060 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 28 }),
        (tz, y, m, d) => {
          const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const r = parseDue({ text: iso, now: NOW_WED, tz });
          expect(r).not.toBeNull();
          const got = localParts(r!.due_at, tz);
          expect([got.year, got.month, got.day]).toEqual([y, m, d]);
        }
      ),
      { numRuns: 300 }
    );
  });
});

describe('parseDue time suffix forms', () => {
  const at = (text: string) =>
    parseDue({ text, now: NOW_WED, tz: ZURICH })?.due_has_time ?? null;
  const due = (text: string) =>
    parseDue({ text, now: NOW_WED, tz: ZURICH })?.due_at ?? null;

  it('reads a time after a space, after "at", or after an ISO "T"', () => {
    expect(at('fri at 9:05')).toBe(true);
    expect(at('fri 9:05')).toBe(true);
    expect(at('next sat at 9:05')).toBe(true);
    expect(at('sat 9:05')).toBe(true);
    expect(at('2026-07-04T14:30')).toBe(true);
    expect(due('fri at 9:05')).toBe(due('fri 9:05'));
    expect(due('next sat at 9:05')).toBe(due('next sat 9:05'));
  });

  it('rejects malformed or out-of-range times', () => {
    expect(due('at 9:05')).toBeNull();
    expect(due('fri at 24:00')).toBeNull();
    expect(due('fri at 9:60')).toBeNull();
    expect(due('fri at 119:05')).toBeNull();
    expect(due('fri9:05')).toBeNull();
    expect(due('2026-07-04 t14:30')).toBeNull();
  });

  it('stays fast on long separator runs', () => {
    const text = `fri${' at'.repeat(5000)} 9:05`;
    const start = performance.now();
    parseDue({ text, now: NOW_WED, tz: ZURICH });
    expect(performance.now() - start).toBeLessThan(200);
  });
});
