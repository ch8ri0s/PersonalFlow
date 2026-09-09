// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — renderer side of determinate dedup scan progress.
 *
 * The orchestrator publishes progress through the activity registry, which
 * already fans out on `activity:progress`. This hook narrows that firehose
 * to the deduplication workflow so the Contact Intelligence panel can show a
 * real percentage next to its cancel button.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDuplicateScanProgress } from '../../../../src/renderer/src/components/ContactIntelligence/hooks/useDuplicateScanProgress';

type ProgressListener = (event: Record<string, unknown>) => void;

function progressEvent(overrides: Record<string, unknown> = {}) {
  return {
    activityId: 'activity-1',
    workflowType: 'deduplication',
    status: 'running',
    title: 'Deduplication',
    notificationTier: 'toast',
    currentStage: 'Compare',
    totalStages: 3,
    completedStages: 1,
    progressPercent: 42,
    itemsTotal: 0,
    itemsProcessed: 0,
    estimatedRemainingSeconds: null,
    errorMessage: null,
    ...overrides,
  };
}

describe('useDuplicateScanProgress', () => {
  let listeners: ProgressListener[];
  let unsubscribe: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    listeners = [];
    unsubscribe = vi.fn();
    (window as any).kg.activity.onProgress = vi.fn(
      (listener: ProgressListener) => {
        listeners.push(listener);
        return unsubscribe;
      }
    );
  });

  function emit(event: Record<string, unknown>) {
    act(() => {
      for (const listener of listeners) listener(event);
    });
  }

  it('reports no progress before any event arrives', () => {
    const { result } = renderHook(() => useDuplicateScanProgress());

    expect(result.current).toBeNull();
  });

  it('surfaces percentage and stage from a running deduplication activity', () => {
    const { result } = renderHook(() => useDuplicateScanProgress());

    emit(progressEvent({ progressPercent: 42, currentStage: 'Compare' }));

    expect(result.current).toEqual({ percent: 42, stage: 'Compare' });
  });

  it('tracks later ticks from the same scan', () => {
    const { result } = renderHook(() => useDuplicateScanProgress());

    emit(progressEvent({ progressPercent: 42 }));
    emit(progressEvent({ progressPercent: 71, currentStage: 'Group' }));

    expect(result.current).toEqual({ percent: 71, stage: 'Group' });
  });

  it('ignores activities from other workflows', () => {
    const { result } = renderHook(() => useDuplicateScanProgress());

    emit(progressEvent({ workflowType: 'gmail_scan', progressPercent: 90 }));

    expect(result.current).toBeNull();
  });

  it.each(['completed', 'failed', 'cancelled'])(
    'clears progress once the scan reaches %s',
    (status) => {
      const { result } = renderHook(() => useDuplicateScanProgress());

      emit(progressEvent({ progressPercent: 42 }));
      emit(progressEvent({ status, progressPercent: 100 }));

      expect(result.current).toBeNull();
    }
  );

  it('clamps out-of-range percentages into 0–100', () => {
    const { result } = renderHook(() => useDuplicateScanProgress());

    emit(progressEvent({ progressPercent: 250 }));
    expect(result.current?.percent).toBe(100);

    emit(progressEvent({ progressPercent: -30 }));
    expect(result.current?.percent).toBe(0);
  });

  it('unsubscribes from the activity feed on unmount', () => {
    const { unmount } = renderHook(() => useDuplicateScanProgress());

    unmount();

    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
