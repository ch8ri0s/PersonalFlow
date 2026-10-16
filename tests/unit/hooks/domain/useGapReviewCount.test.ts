// SPDX-License-Identifier: EUPL-1.2
/**
 * useGapReviewCount — Story 49.5 Dashboard tile: the What to Fix total from a
 * one-item page, and an error (never 0) when it cannot be read.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const { mockGapReview } = vi.hoisted(() => ({ mockGapReview: vi.fn() }));

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  intelligenceDirectClient: { gapReview: mockGapReview },
}));

import { useGapReviewCount } from '../../../../src/renderer/src/hooks/domain/useGapReviewCount';

beforeEach(() => {
  mockGapReview.mockReset();
});

describe('useGapReviewCount', () => {
  it('reads totalContacts from a one-item page', async () => {
    mockGapReview.mockResolvedValue({
      success: true,
      data: { items: [], totalContacts: 42, page: 1, pageSize: 1 },
    });

    const { result } = renderHook(() => useGapReviewCount());

    expect(result.current).toEqual({ count: null, loading: true, error: null });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current).toEqual({ count: 42, loading: false, error: null });
    expect(mockGapReview).toHaveBeenCalledWith({ page: 1, pageSize: 1 });
  });

  it('reports a failed result as an error with no count', async () => {
    mockGapReview.mockResolvedValue({ success: false, error: 'boom' });

    const { result } = renderHook(() => useGapReviewCount());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current).toEqual({
      count: null,
      loading: false,
      error: 'boom',
    });
  });

  it('reports a thrown call as an error', async () => {
    mockGapReview.mockRejectedValue(new Error('ipc down'));

    const { result } = renderHook(() => useGapReviewCount());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('ipc down');
    expect(result.current.count).toBeNull();
  });
});
