// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * sanitizeCadenceDays / sanitizeWarningDays — Story 59.4 defense-in-depth
 * setting-read sanitizers (`dmaSchedulerConstants.ts`). Table tests pinning
 * the fallback conditions AND the deliberate pass-through of out-of-range
 * numbers (range enforcement lives at the IPC Zod boundary, not here).
 */
import { describe, it, expect } from 'vitest';
import {
  DMA_CADENCE_DAYS_DEFAULT,
  sanitizeCadenceDays,
  sanitizeWarningDays,
} from '../../../../../src/plugins/linkedin/dma/dmaSchedulerConstants';

describe('sanitizeCadenceDays', () => {
  it.each([
    ['undefined', undefined],
    ['null', null],
    ['NaN', Number.NaN],
    ['a numeric string', '21'],
    ['zero', 0],
    ['a negative number', -3],
    ['Infinity', Number.POSITIVE_INFINITY],
  ])('falls back to the 21-day default for %s', (_label, value) => {
    expect(sanitizeCadenceDays(value)).toBe(DMA_CADENCE_DAYS_DEFAULT);
    expect(DMA_CADENCE_DAYS_DEFAULT).toBe(21);
  });

  it.each([
    [14, 14],
    [21, 21],
    [30, 30],
  ])('passes a valid in-range value through: %d', (value, expected) => {
    expect(sanitizeCadenceDays(value)).toBe(expected);
  });

  it('passes an out-of-Zod-range but positive value (5) through unchanged — range enforcement is the IPC boundary, this sanitizer only rejects broken interval math', () => {
    // Deliberate pin of current behavior: 5 < DMA_CADENCE_DAYS_MIN (14) but
    // >= 1, so the sanitizer keeps it. A hand-edited setting can therefore
    // shorten the cadence below the UI's floor without breaking the
    // scheduler; clamping to 14-30 here would be a behavior change.
    expect(sanitizeCadenceDays(5)).toBe(5);
  });
});

describe('sanitizeWarningDays', () => {
  const FALLBACK = 30;

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['NaN', Number.NaN],
    ['a numeric string', '10'],
    ['zero', 0],
    ['a negative number', -1],
  ])('falls back to the provided fallback for %s', (_label, value) => {
    expect(sanitizeWarningDays(value, FALLBACK)).toBe(FALLBACK);
  });

  it('passes a valid positive value through unchanged (including one below the fallback)', () => {
    expect(sanitizeWarningDays(10, FALLBACK)).toBe(10);
    expect(sanitizeWarningDays(5, FALLBACK)).toBe(5);
    expect(sanitizeWarningDays(60, FALLBACK)).toBe(60);
  });
});
