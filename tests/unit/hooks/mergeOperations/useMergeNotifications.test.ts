/**
 * Unit Tests: useMergeNotifications Hook
 *
 * Tests the merge notification hook behavior including success toasts with undo functionality.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useMergeNotifications } from '../../../../src/renderer/src/hooks/mergeOperations/useMergeNotifications';
import * as sonner from 'sonner';

// Mock sonner toast
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock useMergeUndo hook
const mockUndoMerge = vi.fn();
vi.mock('../../../../src/renderer/src/hooks/mergeOperations/useMergeUndo', () => ({
  useMergeUndo: () => ({
    undoMerge: mockUndoMerge,
    isLoading: false,
    error: null,
    clearError: vi.fn(),
  }),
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

// Mock i18n
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: any) => {
      if (key === 'merge.success.message') {
        return `Successfully merged ${options?.count || 0} contact${options?.count !== 1 ? 's' : ''}`;
      }
      if (key === 'merge.success.undo') {
        return 'Undo';
      }
      if (key === 'merge.success.description') {
        return 'You can undo this action within 30 seconds';
      }
      if (key === 'merge.error.message') {
        return 'Merge failed';
      }
      if (key === 'merge.undo.error') {
        return 'Failed to undo merge';
      }
      if (key === 'merge.undo.success') {
        return 'Merge undone successfully';
      }
      return key;
    },
  }),
}));

describe('useMergeNotifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should show merge success notification', () => {
    const { result } = renderHook(() => useMergeNotifications());

    const mergeResult = {
      merge_history_id: 'merge-123',
      deleted_entity_count: 2,
    };

    result.current.showMergeSuccess({ mergeResult });

    expect(sonner.toast.success).toHaveBeenCalledWith(
      'Successfully merged 2 contacts',
      expect.objectContaining({
        duration: 30000,
        description: 'You can undo this action within 30 seconds',
        action: expect.objectContaining({
          label: 'Undo',
        }),
      })
    );
  });

  it('should handle undo action from success toast', async () => {
    mockUndoMerge.mockResolvedValue({
      restored_entities: [{ id: 'contact-1' }, { id: 'contact-2' }],
      deleted_merged_entity_id: 'contact-merged',
      relationships_restored: 5,
    });

    const { result } = renderHook(() => useMergeNotifications());

    const mergeResult = {
      merge_history_id: 'merge-123',
      deleted_entity_count: 2,
    };

    result.current.showMergeSuccess({ mergeResult });

    // Get the action.onClick callback
    const successCall = (sonner.toast.success as any).mock.calls[0];
    const onClickAction = successCall[1].action.onClick;

    // Call the undo action
    await onClickAction();

    await waitFor(() => {
      expect(mockUndoMerge).toHaveBeenCalledWith('merge-123');
    });

    // Should show undo success toast
    expect(sonner.toast.success).toHaveBeenCalledWith('Merge undone successfully', {
      duration: 3000,
    });
  });

  it('should handle undo error from success toast', async () => {
    mockUndoMerge.mockResolvedValue(null);

    const { result } = renderHook(() => useMergeNotifications());

    const mergeResult = {
      merge_history_id: 'merge-123',
      deleted_entity_count: 1,
    };

    result.current.showMergeSuccess({ mergeResult });

    // Get the action.onClick callback
    const successCall = (sonner.toast.success as any).mock.calls[0];
    const onClickAction = successCall[1].action.onClick;

    // Call the undo action
    await onClickAction();

    await waitFor(() => {
      expect(mockUndoMerge).toHaveBeenCalledWith('merge-123');
    });

    // Should show undo error toast
    expect(sonner.toast.error).toHaveBeenCalledWith(
      'Failed to undo merge',
      expect.objectContaining({
        description: 'Failed to undo merge',
        duration: 5000,
      })
    );
  });

  it('should call onUndoNavigate after successful undo', async () => {
    mockUndoMerge.mockResolvedValue({
      restored_entities: [{ id: 'contact-1' }],
      deleted_merged_entity_id: 'contact-merged',
      relationships_restored: 3,
    });

    const onUndoNavigate = vi.fn();
    const { result } = renderHook(() => useMergeNotifications());

    const mergeResult = {
      merge_history_id: 'merge-123',
      deleted_entity_count: 1,
    };

    result.current.showMergeSuccess({ mergeResult, onUndoNavigate });

    // Get the action.onClick callback
    const successCall = (sonner.toast.success as any).mock.calls[0];
    const onClickAction = successCall[1].action.onClick;

    // Call the undo action
    await onClickAction();

    await waitFor(() => {
      expect(onUndoNavigate).toHaveBeenCalled();
    });
  });

  it('should show merge error notification', () => {
    const { result } = renderHook(() => useMergeNotifications());

    result.current.showMergeError('Cannot merge entities of different types');

    expect(sonner.toast.error).toHaveBeenCalledWith('Merge failed', {
      description: 'Cannot merge entities of different types',
      duration: 5000,
    });
  });

  it('should show undo success notification', () => {
    const { result } = renderHook(() => useMergeNotifications());

    result.current.showUndoSuccess();

    expect(sonner.toast.success).toHaveBeenCalledWith('Merge undone successfully', {
      duration: 3000,
    });
  });

  it('should show undo error notification', () => {
    const { result } = renderHook(() => useMergeNotifications());

    result.current.showUndoError('Undo window expired');

    expect(sonner.toast.error).toHaveBeenCalledWith('Failed to undo merge', {
      description: 'Undo window expired',
      duration: 5000,
    });
  });

  it('should use deleted_entity_ids length if deleted_entity_count not provided', () => {
    const { result } = renderHook(() => useMergeNotifications());

    const mergeResult = {
      merge_history_id: 'merge-123',
      deleted_entity_ids: ['contact-2', 'contact-3', 'contact-4'],
    };

    result.current.showMergeSuccess({ mergeResult });

    expect(sonner.toast.success).toHaveBeenCalledWith(
      'Successfully merged 3 contacts',
      expect.any(Object)
    );
  });
});
