// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for scripts/diff-coverage.cjs evaluatePatchCoverage.
 * CommonJS require — the gate script is CJS.
 */
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const {
  evaluatePatchCoverage,
  computeOverallPercent,
} = require('../../../scripts/diff-coverage.cjs');

describe('evaluatePatchCoverage', () => {
  it('passes when measurable coverage meets the minimum', () => {
    const result = evaluatePatchCoverage({
      totalExec: 10,
      totalCov: 9,
      unmeasuredCount: 0,
      min: 80,
      strict: true,
    });
    expect(result.overall).toBe(90);
    expect(result.failed).toBe(false);
  });

  it('fails below the minimum on measurable lines', () => {
    const result = evaluatePatchCoverage({
      totalExec: 10,
      totalCov: 5,
      unmeasuredCount: 0,
      min: 80,
      strict: false,
    });
    expect(result.overall).toBe(50);
    expect(result.failed).toBe(true);
    expect(result.reasons).toContain('below-min');
  });

  it('does not treat empty measurement as 100% when files are unmeasured', () => {
    const result = evaluatePatchCoverage({
      totalExec: 0,
      totalCov: 0,
      unmeasuredCount: 2,
      min: 80,
      strict: false,
    });
    expect(result.overall).toBe(0);
    expect(result.failed).toBe(true);
    expect(result.reasons).toContain('nothing-measurable');
  });

  it('treats comment-only changes (no exec, no unmeasured) as 100%', () => {
    const result = evaluatePatchCoverage({
      totalExec: 0,
      totalCov: 0,
      unmeasuredCount: 0,
      min: 80,
      strict: true,
    });
    expect(result.overall).toBe(100);
    expect(result.failed).toBe(false);
  });

  it('fails under STRICT when any changed file is absent from lcov', () => {
    const result = evaluatePatchCoverage({
      totalExec: 10,
      totalCov: 10,
      unmeasuredCount: 1,
      min: 80,
      strict: true,
    });
    expect(result.overall).toBe(100);
    expect(result.failed).toBe(true);
    expect(result.reasons).toContain('unmeasured');
  });
});

describe('computeOverallPercent', () => {
  it('uses coverage ratio when executable lines exist', () => {
    expect(computeOverallPercent(4, 3, 0)).toBe(75);
  });

  it('returns 0 when nothing is measurable and files are unmeasured', () => {
    expect(computeOverallPercent(0, 0, 1)).toBe(0);
  });

  it('returns 100 when nothing is measurable and nothing is unmeasured', () => {
    expect(computeOverallPercent(0, 0, 0)).toBe(100);
  });
});
