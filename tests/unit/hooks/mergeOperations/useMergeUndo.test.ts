/**
 * Unit Tests: useMergeUndo Hook
 *
 * Tests the merge undo hook behavior including undo execution and canUndo checks.
 * Story 4.4: Undo Contact Merge
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useMergeUndo } from '../../../../src/renderer/src/hooks/mergeOperations/useMergeUndo';

// Mock IPC clients (production code imports mergeDirectClient from ipc/clients)
const mockMergeApi = vi.hoisted(() => ({
  undo: vi.fn(),
  canUndo: vi.fn(),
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

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useMergeUndo', () => {
  describe('undoMerge', () => {
    it('should return undo result on success', async () => {
      const undoResult = {
        restored_entities: [{ id: 'contact-1' }, { id: 'contact-2' }],
        deleted_merged_entity_id: 'contact-merged',
        relationships_restored: 5,
      };

      mockMergeApi.undo.mockResolvedValue({
        success: true,
        data: undoResult,
      });

      const { result } = renderHook(() => useMergeUndo());

      let returnValue: any;
      await act(async () => {
        returnValue = await result.current.undoMerge('merge-123');
      });

      expect(returnValue).toEqual(undoResult);
      expect(result.current.error).toBeNull();
      expect(result.current.isLoading).toBe(false);
      expect(mockMergeApi.undo).toHaveBeenCalledWith('merge-123');
    });

    it('should set error on failure response', async () => {
      mockMergeApi.undo.mockResolvedValue({
        success: false,
        error: 'Merge already undone',
      });

      const { result } = renderHook(() => useMergeUndo());

      let returnValue: any;
      await act(async () => {
        returnValue = await result.current.undoMerge('merge-123');
      });

      expect(returnValue).toBeNull();
      expect(result.current.error).toBe('Merge already undone');
    });

    it('should handle exception during undo', async () => {
      mockMergeApi.undo.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() => useMergeUndo());

      let returnValue: any;
      await act(async () => {
        returnValue = await result.current.undoMerge('merge-123');
      });

      expect(returnValue).toBeNull();
      expect(result.current.error).toBe('Network error');
    });

    it('should set isLoading during operation', async () => {
      let resolveUndo: any;
      mockMergeApi.undo.mockReturnValue(
        new Promise((resolve) => {
          resolveUndo = resolve;
        })
      );

      const { result } = renderHook(() => useMergeUndo());

      let promise: Promise<any>;
      act(() => {
        promise = result.current.undoMerge('merge-123');
      });

      // Should be loading while promise is pending
      expect(result.current.isLoading).toBe(true);

      await act(async () => {
        resolveUndo({ success: true, data: { restored_entities: [] } });
        await promise!;
      });

      expect(result.current.isLoading).toBe(false);
    });
  });

  describe('canUndoMerge', () => {
    it('should return can_undo result on success', async () => {
      const canUndoResult = {
        can_undo: true,
        expires_at: '2026-05-10T10:00:00Z',
      };

      mockMergeApi.canUndo.mockResolvedValue({
        success: true,
        data: canUndoResult,
      });

      const { result } = renderHook(() => useMergeUndo());

      let returnValue: any;
      await act(async () => {
        returnValue = await result.current.canUndoMerge('merge-123');
      });

      expect(returnValue).toEqual(canUndoResult);
      expect(result.current.error).toBeNull();
      expect(mockMergeApi.canUndo).toHaveBeenCalledWith('merge-123');
    });

    it('should return can_undo: false when not undoable', async () => {
      mockMergeApi.canUndo.mockResolvedValue({
        success: true,
        data: {
          can_undo: false,
          reason: 'Snapshots have expired',
        },
      });

      const { result } = renderHook(() => useMergeUndo());

      let returnValue: any;
      await act(async () => {
        returnValue = await result.current.canUndoMerge('merge-123');
      });

      expect(returnValue?.can_undo).toBe(false);
      expect(returnValue?.reason).toBe('Snapshots have expired');
    });

    it('should set error on failure response', async () => {
      mockMergeApi.canUndo.mockResolvedValue({
        success: false,
        error: 'Service unavailable',
      });

      const { result } = renderHook(() => useMergeUndo());

      let returnValue: any;
      await act(async () => {
        returnValue = await result.current.canUndoMerge('merge-123');
      });

      expect(returnValue).toBeNull();
      expect(result.current.error).toBe('Service unavailable');
    });
  });

  describe('clearError', () => {
    it('should clear error state', async () => {
      mockMergeApi.undo.mockResolvedValue({
        success: false,
        error: 'Some error',
      });

      const { result } = renderHook(() => useMergeUndo());

      await act(async () => {
        await result.current.undoMerge('merge-123');
      });

      expect(result.current.error).toBe('Some error');

      act(() => {
        result.current.clearError();
      });

      expect(result.current.error).toBeNull();
    });
  });
});
