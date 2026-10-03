// SPDX-License-Identifier: EUPL-1.2
/**
 * useStartupOptimization — the deferred-action helpers must keep their
 * identity across renders. App's language-init effect lists
 * `deferredAsyncAction` as a dependency; fresh closures per render re-ran it
 * on every render and, with App subscribed to i18n, looped.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';

const { loggerError, loggerInfo } = vi.hoisted(() => ({
  loggerError: vi.fn(),
  loggerInfo: vi.fn(),
}));
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: loggerInfo,
    error: loggerError,
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

import { useStartupOptimization } from '../../../src/renderer/src/hooks/app/useStartupOptimization';

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useStartupOptimization', () => {
  it('returns the same helpers on every render', () => {
    const { result, rerender } = renderHook(() => useStartupOptimization());
    const first = result.current;
    rerender();
    rerender();
    expect(result.current).toBe(first);
    expect(result.current.deferredAsyncAction).toBe(first.deferredAsyncAction);
    expect(result.current.deferredAction).toBe(first.deferredAction);
  });

  it('runs a deferred async action after its delay', async () => {
    const { result } = renderHook(() => useStartupOptimization());
    const action = vi.fn().mockResolvedValue(undefined);
    result.current.deferredAsyncAction(action, 50);
    await vi.advanceTimersByTimeAsync(49);
    expect(action).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('cancels a deferred action when its cleanup runs first', async () => {
    const { result } = renderHook(() => useStartupOptimization());
    const action = vi.fn();
    const cancel = result.current.deferredAction(action, 100);
    cancel();
    await vi.advanceTimersByTimeAsync(200);
    expect(action).not.toHaveBeenCalled();
  });

  it('logs instead of throwing when a deferred action fails', async () => {
    const { result } = renderHook(() => useStartupOptimization());
    result.current.deferredAction(() => {
      throw new Error('sync boom');
    }, 10);
    result.current.deferredAsyncAction(async () => {
      throw new Error('async boom');
    }, 10);
    await vi.advanceTimersByTimeAsync(10);
    expect(loggerError).toHaveBeenCalledWith('Deferred action failed:', {
      error: expect.any(Error),
    });
    expect(loggerError).toHaveBeenCalledWith('Deferred async action failed:', {
      error: expect.any(Error),
    });
  });

  it('logs the startup time once, after the deferral window', async () => {
    const { rerender } = renderHook(() => useStartupOptimization());
    await vi.advanceTimersByTimeAsync(299);
    expect(loggerInfo).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    rerender();
    await vi.advanceTimersByTimeAsync(300);
    expect(loggerInfo).toHaveBeenCalledTimes(1);
    expect(loggerInfo.mock.calls[0][0]).toMatch(/Frontend startup completed/);
  });
});
