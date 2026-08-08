import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  useTimeEstimation,
  getProgressPercentage,
  formatElapsedTime,
} from '../../../src/renderer/src/components/BulkImport/hooks/useTimeEstimation';

/**
 * useTimeEstimation / getProgressPercentage consume the get-progress
 * payload AFTER the bulkImportClient preload transform — camelCase keys
 * (processedRows/totalRows), not the snake_case wire shape.
 */
describe('useTimeEstimation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-08T12:00:10.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns Calculating... without progress, start time, or processed rows', () => {
    const startTime = Date.now() - 10_000;
    expect(
      renderHook(() => useTimeEstimation(null, startTime)).result.current
    ).toBe('Calculating...');
    expect(
      renderHook(() =>
        useTimeEstimation({ totalRows: 100, processedRows: 50 }, null)
      ).result.current
    ).toBe('Calculating...');
    expect(
      renderHook(() =>
        useTimeEstimation({ totalRows: 100, processedRows: 0 }, startTime)
      ).result.current
    ).toBe('Calculating...');
  });

  it('estimates the remaining time from camelCase progress', () => {
    // 50 rows processed in 10s → 200ms/row → 50 remaining → 10s
    const startTime = Date.now() - 10_000;
    const { result } = renderHook(() =>
      useTimeEstimation({ totalRows: 100, processedRows: 50 }, startTime)
    );
    expect(result.current).toBe('10s');
  });
});

describe('getProgressPercentage', () => {
  it('returns 0 for null progress or zero total rows', () => {
    expect(getProgressPercentage(null)).toBe(0);
    expect(getProgressPercentage({ totalRows: 0, processedRows: 0 })).toBe(0);
  });

  it('computes the rounded percentage from camelCase progress', () => {
    expect(getProgressPercentage({ totalRows: 100, processedRows: 50 })).toBe(
      50
    );
    expect(getProgressPercentage({ totalRows: 3, processedRows: 2 })).toBe(67);
  });
});

describe('formatElapsedTime', () => {
  it('formats seconds and minutes', () => {
    expect(formatElapsedTime(9_000)).toBe('9s');
    expect(formatElapsedTime(125_000)).toBe('2m 5s');
  });
});
