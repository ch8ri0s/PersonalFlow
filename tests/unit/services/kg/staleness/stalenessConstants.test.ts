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
});
