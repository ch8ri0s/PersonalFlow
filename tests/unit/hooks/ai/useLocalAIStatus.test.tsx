// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 91.4 — useLocalAIStatus: subscribe first, read once; a late read
 * never overwrites a newer event; a failed read shows nothing; nothing is
 * applied after unmount.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { LocalAIStatus } from '../../../../src/renderer/src/ipc/events/aiEvents';

const { getLocalAIStatus, on, unsubscribe, listeners } = vi.hoisted(() => {
  const listeners: Array<(s: unknown) => void> = [];
  const unsubscribe = vi.fn();
  return {
    listeners,
    unsubscribe,
    getLocalAIStatus: vi.fn(),
    on: vi.fn((_event: string, cb: (s: unknown) => void) => {
      listeners.push(cb);
      return unsubscribe;
    }),
  };
});

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  aiClient: { getLocalAIStatus },
  localAIStatusEvents: { on },
}));

// Through the barrel, so the public export is exercised too.
import { useLocalAIStatus } from '../../../../src/renderer/src/hooks/ai';

function makeStatus(overrides: Partial<LocalAIStatus> = {}): LocalAIStatus {
  return {
    state: 'ready',
    model: 'qwen3.5:4b-q4_K_M',
    foundModel: null,
    ollamaVersion: '0.12.0',
    minVersion: '0.11.0',
    totalMemoryGb: 16,
    memoryFloorGb: 8,
    baseUrl: 'http://127.0.0.1:11434',
    hostOverrideIgnored: null,
    checkedAt: '2026-12-09T10:00:00.000Z',
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('useLocalAIStatus (Story 91.4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listeners.length = 0;
  });

  it('subscribes before reading, then returns the initial read', async () => {
    getLocalAIStatus.mockResolvedValue({
      success: true,
      data: makeStatus({ state: 'not_running' }),
    });
    const { result } = renderHook(() => useLocalAIStatus());
    expect(result.current.status).toBeNull();
    expect(on).toHaveBeenCalledWith(
      'localAIStatusChanged',
      expect.any(Function)
    );
    expect(on.mock.invocationCallOrder[0]).toBeLessThan(
      getLocalAIStatus.mock.invocationCallOrder[0]
    );
    await waitFor(() =>
      expect(result.current.status?.state).toBe('not_running')
    );
  });

  it('applies a change event', async () => {
    getLocalAIStatus.mockResolvedValue({ success: true, data: makeStatus() });
    const { result } = renderHook(() => useLocalAIStatus());
    await waitFor(() => expect(result.current.status?.state).toBe('ready'));
    act(() => listeners[0](makeStatus({ state: 'not_running' })));
    expect(result.current.status?.state).toBe('not_running');
  });

  it('a late initial read never overwrites a newer event', async () => {
    const read = deferred<unknown>();
    getLocalAIStatus.mockReturnValue(read.promise);
    const { result } = renderHook(() => useLocalAIStatus());
    act(() => listeners[0](makeStatus({ state: 'model_missing' })));
    await act(async () => {
      read.resolve({ success: true, data: makeStatus({ state: 'ready' }) });
      await read.promise;
    });
    expect(result.current.status?.state).toBe('model_missing');
  });

  it('a failed read leaves the status null', async () => {
    getLocalAIStatus.mockResolvedValue({ success: false, error: 'boom' });
    const { result } = renderHook(() => useLocalAIStatus());
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.status).toBeNull();
  });

  it('a throwing read leaves the status null', async () => {
    getLocalAIStatus.mockRejectedValue(new Error('ipc down'));
    const { result } = renderHook(() => useLocalAIStatus());
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.status).toBeNull();
  });

  it('unsubscribes on unmount and ignores a read that lands afterwards', async () => {
    const read = deferred<unknown>();
    getLocalAIStatus.mockReturnValue(read.promise);
    const { result, unmount } = renderHook(() => useLocalAIStatus());
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    await act(async () => {
      read.resolve({ success: true, data: makeStatus() });
      await read.promise;
    });
    expect(result.current.status).toBeNull();
  });

  it('Story 91.9: recheck() reads once with recheck: true and applies the answer; a failure returns null and keeps the status', async () => {
    getLocalAIStatus.mockResolvedValue({
      success: true,
      data: makeStatus({ state: 'not_running' }),
    });
    const { result } = renderHook(() => useLocalAIStatus());
    await waitFor(() =>
      expect(result.current.status?.state).toBe('not_running')
    );

    getLocalAIStatus.mockResolvedValue({
      success: true,
      data: makeStatus({ state: 'model_missing' }),
    });
    let fresh: LocalAIStatus | null = null;
    await act(async () => {
      fresh = await result.current.recheck();
    });
    expect(getLocalAIStatus).toHaveBeenLastCalledWith({ recheck: true });
    expect(fresh).toMatchObject({ state: 'model_missing' });
    expect(result.current.status?.state).toBe('model_missing');

    getLocalAIStatus.mockResolvedValue({ success: false, error: 'boom' });
    await act(async () => {
      fresh = await result.current.recheck();
    });
    expect(fresh).toBeNull();
    getLocalAIStatus.mockRejectedValue(new Error('ipc down'));
    await act(async () => {
      fresh = await result.current.recheck();
    });
    expect(fresh).toBeNull();
    expect(result.current.status?.state).toBe('model_missing');

    act(() => {
      result.current.applyStatus(makeStatus({ state: 'ready' }));
    });
    expect(result.current.status?.state).toBe('ready');
  });
});
