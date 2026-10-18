// SPDX-License-Identifier: EUPL-1.2
/**
 * useReconnectSuggestions — slice 1-reconnect-ui (AC-001): the renderer
 * consumer of `relationship:getEngagementSuggestions`. A failure reports an
 * error, never an empty list.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const { mockGetEngagementSuggestions } = vi.hoisted(() => ({
  mockGetEngagementSuggestions: vi.fn(),
}));

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  relationshipClient: {
    getEngagementSuggestions: mockGetEngagementSuggestions,
  },
}));

import { useReconnectSuggestions } from '../../../../src/renderer/src/hooks/domain/useReconnectSuggestions';

const suggestion = { id: 's1', contactId: 'c1' };

beforeEach(() => {
  mockGetEngagementSuggestions.mockReset();
});

describe('useReconnectSuggestions', () => {
  it('loads suggestions with the requested limit', async () => {
    mockGetEngagementSuggestions.mockResolvedValue({
      success: true,
      data: [suggestion],
    });

    const { result } = renderHook(() => useReconnectSuggestions(10));

    expect(result.current).toEqual({
      suggestions: [],
      loading: true,
      error: null,
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current).toEqual({
      suggestions: [suggestion],
      loading: false,
      error: null,
    });
    expect(mockGetEngagementSuggestions).toHaveBeenCalledWith({ limit: 10 });
  });

  it('reports a failed result as an error, not an empty list', async () => {
    mockGetEngagementSuggestions.mockResolvedValue({
      success: false,
      error: 'boom',
    });

    const { result } = renderHook(() => useReconnectSuggestions(10));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('boom');
    expect(result.current.suggestions).toEqual([]);
  });

  it('reports a thrown call as an error', async () => {
    mockGetEngagementSuggestions.mockRejectedValue(new Error('ipc down'));

    const { result } = renderHook(() => useReconnectSuggestions(10));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('ipc down');
  });

  it('reports a success without data as an error', async () => {
    mockGetEngagementSuggestions.mockResolvedValue({ success: true });

    const { result } = renderHook(() => useReconnectSuggestions(10));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).not.toBeNull();
  });
});
