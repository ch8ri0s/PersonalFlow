/**
 * Integration Test: Merge-Undo-Notification Flow
 *
 * Tests the integration between useMergeExecution, useMergeNotifications, and useMergeUndo hooks.
 * Validates AC#3: Success notification with undo button.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useMergeExecution } from '../../src/renderer/src/hooks/mergeOperations/useMergeExecution';
import { useMergeNotifications } from '../../src/renderer/src/hooks/mergeOperations/useMergeNotifications';
import { useMergeUndo } from '../../src/renderer/src/hooks/mergeOperations/useMergeUndo';
import type { ServiceResult } from '../../src/ipc/createIPCClient';

// Use vi.hoisted so mocks are available when vi.mock factories run (hoisting)
const { mockToast } = vi.hoisted(() => {
  const mockToast = Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    dismiss: vi.fn(),
  });
  return { mockToast };
});

// Mock react-hot-toast
vi.mock('react-hot-toast', () => ({
  default: mockToast,
  toast: mockToast,
}));

// Mock window.kg.merge IPC
const mockExecute = vi.fn();
const mockUndo = vi.fn();

// Mock logger
vi.mock('../../src/renderer/src/utils/logger', () => ({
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
      const translations: Record<string, string> = {
        'merge.success.message': `Successfully merged ${options?.count || 0} contact${options?.count !== 1 ? 's' : ''}`,
        'merge.success.undo': 'Undo',
        'merge.success.description': 'You can undo this action within 30 seconds',
        'merge.error.message': 'Merge failed',
        'merge.undo.error': 'Failed to undo merge',
        'merge.undo.success': 'Merge undone successfully',
      };
      return translations[key] || key;
    },
  }),
}));

describe('Integration: Merge-Undo-Notification Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Setup window.kg.merge mock
    (window as any).kg = {
      merge: {
        execute: mockExecute,
        undo: mockUndo,
      },
    };
  });

  afterEach(() => {
    delete (window as any).kg;
  });

  it('should execute merge → show success notification → execute undo → show undo success', async () => {
    // Setup: Mock successful merge response
    mockExecute.mockResolvedValue({
      success: true,
      data: {
        merged_entity: { id: 'contact-merged', type: 'Contact' },
        merge_history_id: 'merge-123',
        deleted_entity_ids: ['contact-2'],
        relationships_transferred: 5,
      },
    } as ServiceResult<any>);

    // Setup: Mock successful undo response
    mockUndo.mockResolvedValue({
      success: true,
      data: {
        restored_entities: [
          { id: 'contact-1', type: 'Contact' },
          { id: 'contact-2', type: 'Contact' },
        ],
        deleted_merged_entity_id: 'contact-merged',
        relationships_restored: 5,
      },
    } as ServiceResult<any>);

    // Render hooks
    const { result: executionResult } = renderHook(() => useMergeExecution());
    const { result: notificationsResult } = renderHook(() => useMergeNotifications());
    const { result: undoResult } = renderHook(() => useMergeUndo());

    // Step 1: Execute merge
    let mergeResult: any;
    await act(async () => {
      mergeResult = await executionResult.current.executeMerge({
        primaryEntityId: 'contact-1',
        duplicateEntityIds: ['contact-2'],
        fieldSelections: { first_name: 'contact-1' },
      });
    });

    // Verify merge executed
    expect(mockExecute).toHaveBeenCalledWith({
      primaryEntityId: 'contact-1',
      duplicateEntityIds: ['contact-2'],
      fieldSelections: { first_name: 'contact-1' },
      createSnapshot: true,
    });
    expect(mergeResult).toBeTruthy();
    expect(mergeResult.merge_history_id).toBe('merge-123');

    // Step 2: Show success notification
    act(() => {
      notificationsResult.current.showMergeSuccess({
        mergeResult: {
          merge_history_id: mergeResult.merge_history_id,
          deleted_entity_ids: mergeResult.deleted_entity_ids,
        },
      });
    });

    // Verify toast() was called with render function and duration
    expect(mockToast).toHaveBeenCalledWith(
      expect.any(Function),
      { duration: 30000 }
    );

    // Step 3: Simulate user clicking undo button
    const renderFn = mockToast.mock.calls[0][0];
    const jsxResult = renderFn({ id: 'toast-1' });
    const undoButton = jsxResult.props.children[2];

    await act(async () => {
      await undoButton.props.onClick();
    });

    // Verify undo was executed
    await waitFor(() => {
      expect(mockUndo).toHaveBeenCalledWith('merge-123');
    });

    // Verify undo success notification was shown
    expect(mockToast.success).toHaveBeenCalledWith('Merge undone successfully', {
      duration: 3000,
    });
  });

  it('should handle undo failure with error notification', async () => {
    // Setup: Mock successful merge response
    mockExecute.mockResolvedValue({
      success: true,
      data: {
        merged_entity: { id: 'contact-merged', type: 'Contact' },
        merge_history_id: 'merge-456',
        deleted_entity_ids: ['contact-2', 'contact-3'],
        relationships_transferred: 8,
      },
    } as ServiceResult<any>);

    // Setup: Mock failed undo response
    mockUndo.mockResolvedValue({
      success: false,
      error: 'Undo window expired',
    } as ServiceResult<any>);

    // Render hooks
    const { result: executionResult } = renderHook(() => useMergeExecution());
    const { result: notificationsResult } = renderHook(() => useMergeNotifications());

    // Step 1: Execute merge
    let mergeResult: any;
    await act(async () => {
      mergeResult = await executionResult.current.executeMerge({
        primaryEntityId: 'contact-1',
        duplicateEntityIds: ['contact-2', 'contact-3'],
        fieldSelections: { first_name: 'contact-1' },
      });
    });

    expect(mergeResult).toBeTruthy();

    // Step 2: Show success notification
    act(() => {
      notificationsResult.current.showMergeSuccess({
        mergeResult: {
          merge_history_id: mergeResult.merge_history_id,
          deleted_entity_count: 2,
        },
      });
    });

    // Verify toast was called
    expect(mockToast).toHaveBeenCalledWith(
      expect.any(Function),
      { duration: 30000 }
    );

    // Step 3: Simulate user clicking undo button
    const renderFn = mockToast.mock.calls[0][0];
    const jsxResult = renderFn({ id: 'toast-2' });
    const undoButton = jsxResult.props.children[2];

    await act(async () => {
      await undoButton.props.onClick();
    });

    // Verify undo was attempted
    await waitFor(() => {
      expect(mockUndo).toHaveBeenCalledWith('merge-456');
    });

    // Verify error notification was shown
    // Source: toast.error(`${t('merge.undo.error')}: ${t('merge.undo.error')}`, { duration: 5000 })
    // When undo returns null, showUndoError is called with t('merge.undo.error') = 'Failed to undo merge'
    expect(mockToast.error).toHaveBeenCalledWith(
      'Failed to undo merge: Failed to undo merge',
      { duration: 5000 }
    );
  });

  it('should handle onNavigate callback after successful undo', async () => {
    // Setup: Mock successful merge response
    mockExecute.mockResolvedValue({
      success: true,
      data: {
        merged_entity: { id: 'contact-merged', type: 'Contact' },
        merge_history_id: 'merge-789',
        deleted_entity_ids: ['contact-2'],
        relationships_transferred: 3,
      },
    } as ServiceResult<any>);

    // Setup: Mock successful undo response
    mockUndo.mockResolvedValue({
      success: true,
      data: {
        restored_entities: [
          { id: 'contact-1', type: 'Contact' },
          { id: 'contact-2', type: 'Contact' },
        ],
        deleted_merged_entity_id: 'contact-merged',
        relationships_restored: 3,
      },
    } as ServiceResult<any>);

    // Render hooks
    const { result: executionResult } = renderHook(() => useMergeExecution());
    const { result: notificationsResult } = renderHook(() => useMergeNotifications());

    // Step 1: Execute merge
    let mergeResult: any;
    await act(async () => {
      mergeResult = await executionResult.current.executeMerge({
        primaryEntityId: 'contact-1',
        duplicateEntityIds: ['contact-2'],
        fieldSelections: {},
      });
    });

    // Step 2: Show success notification with navigation callback
    const onUndoNavigate = vi.fn();
    act(() => {
      notificationsResult.current.showMergeSuccess({
        mergeResult: {
          merge_history_id: mergeResult.merge_history_id,
          deleted_entity_count: 1,
        },
        onUndoNavigate,
      });
    });

    // Step 3: Simulate user clicking undo button
    const renderFn = mockToast.mock.calls[0][0];
    const jsxResult = renderFn({ id: 'toast-3' });
    const undoButton = jsxResult.props.children[2];

    await act(async () => {
      await undoButton.props.onClick();
    });

    // Verify navigation callback was called with first restored entity
    await waitFor(() => {
      expect(onUndoNavigate).toHaveBeenCalledWith('contact-1');
    });
  });
});
