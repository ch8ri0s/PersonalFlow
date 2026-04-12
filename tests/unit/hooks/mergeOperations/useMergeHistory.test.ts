/**
 * Unit Tests: useMergeHistory Hook
 *
 * Tests the merge history hook behavior including fetching and pagination.
 * Story 4.4: Undo Contact Merge
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useMergeHistory } from '../../../../src/renderer/src/hooks/mergeOperations/useMergeHistory';

// Mock IPC clients (production code imports mergeDirectClient from ipc/clients)
const mockMergeApi = vi.hoisted(() => ({
  getHistory: vi.fn(),
  getRecent: vi.fn(),
}));

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  mergeDirectClient: mockMergeApi,
}));

// Mock logger
vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

const baseMergeHistory = {
  id: 'merge-1',
  source_entity_ids: ['contact-a', 'contact-b'],
  source_entity_type: 'Contact',
  target_entity_id: 'contact-merged',
  field_selections: {},
  relationship_handling: null,
  merged_by: 'user-1',
  merged_at: '2026-02-10T10:00:00Z',
  merge_strategy: 'manual',
  is_undone: false,
  undone_at: null,
  undone_by: null,
  undo_reason: null,
  duplicate_group_id: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useMergeHistory', () => {
  describe('getMergeHistory', () => {
    it('should fetch and store merge history', async () => {
      mockMergeApi.getHistory.mockResolvedValue({
        success: true,
        data: {
          history: [baseMergeHistory],
          total_count: 1,
          has_more: false,
        },
      });

      const { result } = renderHook(() => useMergeHistory());

      await act(async () => {
        await result.current.getMergeHistory();
      });

      expect(result.current.mergeHistory).toHaveLength(1);
      expect(result.current.mergeHistory[0].id).toBe('merge-1');
      expect(result.current.totalCount).toBe(1);
      expect(result.current.hasMore).toBe(false);
      expect(result.current.isLoading).toBe(false);
    });

    it('should pass entityId to API', async () => {
      mockMergeApi.getHistory.mockResolvedValue({
        success: true,
        data: { history: [], total_count: 0, has_more: false },
      });

      const { result } = renderHook(() => useMergeHistory());

      await act(async () => {
        await result.current.getMergeHistory({ entityId: 'contact-1' });
      });

      expect(mockMergeApi.getHistory).toHaveBeenCalledWith({
        entityId: 'contact-1',
        limit: 50,
        offset: 0,
      });
    });

    it('should pass pagination params to API', async () => {
      mockMergeApi.getHistory.mockResolvedValue({
        success: true,
        data: { history: [], total_count: 100, has_more: true },
      });

      const { result } = renderHook(() => useMergeHistory());

      await act(async () => {
        await result.current.getMergeHistory({ limit: 20, offset: 40 });
      });

      expect(mockMergeApi.getHistory).toHaveBeenCalledWith({
        entityId: undefined,
        limit: 20,
        offset: 40,
      });
      expect(result.current.hasMore).toBe(true);
    });

    it('should set error on failure', async () => {
      mockMergeApi.getHistory.mockResolvedValue({
        success: false,
        error: 'Database unavailable',
      });

      const { result } = renderHook(() => useMergeHistory());

      await act(async () => {
        await result.current.getMergeHistory();
      });

      expect(result.current.error).toBe('Database unavailable');
      expect(result.current.mergeHistory).toHaveLength(0);
    });

    it('should handle exception during fetch', async () => {
      mockMergeApi.getHistory.mockRejectedValue(new Error('Network timeout'));

      const { result } = renderHook(() => useMergeHistory());

      await act(async () => {
        await result.current.getMergeHistory();
      });

      expect(result.current.error).toBe('Network timeout');
    });
  });

  describe('getRecentMerges', () => {
    it('should fetch and store recent merges', async () => {
      mockMergeApi.getRecent.mockResolvedValue({
        success: true,
        data: { history: [baseMergeHistory] },
      });

      const { result } = renderHook(() => useMergeHistory());

      await act(async () => {
        await result.current.getRecentMerges();
      });

      expect(result.current.recentMerges).toHaveLength(1);
      expect(result.current.isLoading).toBe(false);
    });

    it('should pass custom limit', async () => {
      mockMergeApi.getRecent.mockResolvedValue({
        success: true,
        data: [],
      });

      const { result } = renderHook(() => useMergeHistory());

      await act(async () => {
        await result.current.getRecentMerges(25);
      });

      expect(mockMergeApi.getRecent).toHaveBeenCalledWith(25);
    });

    it('should set error on failure', async () => {
      mockMergeApi.getRecent.mockResolvedValue({
        success: false,
        error: 'Service not available',
      });

      const { result } = renderHook(() => useMergeHistory());

      await act(async () => {
        await result.current.getRecentMerges();
      });

      expect(result.current.error).toBe('Service not available');
    });
  });

  describe('clearError', () => {
    it('should clear error state', async () => {
      mockMergeApi.getHistory.mockResolvedValue({
        success: false,
        error: 'Some error',
      });

      const { result } = renderHook(() => useMergeHistory());

      await act(async () => {
        await result.current.getMergeHistory();
      });

      expect(result.current.error).toBe('Some error');

      act(() => {
        result.current.clearError();
      });

      expect(result.current.error).toBeNull();
    });
  });
});
