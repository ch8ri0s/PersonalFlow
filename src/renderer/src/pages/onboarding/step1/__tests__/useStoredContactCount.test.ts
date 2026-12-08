// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * Step 1's stored contact count (Story 93.3): pending, failure, and the
 * `kg:change` refetch (through `dataService.subscribe`, faked here).
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeBus } from '../../../../../../../tests/helpers/fakeChangeBus';

const mockGetByType = vi.fn();
const mockWarn = vi.fn();

vi.mock('../../../../ipc/clients', () => ({
  entityDirectClient: {
    getByType: (...args: unknown[]) => mockGetByType(...args),
  },
}));

vi.mock(
  '../../../../services/UnifiedDataService',
  async () =>
    (await import('../../../../../../../tests/helpers/fakeChangeBus'))
      .changeBusModule
);

vi.mock('../../../../utils/logger', () => ({
  logger: {
    error: vi.fn(),
    warn: (...args: unknown[]) => mockWarn(...args),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

import {
  CONTACT_COUNT_READ_TIMEOUT_MS,
  useStoredContactCount,
} from '../useStoredContactCount';
import { GRAPH_REFRESH_DEBOUNCE_MS } from '../../../../hooks/domain/useGraphChangeRefresh';

const ok = (total: number) => ({
  success: true,
  data: { entities: [], total },
});

async function flush(ms = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('useStoredContactCount', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    changeBus.reset();
    mockGetByType.mockReset();
    mockWarn.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('is pending (null) until the first read resolves, then the total', async () => {
    mockGetByType.mockResolvedValue(ok(512));
    const { result } = renderHook(() => useStoredContactCount());
    expect(result.current).toBeNull();

    await flush();
    expect(result.current).toBe(512);
  });

  it('reads one lightweight Contact row (limit 1, never 0)', async () => {
    mockGetByType.mockResolvedValue(ok(0));
    renderHook(() => useStoredContactCount());
    await flush();

    expect(mockGetByType).toHaveBeenCalledWith({
      type: 'Contact',
      lightweight: true,
      limit: 1,
    });
  });

  it('resolves a failed first read to 0 and logs it without throwing', async () => {
    mockGetByType.mockResolvedValue({ success: false, error: 'boom' });
    const { result } = renderHook(() => useStoredContactCount());
    await flush();

    expect(result.current).toBe(0);
    expect(mockWarn).toHaveBeenCalledWith(
      'Onboarding: stored contact count read failed',
      { error: 'boom' }
    );
  });

  it('treats a rejected read or a missing total as failed', async () => {
    mockGetByType.mockRejectedValueOnce(new Error('ipc down'));
    const first = renderHook(() => useStoredContactCount());
    await flush();
    expect(first.result.current).toBe(0);
    first.unmount();

    mockGetByType.mockResolvedValueOnce({ success: true, data: [] });
    const second = renderHook(() => useStoredContactCount());
    await flush();
    expect(second.result.current).toBe(0);
    expect(mockWarn).toHaveBeenCalledTimes(2);
  });

  it('a first read that never settles falls back to 0 (Skip) after 5 s', async () => {
    mockGetByType.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useStoredContactCount());
    await flush(CONTACT_COUNT_READ_TIMEOUT_MS - 1);
    expect(result.current).toBeNull();

    await flush(1);
    expect(result.current).toBe(0);
    expect(mockWarn).toHaveBeenCalledWith(
      'Onboarding: stored contact count read timed out',
      {}
    );
  });

  it('clears the timeout once the read settles', async () => {
    mockGetByType.mockResolvedValue(ok(2));
    renderHook(() => useStoredContactCount());
    await flush();
    await flush(CONTACT_COUNT_READ_TIMEOUT_MS);
    expect(mockWarn).not.toHaveBeenCalled();
  });

  it('refetches on kg:change and shows the new count', async () => {
    mockGetByType.mockResolvedValue(ok(0));
    const { result } = renderHook(() => useStoredContactCount());
    await flush();
    expect(result.current).toBe(0);

    mockGetByType.mockResolvedValue(ok(3));
    act(() => changeBus.deliver('contact'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);

    expect(result.current).toBe(3);
    expect(mockGetByType).toHaveBeenCalledTimes(2);
  });

  it('keeps the last known count when a refetch fails', async () => {
    mockGetByType.mockResolvedValue(ok(7));
    const { result } = renderHook(() => useStoredContactCount());
    await flush();

    mockGetByType.mockResolvedValue({ success: false, error: 'boom' });
    act(() => changeBus.deliver('contact'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);

    expect(result.current).toBe(7);
  });

  it('unsubscribes on unmount', async () => {
    mockGetByType.mockResolvedValue(ok(0));
    const { unmount } = renderHook(() => useStoredContactCount());
    await flush();
    expect(changeBus.activeTypes()).toContain('contact');

    unmount();
    expect(changeBus.activeTypes()).toEqual([]);
  });
});
