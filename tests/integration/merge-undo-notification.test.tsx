/**
 * Integration Test: Merge-Undo-Notification Flow
 *
 * Tests the integration between useMergeExecution, useMergeNotifications, and useMergeUndo hooks.
 * Validates AC#3: Success notification with undo button (now via unified ToastWithProgress).
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useMergeExecution } from '../../src/renderer/src/hooks/mergeOperations/useMergeExecution';
import { useMergeNotifications } from '../../src/renderer/src/hooks/mergeOperations/useMergeNotifications';
import { useMergeUndo } from '../../src/renderer/src/hooks/mergeOperations/useMergeUndo';
import type { ServiceResult } from '../../src/ipc/createIPCClient';

// Use vi.hoisted so mocks are available when vi.mock factories run (hoisting)
const { mockCustom, mockDismiss } = vi.hoisted(() => {
  const mockCustom = vi.fn().mockReturnValue('toast-id');
  const mockDismiss = vi.fn();
  return { mockCustom, mockDismiss };
});

// Mock react-hot-toast — useToast's showProgressToast calls toast.custom()
vi.mock('react-hot-toast', () => {
  const mockToast = Object.assign(vi.fn(), {
    custom: mockCustom,
    dismiss: mockDismiss,
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
  });
  return { default: mockToast, toast: mockToast };
});

// Use the REAL useToast (overrides the global mock in vitest.setup.happydom.ts)
// because this integration test validates showProgressToast → toast.custom() flow
vi.unmock('../../src/renderer/src/hooks/app/useToast');

// Mock ToastWithProgress component
vi.mock('../../src/renderer/src/components/ui/ToastWithProgress', () => ({
  ToastWithProgress: (props: Record<string, unknown>) => props,
}));

// Mock IPC clients (production code imports mergeDirectClient from ipc/clients)
const { mockExecute, mockUndo } = vi.hoisted(() => ({
  mockExecute: vi.fn(),
  mockUndo: vi.fn(),
}));

vi.mock('../../src/renderer/src/ipc/clients', () => ({
  mergeDirectClient: {
    execute: mockExecute,
    undo: mockUndo,
  },
}));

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
    t: (key: string, options?: Record<string, unknown>) => {
      const translations: Record<string, string> = {
        'merge.success.message': `Successfully merged ${(options?.count as number) || 0} contact${(options?.count as number) !== 1 ? 's' : ''}`,
        'merge.success.undo': 'Undo',
        'merge.success.undoHint': 'You can undo this merge within 30 seconds',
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
    const { result: notificationsResult } = renderHook(() =>
      useMergeNotifications()
    );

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

    // Verify toast.custom() was called (via showProgressToast)
    expect(mockCustom).toHaveBeenCalledTimes(1);
    const [renderFn, options] = mockCustom.mock.calls[0];
    expect(options.duration).toBe(30000);

    // Get toast props via render function
    const element = renderFn({ id: 'toast-1' });
    const toastProps = element.props;
    expect(toastProps.variant).toBe('success');
    expect(typeof toastProps.onUndo).toBe('function');

    // Step 3: Simulate user clicking undo button
    await act(async () => {
      await toastProps.onUndo();
    });

    // Verify undo was executed
    await waitFor(() => {
      expect(mockUndo).toHaveBeenCalledWith('merge-123');
    });

    // Verify undo success notification was shown (another toast.custom call)
    expect(mockCustom).toHaveBeenCalledTimes(2);
    const undoRenderFn = mockCustom.mock.calls[1][0];
    const undoElement = undoRenderFn({ id: 'toast-2' });
    const undoProps = undoElement.props;
    expect(undoProps.variant).toBe('success');
    expect(undoProps.message).toBe('Merge undone successfully');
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
    const { result: notificationsResult } = renderHook(() =>
      useMergeNotifications()
    );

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

    // Get the toast and simulate undo
    const renderFn = mockCustom.mock.calls[0][0];
    const element = renderFn({ id: 'toast-2' });
    const toastProps = element.props;

    await act(async () => {
      await toastProps.onUndo();
    });

    // Verify undo was attempted
    await waitFor(() => {
      expect(mockUndo).toHaveBeenCalledWith('merge-456');
    });

    // Verify error notification was shown
    expect(mockCustom).toHaveBeenCalledTimes(2);
    const errorRenderFn = mockCustom.mock.calls[1][0];
    const errorElement = errorRenderFn({ id: 'toast-err' });
    const errorProps = errorElement.props;
    expect(errorProps.variant).toBe('error');
    expect(errorProps.message).toContain('Failed to undo merge');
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
    const { result: notificationsResult } = renderHook(() =>
      useMergeNotifications()
    );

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

    // Get toast and simulate undo
    const renderFn = mockCustom.mock.calls[0][0];
    const element = renderFn({ id: 'toast-3' });
    const toastProps = element.props;

    await act(async () => {
      await toastProps.onUndo();
    });

    // Verify navigation callback was called with first restored entity
    await waitFor(() => {
      expect(onUndoNavigate).toHaveBeenCalledWith('contact-1');
    });
  });
});
