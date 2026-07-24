// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for the pure capture-health helpers (Story 57.2).
 *
 * These are total functions over aggregate counts — the zero-capture window
 * and the two drift bounds are the cases that decide whether the panel can
 * render honest numbers or a false alarm.
 */
import { describe, it, expect } from 'vitest';
import {
  DOM_DRIFT_MIN_CAPTURES,
  DOM_DRIFT_SHARE_THRESHOLD,
  computeSelectorFailureRate,
  computeSourceShare,
  isDomDriftSpike,
  totalCaptures,
} from '../../../../../../src/renderer/src/components/settings/panels/diagnostics/captureHealth';

const counts = (voyager: number, dom: number, manualEdit = 0) => ({
  voyager,
  dom,
  manualEdit,
});

describe('captureHealth — exported bounds', () => {
  it('documents the drift heuristic as named constants', () => {
    expect(DOM_DRIFT_SHARE_THRESHOLD).toBe(0.5);
    expect(DOM_DRIFT_MIN_CAPTURES).toBe(10);
  });
});

describe('computeSourceShare', () => {
  it('splits a mixed window into per-source shares summing to 1', () => {
    const share = computeSourceShare(counts(41, 7, 2));
    expect(share.total).toBe(50);
    expect(share.voyager).toBeCloseTo(0.82, 5);
    expect(share.dom).toBeCloseTo(0.14, 5);
    expect(share.manualEdit).toBeCloseTo(0.04, 5);
    expect(share.voyager + share.dom + share.manualEdit).toBeCloseTo(1, 10);
  });

  it('returns zeroed shares (never NaN) for a zero-capture window', () => {
    const share = computeSourceShare(counts(0, 0, 0));
    expect(share).toEqual({ voyager: 0, dom: 0, manualEdit: 0, total: 0 });
    expect(Number.isNaN(share.dom)).toBe(false);
  });

  it('gives a single-source window a share of 1 for that source', () => {
    expect(computeSourceShare(counts(0, 12))).toEqual({
      voyager: 0,
      dom: 1,
      manualEdit: 0,
      total: 12,
    });
  });

  it('totalCaptures sums every source', () => {
    expect(totalCaptures(counts(3, 4, 5))).toBe(12);
    expect(totalCaptures(counts(0, 0, 0))).toBe(0);
  });
});

describe('computeSelectorFailureRate', () => {
  it('divides failures by DOM captures', () => {
    expect(computeSelectorFailureRate(3, 12)).toBeCloseTo(0.25, 10);
  });

  it('returns 0 when the window holds no DOM captures (no divide-by-zero)', () => {
    const rate = computeSelectorFailureRate(0, 0);
    expect(rate).toBe(0);
    expect(Number.isNaN(rate)).toBe(false);
  });

  it('returns 0 when there are DOM captures but no failures', () => {
    expect(computeSelectorFailureRate(0, 20)).toBe(0);
  });

  it('clamps a corrupt failure count to 100%', () => {
    expect(computeSelectorFailureRate(50, 10)).toBe(1);
  });
});

describe('isDomDriftSpike', () => {
  it('fires when the DOM share is above the threshold over enough captures', () => {
    // 8 dom / 12 total = 0.667 > 0.5, and 12 >= 10.
    expect(isDomDriftSpike(counts(4, 8))).toBe(true);
  });

  it('stays silent below the share threshold', () => {
    // 4 dom / 20 total = 0.2.
    expect(isDomDriftSpike(counts(16, 4))).toBe(false);
  });

  it('stays silent below the minimum capture count even at a 75% DOM share', () => {
    // Matrix row 3: dom 3 of 4 captures — share 0.75 but only 4 captures.
    expect(isDomDriftSpike(counts(1, 3))).toBe(false);
  });

  it('does NOT fire at exactly the share threshold (50/50 is ambiguous)', () => {
    // 10 dom / 20 total = exactly 0.5 — strictly-greater is required.
    expect(isDomDriftSpike(counts(10, 10))).toBe(false);
  });

  it('DOES fire at exactly the minimum capture count when the share is above threshold', () => {
    // 6 dom / 10 total = 0.6 with total === DOM_DRIFT_MIN_CAPTURES.
    expect(isDomDriftSpike(counts(4, 6))).toBe(true);
  });

  it('does not fire one capture below the minimum', () => {
    // 6 dom / 9 total = 0.667 but 9 < 10.
    expect(isDomDriftSpike(counts(3, 6))).toBe(false);
  });

  it('never fires on a zero-capture window', () => {
    expect(isDomDriftSpike(counts(0, 0))).toBe(false);
  });

  it('honours caller-supplied bounds', () => {
    // Same counts, looser minimum → now enough evidence.
    expect(isDomDriftSpike(counts(1, 3), { minCaptures: 4 })).toBe(true);
    // Same counts, stricter share threshold → no longer a spike.
    expect(isDomDriftSpike(counts(4, 8), { domShareThreshold: 0.9 })).toBe(
      false
    );
  });
});
