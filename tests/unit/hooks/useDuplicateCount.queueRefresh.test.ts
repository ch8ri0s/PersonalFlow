// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * DW-338: the rail badge refetches its count on a duplicate-queue
 * announcement, and not on an ordinary contact edit.
 */
import { renderHook, waitFor, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const mockGetGroups = vi.hoisted(() => vi.fn());
const bus = vi.hoisted(() => ({
  listeners: new Map<string, (changes: unknown[]) => void>(),
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  duplicateDirectClient: { getGroups: mockGetGroups },
}));
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('../../../src/renderer/src/hooks/app/useServiceReadiness', () => ({
  useServiceReadiness: () => ({ ready: true }),
}));
vi.mock('../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: {
    subscribe: (kind: string, listener: (changes: unknown[]) => void) => {
      bus.listeners.set(kind, listener);
      return () => bus.listeners.delete(kind);
    },
  },
}));

import { useDuplicateCount } from '../../../src/renderer/src/hooks/domain/useDuplicateCount';
import { DUPLICATE_QUEUE_REFRESH_DEBOUNCE_MS } from '../../../src/renderer/src/hooks/domain/useDuplicateQueueChangeRefresh';
import { notifyDuplicateQueueChanged } from '../../../src/renderer/src/hooks/domain/duplicateQueueSignal';

const emit = (entityId: string) =>
  bus.listeners.get('contact')?.([{ entityId, operation: 'updated' }]);

const settleDebounce = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(DUPLICATE_QUEUE_REFRESH_DEBOUNCE_MS);
  });

describe('useDuplicateCount — queue announcement (DW-338)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.clearAllMocks();
    bus.listeners.clear();
    mockGetGroups
      .mockResolvedValueOnce({ success: true, data: { total_count: 1 } })
      .mockResolvedValue({ success: true, data: { total_count: 2 } });
  });

  it('refetches the count when a group is announced', async () => {
    const { result } = renderHook(() => useDuplicateCount());
    await waitFor(() => expect(result.current.count).toBe(1));

    act(() => {
      emit('contact-create-dedup-check');
    });
    await settleDebounce();

    await waitFor(() => expect(result.current.count).toBe(2));
    expect(mockGetGroups).toHaveBeenCalledTimes(2);
  });

  it('keeps the badge on screen while it refetches (no loading blink)', async () => {
    const { result } = renderHook(() => useDuplicateCount());
    await waitFor(() => expect(result.current.count).toBe(1));
    expect(result.current.isLoading).toBe(false);

    let resolve: (value: unknown) => void = () => {};
    mockGetGroups.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    act(() => {
      emit('outlook-sync-dedup-check');
    });
    await settleDebounce();

    expect(mockGetGroups).toHaveBeenCalledTimes(2);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.count).toBe(1);
    await act(async () => {
      resolve({ success: true, data: { total_count: 3 } });
    });
    expect(result.current.count).toBe(3);
  });

  it('refetches when the Duplicates page resolves groups (DW-344)', async () => {
    const { result } = renderHook(() => useDuplicateCount());
    await waitFor(() => expect(result.current.count).toBe(1));

    await act(async () => {
      notifyDuplicateQueueChanged();
    });

    await waitFor(() => expect(result.current.count).toBe(2));
    expect(mockGetGroups).toHaveBeenCalledTimes(2);
  });

  it('stops listening to the page signal after unmount', async () => {
    const { result, unmount } = renderHook(() => useDuplicateCount());
    await waitFor(() => expect(result.current.count).toBe(1));
    unmount();

    notifyDuplicateQueueChanged();
    expect(mockGetGroups).toHaveBeenCalledTimes(1);
  });

  it('does not refetch on an ordinary contact edit', async () => {
    const { result } = renderHook(() => useDuplicateCount());
    await waitFor(() => expect(result.current.count).toBe(1));

    act(() => {
      emit('contact-uuid-1');
    });
    await settleDebounce();

    expect(mockGetGroups).toHaveBeenCalledTimes(1);
  });
});
