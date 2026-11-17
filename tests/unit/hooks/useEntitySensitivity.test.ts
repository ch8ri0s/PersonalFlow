// SPDX-License-Identifier: EUPL-1.2
/** Story 72.1 — renderer hooks over kg:sensitivity:* (refetch on kg:change). */
import { renderHook, waitFor, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';

const mockClient = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  getMany: vi.fn(),
}));
const subscribers = vi.hoisted(
  () => new Map<string, Array<(changes: unknown[]) => void>>()
);
vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  sensitivityClient: mockClient,
}));
vi.mock('../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: {
    subscribe: (type: string, cb: (changes: unknown[]) => void) => {
      const list = subscribers.get(type) ?? [];
      list.push(cb);
      subscribers.set(type, list);
      return () => {
        subscribers.set(
          type,
          (subscribers.get(type) ?? []).filter((x) => x !== cb)
        );
      };
    },
  },
}));

import { useEntitySensitivity } from '../../../src/renderer/src/hooks/domain/useEntitySensitivity';
import {
  useSensitiveIds,
  SENSITIVITY_BATCH,
  SENSITIVITY_RETRY_MS,
} from '../../../src/renderer/src/hooks/domain/useSensitiveIds';

const emit = (type: string, entityId: string, entityIds?: string[]) =>
  act(() => {
    for (const cb of subscribers.get(type) ?? []) {
      cb([{ entityType: type, operation: 'updated', entityId, entityIds }]);
    }
  });

describe('useEntitySensitivity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    subscribers.clear();
    mockClient.get.mockResolvedValue({
      success: true,
      data: { entityId: 'c1', sensitive: false },
    });
  });

  it('loads the current flag', async () => {
    const { result } = renderHook(() => useEntitySensitivity('c1', 'contact'));
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockClient.get).toHaveBeenCalledWith({ entityId: 'c1' });
    expect(result.current.sensitive).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('surfaces a failed load as an error', async () => {
    mockClient.get.mockResolvedValue({ success: false, error: 'boom' });
    const { result } = renderHook(() => useEntitySensitivity('c1', 'contact'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe('boom');
    expect(result.current.sensitive).toBeNull();
  });

  it('setSensitive persists and shows the saved value', async () => {
    mockClient.set.mockResolvedValue({
      success: true,
      data: { entityId: 'c1', sensitive: true, changed: true },
    });
    const { result } = renderHook(() => useEntitySensitivity('c1', 'contact'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let saved = false;
    await act(async () => {
      saved = await result.current.setSensitive(true);
    });

    expect(saved).toBe(true);
    expect(mockClient.set).toHaveBeenCalledWith({
      entityId: 'c1',
      sensitive: true,
    });
    expect(result.current.sensitive).toBe(true);
    expect(result.current.isSaving).toBe(false);
  });

  it('a failed save resolves false and keeps the old value', async () => {
    mockClient.set.mockResolvedValue({ success: false, error: 'nope' });
    const { result } = renderHook(() => useEntitySensitivity('c1', 'contact'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let saved = true;
    await act(async () => {
      saved = await result.current.setSensitive(true);
    });

    expect(saved).toBe(false);
    expect(result.current.sensitive).toBe(false);
    expect(result.current.error).toBe('nope');
  });

  it('refetches when a kg:change touches this entity, not another', async () => {
    const { result } = renderHook(() => useEntitySensitivity('c1', 'company'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockClient.get).toHaveBeenCalledTimes(1);

    emit('company', 'other');
    expect(mockClient.get).toHaveBeenCalledTimes(1);

    mockClient.get.mockResolvedValue({
      success: true,
      data: { entityId: 'c1', sensitive: true },
    });
    emit('company', 'x', ['x', 'c1']);
    await waitFor(() => expect(result.current.sensitive).toBe(true));
    expect(mockClient.get).toHaveBeenCalledTimes(2);
  });

  it('does nothing without an entity id', async () => {
    const { result } = renderHook(() =>
      useEntitySensitivity(undefined, 'contact')
    );
    expect(result.current.isLoading).toBe(false);
    let saved = true;
    await act(async () => {
      saved = await result.current.setSensitive(true);
    });
    expect(saved).toBe(false);
    expect(mockClient.get).not.toHaveBeenCalled();
  });
});

describe('useSensitiveIds', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    subscribers.clear();
  });

  it('returns the sensitive subset of the visible ids', async () => {
    mockClient.getMany.mockResolvedValue({ success: true, data: ['b'] });
    const { result } = renderHook(() =>
      useSensitiveIds(['a', 'b', 'c'], 'contact')
    );
    await waitFor(() => expect(result.current.has('b')).toBe(true));
    expect(result.current.has('a')).toBe(false);
    expect(mockClient.getMany).toHaveBeenCalledWith({
      entityIds: ['a', 'b', 'c'],
    });
  });

  it(`batches more than ${SENSITIVITY_BATCH} ids into several calls`, async () => {
    const ids = Array.from(
      { length: SENSITIVITY_BATCH + 1 },
      (_, i) => `id${i}`
    );
    mockClient.getMany
      .mockResolvedValueOnce({ success: true, data: ['id0'] })
      .mockResolvedValueOnce({
        success: true,
        data: [`id${SENSITIVITY_BATCH}`],
      });
    const { result } = renderHook(() => useSensitiveIds(ids, 'company'));
    await waitFor(() => expect(result.current.size).toBe(2));
    expect(mockClient.getMany).toHaveBeenCalledTimes(2);
    expect(mockClient.getMany.mock.calls[0][0].entityIds).toHaveLength(
      SENSITIVITY_BATCH
    );
  });

  it('treats a successful reply whose data is not a list as a failed read', async () => {
    // A generic IPC mock (or a malformed reply) resolves `data` to a non-array.
    mockClient.getMany.mockResolvedValue({ success: true, data: {} });
    const { result, unmount } = renderHook(() =>
      useSensitiveIds(['a'], 'contact')
    );
    await waitFor(() => expect(mockClient.getMany).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.size).toBe(0);
    unmount();
  });

  it('skips the call for an empty list', async () => {
    const { result } = renderHook(() => useSensitiveIds([], 'contact'));
    await waitFor(() => expect(result.current.size).toBe(0));
    expect(mockClient.getMany).not.toHaveBeenCalled();
  });

  it('refetches when a change touches a visible id', async () => {
    mockClient.getMany.mockResolvedValue({ success: true, data: [] });
    const { result } = renderHook(() => useSensitiveIds(['a'], 'contact'));
    await waitFor(() => expect(mockClient.getMany).toHaveBeenCalledTimes(1));

    emit('contact', 'zzz');
    expect(mockClient.getMany).toHaveBeenCalledTimes(1);

    mockClient.getMany.mockResolvedValue({ success: true, data: ['a'] });
    emit('contact', 'a');
    await waitFor(() => expect(result.current.has('a')).toBe(true));
  });

  it('a failed chunk keeps its prior locks while a successful chunk updates', async () => {
    const first = Array.from({ length: SENSITIVITY_BATCH }, (_, i) => `a${i}`);
    const ids = [...first, 'b0'];
    // Initial load: a0 and b0 are sensitive.
    mockClient.getMany
      .mockResolvedValueOnce({ success: true, data: ['a0'] })
      .mockResolvedValueOnce({ success: true, data: ['b0'] });
    const { result } = renderHook(() => useSensitiveIds(ids, 'contact'));
    await waitFor(() => expect(result.current.size).toBe(2));

    // Refetch: the first chunk fails, the second reports b0 unmarked.
    mockClient.getMany
      .mockResolvedValueOnce({ success: false, error: 'busy' })
      .mockResolvedValueOnce({ success: true, data: [] });
    emit('contact', 'b0');

    await waitFor(() => expect(result.current.has('b0')).toBe(false));
    expect(result.current.has('a0')).toBe(true);
  });

  it('a new load clears a pending retry, and unmount stops every retry', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mockClient.getMany.mockResolvedValue({ success: false, error: 'busy' });
      const { unmount } = renderHook(() => useSensitiveIds(['a'], 'contact'));
      await waitFor(() => expect(mockClient.getMany).toHaveBeenCalledTimes(1));

      // A kg:change load also fails while the first retry is pending.
      emit('contact', 'a');
      await waitFor(() => expect(mockClient.getMany).toHaveBeenCalledTimes(2));

      unmount();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(SENSITIVITY_RETRY_MS * 3);
      });
      expect(mockClient.getMany).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('retries a failed chunk once after a short delay', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mockClient.getMany
        .mockResolvedValueOnce({ success: false, error: 'busy' })
        .mockResolvedValueOnce({ success: true, data: ['a'] })
        .mockResolvedValue({ success: false, error: 'never again' });
      const { result } = renderHook(() => useSensitiveIds(['a'], 'contact'));
      await waitFor(() => expect(mockClient.getMany).toHaveBeenCalledTimes(1));
      expect(result.current.size).toBe(0);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(SENSITIVITY_RETRY_MS);
      });
      await waitFor(() => expect(result.current.has('a')).toBe(true));

      await act(async () => {
        await vi.advanceTimersByTimeAsync(SENSITIVITY_RETRY_MS * 3);
      });
      expect(mockClient.getMany).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
