/**
 * Due buckets: overdue / today / upcoming / none (AC-205), DST-safe.
 */
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  bucketFor,
  startOfLocalDay,
  startOfNextLocalDay,
} from '../../../../../src/services/kg/tasks/taskBuckets';
import { localParts } from '../../../../../src/services/kg/tasks/parseDue';

const ZURICH = 'Europe/Zurich';
// Wed 2026-03-25 15:00 in Zurich (CET)
const NOW = Date.UTC(2026, 2, 25, 14, 0);
const TODAY_START = Date.UTC(2026, 2, 24, 23, 0);
const TOMORROW_START = Date.UTC(2026, 2, 25, 23, 0);

describe('startOfLocalDay / startOfNextLocalDay', () => {
  it('returns local midnight of the day containing the instant', () => {
    expect(startOfLocalDay(NOW, ZURICH)).toBe(TODAY_START);
    expect(startOfNextLocalDay(NOW, ZURICH)).toBe(TOMORROW_START);
  });

  it('a 23-hour spring-forward day still ends at the next local midnight', () => {
    const now = Date.UTC(2026, 2, 29, 10, 0); // Sun 29 Mar, DST day
    expect(startOfLocalDay(now, ZURICH)).toBe(Date.UTC(2026, 2, 28, 23, 0));
    expect(startOfNextLocalDay(now, ZURICH)).toBe(Date.UTC(2026, 2, 29, 22, 0));
  });
});

describe('bucketFor', () => {
  it('none: no due date', () => {
    expect(bucketFor({ due_at: null }, NOW, ZURICH)).toBe('none');
  });

  it('overdue: due before the start of today', () => {
    expect(bucketFor({ due_at: TODAY_START - 1 }, NOW, ZURICH)).toBe('overdue');
  });

  it('today: due from local midnight to the last millisecond of today', () => {
    expect(bucketFor({ due_at: TODAY_START }, NOW, ZURICH)).toBe('today');
    expect(bucketFor({ due_at: TOMORROW_START - 1 }, NOW, ZURICH)).toBe(
      'today'
    );
  });

  it('today: a timed task due earlier today is not overdue', () => {
    const nineAm = Date.UTC(2026, 2, 25, 8, 0);
    expect(bucketFor({ due_at: nineAm }, NOW, ZURICH)).toBe('today');
  });

  it('upcoming: due from tomorrow midnight on', () => {
    expect(bucketFor({ due_at: TOMORROW_START }, NOW, ZURICH)).toBe('upcoming');
  });

  it('property: bucket is consistent with local calendar-day ordering', () => {
    const zones = [ZURICH, 'America/New_York', 'Australia/Sydney', 'UTC'];
    fc.assert(
      fc.property(
        fc.integer({ min: Date.UTC(2020, 0, 1), max: Date.UTC(2036, 0, 1) }),
        fc.integer({ min: -40 * 86400000, max: 40 * 86400000 }),
        fc.constantFrom(...zones),
        (now, delta, tz) => {
          const due = now + delta;
          const bucket = bucketFor({ due_at: due }, now, tz);
          const n = localParts(now, tz);
          const d = localParts(due, tz);
          const dayN = Date.UTC(n.year, n.month - 1, n.day);
          const dayD = Date.UTC(d.year, d.month - 1, d.day);
          const expected =
            dayD < dayN ? 'overdue' : dayD === dayN ? 'today' : 'upcoming';
          expect(bucket).toBe(expected);
        }
      ),
      { numRuns: 300 }
    );
  });
});
