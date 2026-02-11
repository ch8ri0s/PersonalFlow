/**
 * Unit Tests: useMergeNotifications Hook
 *
 * Tests the merge notification hook behavior including success toasts with undo functionality.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useMergeNotifications } from '../../../../src/renderer/src/hooks/mergeOperations/useMergeNotifications';

// Use vi.hoisted so mocks are available when vi.mock factories run (hoisting)
const { mockToast, mockUndoMerge } = vi.hoisted(() => {
  const mockToast = Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    dismiss: vi.fn(),
  });
  const mockUndoMerge = vi.fn();
  return { mockToast, mockUndoMerge };
});

// Mock react-hot-toast
vi.mock('react-hot-toast', () => ({
  default: mockToast,
  toast: mockToast,
}));

// Mock useMergeUndo hook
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

    // Source calls toast(renderFn, { duration: 30000 })
    expect(mockToast).toHaveBeenCalledWith(
      expect.any(Function),
      { duration: 30000 }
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

    // The first arg to toast() is the render function
    const renderFn = mockToast.mock.calls[0][0];
    expect(typeof renderFn).toBe('function');

    // Invoke the render function with a mock toast instance
    const jsxResult = renderFn({ id: 'toast-1' });

    // Children are [message, ' ', <button>]
    const undoButton = jsxResult.props.children[2];
    expect(undoButton.props.children).toBe('Undo');

    // Click the undo button
    await undoButton.props.onClick();

    await waitFor(() => {
      expect(mockUndoMerge).toHaveBeenCalledWith('merge-123');
    });

    // Should dismiss the toast and show undo success
    expect(mockToast.dismiss).toHaveBeenCalledWith('toast-1');
    expect(mockToast.success).toHaveBeenCalledWith('Merge undone successfully', {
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

    // Get the render function and invoke it
    const renderFn = mockToast.mock.calls[0][0];
    const jsxResult = renderFn({ id: 'toast-2' });
    const undoButton = jsxResult.props.children[2];

    // Click the undo button
    await undoButton.props.onClick();

    await waitFor(() => {
      expect(mockUndoMerge).toHaveBeenCalledWith('merge-123');
    });

    // Should show undo error toast
    expect(mockToast.error).toHaveBeenCalledWith(
      'Failed to undo merge: Failed to undo merge',
      { duration: 5000 }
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

    // Get the render function and invoke it
    const renderFn = mockToast.mock.calls[0][0];
    const jsxResult = renderFn({ id: 'toast-3' });
    const undoButton = jsxResult.props.children[2];

    // Click the undo button
    await undoButton.props.onClick();

    await waitFor(() => {
      expect(onUndoNavigate).toHaveBeenCalledWith('contact-1');
    });
  });

  it('should show merge error notification', () => {
    const { result } = renderHook(() => useMergeNotifications());

    result.current.showMergeError('Cannot merge entities of different types');

    // Source: toast.error(`${t('merge.error.message')}: ${error}`, { duration: 5000 })
    expect(mockToast.error).toHaveBeenCalledWith(
      'Merge failed: Cannot merge entities of different types',
      { duration: 5000 }
    );
  });

  it('should show undo success notification', () => {
    const { result } = renderHook(() => useMergeNotifications());

    result.current.showUndoSuccess();

    expect(mockToast.success).toHaveBeenCalledWith('Merge undone successfully', {
      duration: 3000,
    });
  });

  it('should show undo error notification', () => {
    const { result } = renderHook(() => useMergeNotifications());

    result.current.showUndoError('Undo window expired');

    // Source: toast.error(`${t('merge.undo.error')}: ${error}`, { duration: 5000 })
    expect(mockToast.error).toHaveBeenCalledWith(
      'Failed to undo merge: Undo window expired',
      { duration: 5000 }
    );
  });

  it('should use deleted_entity_ids length if deleted_entity_count not provided', () => {
    const { result } = renderHook(() => useMergeNotifications());

    const mergeResult = {
      merge_history_id: 'merge-123',
      deleted_entity_ids: ['contact-2', 'contact-3', 'contact-4'],
    };

    result.current.showMergeSuccess({ mergeResult });

    // toast() is called with a render function — we verify the call happened
    expect(mockToast).toHaveBeenCalledWith(
      expect.any(Function),
      { duration: 30000 }
    );

    // Invoke the render fn to check the message contains "3 contacts"
    const renderFn = mockToast.mock.calls[0][0];
    const jsxResult = renderFn({ id: 'toast-4' });
    // The message is the first child of <span>
    expect(jsxResult.props.children[0]).toBe('Successfully merged 3 contacts');
  });
});
