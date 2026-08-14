// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  verificationStatus,
  isStaleOrNever,
  STALE_AFTER_MONTHS,
} from '../../../../src/renderer/src/utils/staleness';

const NOW = new Date('2026-07-13T00:00:00.000Z');

describe('renderer staleness util (Story 55.3)', () => {
  it('mirrors the 6-month threshold', () => {
    expect(STALE_AFTER_MONTHS).toBe(6);
  });

  it('classifies NULL/undefined/invalid as never', () => {
    expect(verificationStatus(null, NOW)).toBe('never');
    expect(verificationStatus(undefined, NOW)).toBe('never');
    expect(verificationStatus('not-a-date', NOW)).toBe('never');
  });

  it('classifies verified older than the threshold as stale', () => {
    expect(verificationStatus('2020-01-01T00:00:00Z', NOW)).toBe('stale');
    // Just past the 6-month cutoff.
    expect(verificationStatus('2026-01-12T00:00:00Z', NOW)).toBe('stale');
  });

  it('classifies verified within the threshold as fresh', () => {
    expect(verificationStatus('2026-07-01T00:00:00Z', NOW)).toBe('fresh');
  });

  it('isStaleOrNever includes never + stale, excludes fresh', () => {
    expect(isStaleOrNever(null, NOW)).toBe(true);
    expect(isStaleOrNever('2020-01-01T00:00:00Z', NOW)).toBe(true);
    expect(isStaleOrNever('2026-07-01T00:00:00Z', NOW)).toBe(false);
  });

  it('clamps the month-end rollover: on Aug 31 the cutoff is Feb 28, not Mar 3', () => {
    // Aug 31 minus 6 months lands on "Feb 31" → JS Date overflows into March.
    // The clamp snaps the cutoff back to 2026-02-28T12:00Z. Without the clamp
    // the cutoff would be 2026-03-03T12:00Z and Mar 1 would wrongly be stale.
    const monthEndNow = new Date('2026-08-31T12:00:00.000Z');
    expect(verificationStatus('2026-03-01T00:00:00Z', monthEndNow)).toBe(
      'fresh'
    );
    // Strictly before the clamped cutoff → stale.
    expect(verificationStatus('2026-02-28T00:00:00Z', monthEndNow)).toBe(
      'stale'
    );
    // Exactly AT the clamped cutoff instant → not strictly older → fresh.
    expect(verificationStatus('2026-02-28T12:00:00.000Z', monthEndNow)).toBe(
      'fresh'
    );
  });
});
