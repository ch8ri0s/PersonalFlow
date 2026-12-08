// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * useCompanyDeleteImpact: the impact comes from the backend cascade count
 * (all relations, former employees included) and never degrades to a
 * misleading zero.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useCompanyDeleteImpact } from '../useCompanyDeleteImpact';

const { mockGetCascadeImpact } = vi.hoisted(() => ({
  mockGetCascadeImpact: vi.fn(),
}));
vi.mock('../../../ipc/clients', () => ({
  entityDirectClient: { getCascadeImpact: mockGetCascadeImpact },
}));
vi.mock('../../../utils/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const ok = (relationCount: number) => ({
  success: true,
  data: { relationCount, observationCount: 0 },
});

describe('useCompanyDeleteImpact', () => {
  beforeEach(() => vi.clearAllMocks());

  it('does not fetch while disabled', () => {
    const { result } = renderHook(() => useCompanyDeleteImpact(['a'], false));

    expect(mockGetCascadeImpact).not.toHaveBeenCalled();
    expect(result.current.status).toBe('loading');
  });

  it('starts loading, then reports the relation count', async () => {
    mockGetCascadeImpact.mockResolvedValue(ok(4));
    const { result } = renderHook(() => useCompanyDeleteImpact(['a'], true));

    expect(result.current.status).toBe('loading');
    await waitFor(() =>
      expect(result.current).toEqual({ status: 'ready', relationCount: 4 })
    );
    expect(mockGetCascadeImpact).toHaveBeenCalledWith({ id: 'a' });
  });

  it('sums the relations of every company (bulk)', async () => {
    mockGetCascadeImpact
      .mockResolvedValueOnce(ok(3))
      .mockResolvedValueOnce(ok(0))
      .mockResolvedValueOnce(ok(2));
    const { result } = renderHook(() =>
      useCompanyDeleteImpact(['a', 'b', 'c'], true)
    );

    await waitFor(() =>
      expect(result.current).toEqual({ status: 'ready', relationCount: 5 })
    );
    expect(mockGetCascadeImpact).toHaveBeenCalledTimes(3);
  });

  it('is unavailable (not zero) when a lookup reports failure', async () => {
    mockGetCascadeImpact
      .mockResolvedValueOnce(ok(3))
      .mockResolvedValueOnce({ success: false, error: 'nope' });
    const { result } = renderHook(() =>
      useCompanyDeleteImpact(['a', 'b'], true)
    );

    await waitFor(() => expect(result.current.status).toBe('unavailable'));
  });

  it('is unavailable when the payload has no numeric relationCount', async () => {
    mockGetCascadeImpact.mockResolvedValue({ success: true, data: {} });
    const { result } = renderHook(() => useCompanyDeleteImpact(['a'], true));

    await waitFor(() => expect(result.current.status).toBe('unavailable'));
  });

  it('is unavailable when the IPC call throws', async () => {
    mockGetCascadeImpact.mockRejectedValue(new Error('ipc down'));
    const { result } = renderHook(() => useCompanyDeleteImpact(['a'], true));

    await waitFor(() => expect(result.current.status).toBe('unavailable'));
  });

  it('refetches when the company set changes and ignores a stale answer', async () => {
    let resolveFirst!: (v: unknown) => void;
    mockGetCascadeImpact
      .mockImplementationOnce(
        () => new Promise((resolve) => (resolveFirst = resolve))
      )
      .mockResolvedValueOnce(ok(7));
    const { result, rerender } = renderHook(
      ({ ids }) => useCompanyDeleteImpact(ids, true),
      { initialProps: { ids: ['a'] } }
    );

    rerender({ ids: ['b'] });
    await waitFor(() =>
      expect(result.current).toEqual({ status: 'ready', relationCount: 7 })
    );
    resolveFirst(ok(99));
    await Promise.resolve();

    expect(result.current).toEqual({ status: 'ready', relationCount: 7 });
  });
});
