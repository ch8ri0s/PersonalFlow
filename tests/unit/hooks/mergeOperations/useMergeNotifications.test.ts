/**
 * Unit Tests: useMergeNotifications Hook
 *
 * Tests the merge notification hook behavior including success toasts with undo functionality.
 * Mocks useToast directly to isolate the hook's logic from toast rendering internals.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useMergeNotifications } from '../../../../src/renderer/src/hooks/mergeOperations/useMergeNotifications';

// Use vi.hoisted so mocks are available when vi.mock factories run (hoisting)
const { mockSuccess, mockError, mockSuccessWithUndo, mockUndoMerge } =
  vi.hoisted(() => {
    const mockSuccess = vi.fn();
    const mockError = vi.fn();
    const mockSuccessWithUndo = vi.fn();
    const mockUndoMerge = vi.fn();
    return { mockSuccess, mockError, mockSuccessWithUndo, mockUndoMerge };
  });

// Mock useToast — this is what useMergeNotifications consumes
vi.mock('../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({
    success: mockSuccess,
    error: mockError,
    successWithUndo: mockSuccessWithUndo,
    info: vi.fn(),
    warning: vi.fn(),
    loading: vi.fn(),
    promise: vi.fn(),
    dismiss: vi.fn(),
    custom: vi.fn(),
  }),
}));

// Mock useMergeUndo hook
vi.mock(
  '../../../../src/renderer/src/hooks/mergeOperations/useMergeUndo',
  () => ({
    useMergeUndo: () => ({
      undoMerge: mockUndoMerge,
      isLoading: false,
      error: null,
      clearError: vi.fn(),
    }),
  })
);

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
    t: (key: string, options?: Record<string, unknown>) => {
      if (key === 'merge.success.message') {
        const count = (options?.count as number) || 0;
        return `Successfully merged ${count} contact${count !== 1 ? 's' : ''}`;
      }
      if (key === 'merge.success.undo') return 'Undo';
      if (key === 'merge.success.undoHint')
        return 'You can undo this merge within 30 seconds';
      if (key === 'merge.error.message') return 'Merge failed';
      if (key === 'merge.undo.error') return 'Failed to undo merge';
      if (key === 'merge.undo.success') return 'Merge undone successfully';
      return key;
    },
  }),
}));

describe('useMergeNotifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should show merge success notification with undo via successWithUndo', () => {
    const { result } = renderHook(() => useMergeNotifications());

    const mergeResult = {
      merge_history_id: 'merge-123',
      deleted_entity_count: 2,
    };

    result.current.showMergeSuccess({ mergeResult });

    expect(mockSuccessWithUndo).toHaveBeenCalledTimes(1);
    const [message, onUndo, options] = mockSuccessWithUndo.mock.calls[0];
    expect(message).toBe('Successfully merged 2 contacts');
    expect(typeof onUndo).toBe('function');
    expect(options.duration).toBe(30000);
    expect(options.undoLabel).toBe('Undo');
    expect(options.description).toBe(
      'You can undo this merge within 30 seconds'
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

    // Extract the onUndo callback and invoke it
    const onUndo = mockSuccessWithUndo.mock.calls[0][1];
    await onUndo();

    await waitFor(() => {
      expect(mockUndoMerge).toHaveBeenCalledWith('merge-123');
    });

    // Should show undo success notification
    expect(mockSuccess).toHaveBeenCalledWith('Merge undone successfully', {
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

    // Extract the onUndo callback and invoke it
    const onUndo = mockSuccessWithUndo.mock.calls[0][1];
    await onUndo();

    await waitFor(() => {
      expect(mockUndoMerge).toHaveBeenCalledWith('merge-123');
    });

    // Should show undo error notification
    expect(mockError).toHaveBeenCalledTimes(1);
    expect(mockError.mock.calls[0][0]).toContain('Failed to undo merge');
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

    const onUndo = mockSuccessWithUndo.mock.calls[0][1];
    await onUndo();

    await waitFor(() => {
      expect(onUndoNavigate).toHaveBeenCalledWith('contact-1');
    });
  });

  it('should show merge error notification', () => {
    const { result } = renderHook(() => useMergeNotifications());

    result.current.showMergeError('Cannot merge entities of different types');

    expect(mockError).toHaveBeenCalledTimes(1);
    expect(mockError.mock.calls[0][0]).toBe(
      'Merge failed: Cannot merge entities of different types'
    );
    expect(mockError.mock.calls[0][1]).toEqual({ duration: 5000 });
  });

  it('should show undo success notification', () => {
    const { result } = renderHook(() => useMergeNotifications());

    result.current.showUndoSuccess();

    expect(mockSuccess).toHaveBeenCalledTimes(1);
    expect(mockSuccess.mock.calls[0][0]).toBe('Merge undone successfully');
    expect(mockSuccess.mock.calls[0][1]).toEqual({ duration: 3000 });
  });

  it('should show undo error notification', () => {
    const { result } = renderHook(() => useMergeNotifications());

    result.current.showUndoError('Undo window expired');

    expect(mockError).toHaveBeenCalledTimes(1);
    expect(mockError.mock.calls[0][0]).toBe(
      'Failed to undo merge: Undo window expired'
    );
    expect(mockError.mock.calls[0][1]).toEqual({ duration: 5000 });
  });

  it('should use deleted_entity_ids length if deleted_entity_count not provided', () => {
    const { result } = renderHook(() => useMergeNotifications());

    const mergeResult = {
      merge_history_id: 'merge-123',
      deleted_entity_ids: ['contact-2', 'contact-3', 'contact-4'],
    };

    result.current.showMergeSuccess({ mergeResult });

    expect(mockSuccessWithUndo).toHaveBeenCalledTimes(1);
    const message = mockSuccessWithUndo.mock.calls[0][0];
    expect(message).toBe('Successfully merged 3 contacts');
  });
});
