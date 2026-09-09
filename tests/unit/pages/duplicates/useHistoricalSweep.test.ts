// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — the historical dedup sweep can be cancelled from the page.
 *
 * The sweep is the longest dedup job a user can start by hand, so it needs
 * the same escape hatch as find-all, and a cancelled run must report the
 * work it did persist rather than pretend nothing happened.
 *
 * @vitest-environment happy-dom
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const runHistoricalSweep = vi.fn();
const cancelScan = vi.fn();

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  duplicateDirectClient: {
    runHistoricalSweep: (...args: unknown[]) => runHistoricalSweep(...args),
    cancelScan: (...args: unknown[]) => cancelScan(...args),
  },
}));

vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { useHistoricalSweep } from '../../../../src/renderer/src/pages/duplicates/useHistoricalSweep';

function makeNotifications() {
  return {
    showMergeLoading: vi.fn(() => 'loading-1'),
    showMergeInfo: vi.fn(),
    showMergeWarning: vi.fn(),
    dismissNotification: vi.fn(),
  };
}

const SUMMARY = {
  scanned: 120,
  queued: 4,
  autoMerged: 2,
  skippedKeepSeparate: 0,
  truncatedCandidates: 0,
};

describe('useHistoricalSweep', () => {
  const tDuplicates = vi.fn((key: string) => key);
  let notifications: ReturnType<typeof makeNotifications>;
  let onSwept: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    notifications = makeNotifications();
    onSwept = vi.fn();
    cancelScan.mockResolvedValue({ success: true, data: { cancelled: true } });
  });

  function render() {
    return renderHook(() =>
      useHistoricalSweep({
        notifications: notifications as never,
        tDuplicates: tDuplicates as never,
        onSwept,
      })
    );
  }

  it('reports a completed sweep and refreshes the list', async () => {
    runHistoricalSweep.mockResolvedValue({
      success: true,
      data: { ...SUMMARY, cancelled: false },
    });
    const { result } = render();

    await act(async () => {
      await result.current.runSweep();
    });

    expect(notifications.showMergeInfo).toHaveBeenCalledWith(
      'historicalSweep.complete',
      'historicalSweep.summary'
    );
    expect(onSwept).toHaveBeenCalledTimes(1);
    expect(result.current.isSweeping).toBe(false);
  });

  it('reports a cancelled sweep with the partial summary', async () => {
    runHistoricalSweep.mockResolvedValue({
      success: true,
      data: { ...SUMMARY, cancelled: true },
    });
    const { result } = render();

    await act(async () => {
      await result.current.runSweep();
    });

    expect(notifications.showMergeInfo).toHaveBeenCalledWith(
      'historicalSweep.cancelled',
      'historicalSweep.summary'
    );
    expect(tDuplicates).toHaveBeenCalledWith(
      'historicalSweep.summary',
      expect.objectContaining({ scanned: 120, autoMerged: 2, queued: 4 })
    );
    // Auto-merges performed before the cancel are persisted — refresh.
    expect(onSwept).toHaveBeenCalledTimes(1);
    expect(notifications.showMergeWarning).not.toHaveBeenCalled();
  });

  it('asks the main process to abort the in-flight sweep', async () => {
    const { result } = render();

    await act(async () => {
      await result.current.cancelSweep();
    });

    expect(cancelScan).toHaveBeenCalledTimes(1);
  });

  it('swallows cancel transport errors', async () => {
    cancelScan.mockRejectedValue(new Error('channel closed'));
    const { result } = render();

    await act(async () => {
      await expect(result.current.cancelSweep()).resolves.toBeUndefined();
    });
  });

  it('still surfaces a failed sweep as a warning', async () => {
    runHistoricalSweep.mockResolvedValue({ success: false, error: 'boom' });
    const { result } = render();

    await act(async () => {
      await result.current.runSweep();
    });

    expect(notifications.showMergeWarning).toHaveBeenCalledWith(
      'historicalSweep.failed'
    );
    expect(onSwept).not.toHaveBeenCalled();
  });

  it('is sweeping only while the request is in flight', async () => {
    let resolve: ((v: unknown) => void) | undefined;
    runHistoricalSweep.mockImplementation(
      () => new Promise((r) => (resolve = r))
    );
    const { result } = render();

    let pending: Promise<void>;
    act(() => {
      pending = result.current.runSweep();
    });
    expect(result.current.isSweeping).toBe(true);

    await act(async () => {
      resolve?.({ success: true, data: { ...SUMMARY, cancelled: false } });
      await pending!;
    });
    expect(result.current.isSweeping).toBe(false);
  });
});
