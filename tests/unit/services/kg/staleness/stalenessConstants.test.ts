// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  STALE_AFTER_MONTHS,
  stalenessCutoffIso,
} from '../../../../../src/services/kg/staleness/stalenessConstants';

describe('stalenessConstants (Story 55.3)', () => {
  it('STALE_AFTER_MONTHS is 6 (single source of truth)', () => {
    expect(STALE_AFTER_MONTHS).toBe(6);
  });

  it('stalenessCutoffIso returns now minus STALE_AFTER_MONTHS as an ISO string', () => {
    const now = new Date('2026-07-13T00:00:00.000Z');
    const cutoff = stalenessCutoffIso(now);
    expect(cutoff).toBe('2026-01-13T00:00:00.000Z');
  });

  it('does not mutate the passed-in date', () => {
    const now = new Date('2026-07-13T00:00:00.000Z');
    const before = now.getTime();
    stalenessCutoffIso(now);
    expect(now.getTime()).toBe(before);
  });

  it('rolls the year boundary correctly', () => {
    const now = new Date('2026-03-15T12:00:00.000Z');
    expect(stalenessCutoffIso(now)).toBe('2025-09-15T12:00:00.000Z');
  });

  it('clamps a month-end rollover to the last day of the intended month (Aug 31 → Feb 28, not Mar 3)', () => {
    // Aug 31 minus 6 months lands on "Feb 31", which JS Date overflows into
    // March. The review-patched clamp snaps back to the intended month's last
    // day — 2026 is not a leap year, so Feb 28 (time-of-day preserved).
    const now = new Date('2026-08-31T12:00:00.000Z');
    expect(stalenessCutoffIso(now)).toBe('2026-02-28T12:00:00.000Z');
  });

  it('clamps into a leap-year February (Aug 29 2024 → Feb 29 2024)', () => {
    // Aug 29 minus 6 months is Feb 29 — valid in a leap year, no clamp needed;
    // Aug 30 minus 6 months overflows and clamps to Feb 29.
    expect(stalenessCutoffIso(new Date('2024-08-29T00:00:00.000Z'))).toBe(
      '2024-02-29T00:00:00.000Z'
    );
    expect(stalenessCutoffIso(new Date('2024-08-30T00:00:00.000Z'))).toBe(
      '2024-02-29T00:00:00.000Z'
    );
  });
});
