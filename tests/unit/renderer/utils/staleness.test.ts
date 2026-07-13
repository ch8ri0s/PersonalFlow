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
});
