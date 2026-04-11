import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock entityDirectClient
const mockEntityDirectClient = vi.hoisted(() => ({
  getCascadeImpact: vi.fn(),
  delete: vi.fn(),
  restore: vi.fn(),
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  entityDirectClient: mockEntityDirectClient,
}));

import {
  useContactDelete,
  UNDO_WINDOW_MS,
  DELETE_ERROR_KEYS,
} from '../../../src/renderer/src/hooks/domain/useContactDelete';

describe('useContactDelete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('initialization', () => {
    it('should initialize with default values', () => {
      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      expect(result.current.deleteDialogOpen).toBe(false);
      expect(result.current.isDeleting).toBe(false);
      expect(result.current.isLoadingCascadeImpact).toBe(false);
      expect(result.current.cascadeImpact).toBeNull();
      expect(result.current.cascadeImpactError).toBe(false);
      expect(result.current.canUndo).toBe(false);
      expect(result.current.undoTimeRemaining).toBe(0);
    });
  });

  describe('handleDeleteDialogOpenChange', () => {
    it('should open dialog and fetch cascade impact', async () => {
      mockEntityDirectClient.getCascadeImpact.mockResolvedValue({
        success: true,
        data: { relationCount: 5, observationCount: 10 },
      });

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteDialogOpenChange(true);
      });

      expect(result.current.deleteDialogOpen).toBe(true);
      expect(mockEntityDirectClient.getCascadeImpact).toHaveBeenCalledWith({
        id: 'test-id',
      });
      expect(result.current.cascadeImpact).toEqual({
        relationCount: 5,
        observationCount: 10,
      });
    });

    it('should close dialog and clear cascade impact', async () => {
      mockEntityDirectClient.getCascadeImpact.mockResolvedValue({
        success: true,
        data: { relationCount: 5, observationCount: 10 },
      });

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      // Open dialog first
      await act(async () => {
        await result.current.handleDeleteDialogOpenChange(true);
      });

      expect(result.current.cascadeImpact).not.toBeNull();

      // Close dialog
      await act(async () => {
        await result.current.handleDeleteDialogOpenChange(false);
      });

      expect(result.current.deleteDialogOpen).toBe(false);
      expect(result.current.cascadeImpact).toBeNull();
    });

    it('should not fetch cascade impact if contactId is undefined', async () => {
      const { result } = renderHook(() =>
        useContactDelete({ contactId: undefined, contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteDialogOpenChange(true);
      });

      expect(mockEntityDirectClient.getCascadeImpact).not.toHaveBeenCalled();
    });

    it('should set cascadeImpactError when fetch fails', async () => {
      mockEntityDirectClient.getCascadeImpact.mockRejectedValue(
        new Error('Network error')
      );

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteDialogOpenChange(true);
      });

      expect(result.current.cascadeImpactError).toBe(true);
      expect(result.current.cascadeImpact).toBeNull();
      expect(result.current.isLoadingCascadeImpact).toBe(false);
    });

    it('should set cascadeImpactError when API returns unsuccessful response', async () => {
      mockEntityDirectClient.getCascadeImpact.mockResolvedValue({
        success: false,
        error: 'Entity not found',
      });

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteDialogOpenChange(true);
      });

      expect(result.current.cascadeImpactError).toBe(true);
      expect(result.current.cascadeImpact).toBeNull();
    });

    it('should clear cascadeImpactError when dialog is closed', async () => {
      mockEntityDirectClient.getCascadeImpact.mockRejectedValue(
        new Error('Network error')
      );

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      // Open dialog and trigger error
      await act(async () => {
        await result.current.handleDeleteDialogOpenChange(true);
      });

      expect(result.current.cascadeImpactError).toBe(true);

      // Close dialog
      await act(async () => {
        await result.current.handleDeleteDialogOpenChange(false);
      });

      expect(result.current.cascadeImpactError).toBe(false);
    });

    it('should clear cascadeImpactError when dialog is reopened', async () => {
      // First attempt fails
      mockEntityDirectClient.getCascadeImpact.mockRejectedValueOnce(
        new Error('Network error')
      );

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteDialogOpenChange(true);
      });

      expect(result.current.cascadeImpactError).toBe(true);

      // Second attempt succeeds
      mockEntityDirectClient.getCascadeImpact.mockResolvedValueOnce({
        success: true,
        data: { relationCount: 5, observationCount: 10 },
      });

      // Close and reopen dialog
      await act(async () => {
        await result.current.handleDeleteDialogOpenChange(false);
      });
      await act(async () => {
        await result.current.handleDeleteDialogOpenChange(true);
      });

      expect(result.current.cascadeImpactError).toBe(false);
      expect(result.current.cascadeImpact).toEqual({
        relationCount: 5,
        observationCount: 10,
      });
    });
  });

  describe('handleDeleteConfirm', () => {
    it('should return error if contactId is undefined', async () => {
      const { result } = renderHook(() =>
        useContactDelete({ contactId: undefined, contactName: 'John Doe' })
      );

      let deleteResult: any;
      await act(async () => {
        deleteResult = await result.current.handleDeleteConfirm();
      });

      expect(deleteResult).toEqual({
        success: false,
        errorKey: DELETE_ERROR_KEYS.NO_CONTACT_ID,
      });
      expect(mockEntityDirectClient.delete).not.toHaveBeenCalled();
    });

    it('should delete contact and return success result', async () => {
      mockEntityDirectClient.delete.mockResolvedValue({
        success: true,
        data: {
          deletedAt: '2024-01-01T00:00:00Z',
          cascadeCounts: { relations: 5, observations: 10 },
        },
      });

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      let deleteResult: any;
      await act(async () => {
        deleteResult = await result.current.handleDeleteConfirm();
      });

      expect(mockEntityDirectClient.delete).toHaveBeenCalledWith({
        id: 'test-id',
      });
      expect(deleteResult).toEqual({
        success: true,
        deletedAt: '2024-01-01T00:00:00Z',
        cascadeCounts: { relations: 5, observations: 10 },
      });
      expect(result.current.canUndo).toBe(true);
      expect(result.current.undoTimeRemaining).toBe(UNDO_WINDOW_MS);
    });

    it('should return error on delete failure', async () => {
      mockEntityDirectClient.delete.mockResolvedValue({
        success: false,
        error: 'Delete failed',
      });

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      let deleteResult: any;
      await act(async () => {
        deleteResult = await result.current.handleDeleteConfirm();
      });

      expect(deleteResult).toEqual({
        success: false,
        errorKey: DELETE_ERROR_KEYS.DELETE_FAILED,
        errorMessage: 'Delete failed',
      });
      expect(result.current.canUndo).toBe(false);
    });

    it('should return error on delete exception', async () => {
      mockEntityDirectClient.delete.mockRejectedValue(
        new Error('Network error')
      );

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      let deleteResult: any;
      await act(async () => {
        deleteResult = await result.current.handleDeleteConfirm();
      });

      expect(deleteResult).toEqual({
        success: false,
        errorKey: DELETE_ERROR_KEYS.UNKNOWN,
        errorMessage: 'Network error',
      });
    });
  });

  describe('handleRestore', () => {
    it('should return error if contactId is undefined', async () => {
      const { result } = renderHook(() =>
        useContactDelete({ contactId: undefined, contactName: 'John Doe' })
      );

      let restoreResult: any;
      await act(async () => {
        restoreResult = await result.current.handleRestore();
      });

      expect(restoreResult).toEqual({
        success: false,
        errorKey: DELETE_ERROR_KEYS.NO_CONTACT_ID,
      });
    });

    it('should return error if undo window expired (no delete state)', async () => {
      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      // Try to restore without having deleted first
      let restoreResult: any;
      await act(async () => {
        restoreResult = await result.current.handleRestore();
      });

      expect(restoreResult).toEqual({
        success: false,
        errorKey: DELETE_ERROR_KEYS.UNDO_EXPIRED,
      });
    });

    it('should restore contact when called within undo window', async () => {
      mockEntityDirectClient.delete.mockResolvedValue({
        success: true,
        data: {
          deletedAt: '2024-01-01T00:00:00Z',
          cascadeCounts: { relations: 0, observations: 0 },
        },
      });
      mockEntityDirectClient.restore.mockResolvedValue({ success: true });

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      // First delete
      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      expect(result.current.canUndo).toBe(true);

      // Then restore
      let restoreResult: any;
      await act(async () => {
        restoreResult = await result.current.handleRestore();
      });

      expect(mockEntityDirectClient.restore).toHaveBeenCalledWith({
        id: 'test-id',
        deletedAt: '2024-01-01T00:00:00Z',
      });
      expect(restoreResult).toEqual({ success: true });
      expect(result.current.canUndo).toBe(false);
    });

    it('should return error if undo is called after window expires', async () => {
      mockEntityDirectClient.delete.mockResolvedValue({
        success: true,
        data: {
          deletedAt: '2024-01-01T00:00:00Z',
          cascadeCounts: { relations: 0, observations: 0 },
        },
      });

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      // Advance time past the undo window (10 seconds)
      await act(async () => {
        vi.advanceTimersByTime(11000);
      });

      let restoreResult: any;
      await act(async () => {
        restoreResult = await result.current.handleRestore();
      });

      expect(mockEntityDirectClient.restore).not.toHaveBeenCalled();
      expect(restoreResult).toEqual({
        success: false,
        errorKey: DELETE_ERROR_KEYS.UNDO_EXPIRED,
      });
    });

    it('should return error if restore fails', async () => {
      mockEntityDirectClient.delete.mockResolvedValue({
        success: true,
        data: {
          deletedAt: '2024-01-01T00:00:00Z',
          cascadeCounts: { relations: 0, observations: 0 },
        },
      });
      mockEntityDirectClient.restore.mockResolvedValue({ success: false });

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      let restoreResult: any;
      await act(async () => {
        restoreResult = await result.current.handleRestore();
      });

      expect(restoreResult).toEqual({
        success: false,
        errorKey: DELETE_ERROR_KEYS.RESTORE_FAILED,
      });
    });

    it('should return error if restore throws exception', async () => {
      mockEntityDirectClient.delete.mockResolvedValue({
        success: true,
        data: {
          deletedAt: '2024-01-01T00:00:00Z',
          cascadeCounts: { relations: 0, observations: 0 },
        },
      });
      mockEntityDirectClient.restore.mockRejectedValue(
        new Error('Network error')
      );

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      let restoreResult: any;
      await act(async () => {
        restoreResult = await result.current.handleRestore();
      });

      expect(restoreResult).toEqual({
        success: false,
        errorKey: DELETE_ERROR_KEYS.UNKNOWN,
        errorMessage: 'Network error',
      });
    });
  });

  describe('isDeleting state', () => {
    it('should set isDeleting to true during delete operation', async () => {
      let resolveDelete: (value: any) => void;
      const deletePromise = new Promise((resolve) => {
        resolveDelete = resolve;
      });
      mockEntityDirectClient.delete.mockReturnValue(deletePromise);

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      // Start delete without waiting
      act(() => {
        result.current.handleDeleteConfirm();
      });

      // Check isDeleting is true while operation is in progress
      expect(result.current.isDeleting).toBe(true);

      // Complete the delete
      await act(async () => {
        resolveDelete!({
          success: true,
          data: { deletedAt: '2024-01-01T00:00:00Z', cascadeCounts: {} },
        });
      });

      expect(result.current.isDeleting).toBe(false);
    });

    it('should reset isDeleting to false after error', async () => {
      mockEntityDirectClient.delete.mockRejectedValue(
        new Error('Network error')
      );

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      expect(result.current.isDeleting).toBe(false);
    });
  });

  describe('canUndo and undoTimeRemaining', () => {
    it('should set canUndo to true after successful delete', async () => {
      mockEntityDirectClient.delete.mockResolvedValue({
        success: true,
        data: {
          deletedAt: '2024-01-01T00:00:00Z',
          cascadeCounts: { relations: 0, observations: 0 },
        },
      });

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      expect(result.current.canUndo).toBe(false);

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      expect(result.current.canUndo).toBe(true);
      expect(result.current.undoTimeRemaining).toBe(UNDO_WINDOW_MS);
    });

    it('should reset canUndo to false after undo window expires (via timeout)', async () => {
      mockEntityDirectClient.delete.mockResolvedValue({
        success: true,
        data: {
          deletedAt: '2024-01-01T00:00:00Z',
          cascadeCounts: { relations: 0, observations: 0 },
        },
      });

      // Note: Without enableCountdown, the timeout still clears undo state
      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      expect(result.current.canUndo).toBe(true);

      // Advance time past the undo window - timeout will clear state
      await act(async () => {
        vi.advanceTimersByTime(11000);
      });

      expect(result.current.canUndo).toBe(false);
      expect(result.current.undoTimeRemaining).toBe(0);
    });

    it('should reset canUndo to false after successful restore', async () => {
      mockEntityDirectClient.delete.mockResolvedValue({
        success: true,
        data: {
          deletedAt: '2024-01-01T00:00:00Z',
          cascadeCounts: { relations: 0, observations: 0 },
        },
      });
      mockEntityDirectClient.restore.mockResolvedValue({ success: true });

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      expect(result.current.canUndo).toBe(true);

      await act(async () => {
        await result.current.handleRestore();
      });

      expect(result.current.canUndo).toBe(false);
    });

    it('should not run countdown interval when enableCountdown is false (default)', async () => {
      mockEntityDirectClient.delete.mockResolvedValue({
        success: true,
        data: {
          deletedAt: '2024-01-01T00:00:00Z',
          cascadeCounts: { relations: 0, observations: 0 },
        },
      });

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      // Initial value should be set
      expect(result.current.undoTimeRemaining).toBe(UNDO_WINDOW_MS);

      // Advance time by 5 seconds - without countdown enabled, value should NOT update
      await act(async () => {
        vi.advanceTimersByTime(5000);
      });

      // Still should be UNDO_WINDOW_MS since countdown is disabled
      expect(result.current.undoTimeRemaining).toBe(UNDO_WINDOW_MS);
      expect(result.current.canUndo).toBe(true);
    });

    it('should update undoTimeRemaining when enableCountdown is true', async () => {
      mockEntityDirectClient.delete.mockResolvedValue({
        success: true,
        data: {
          deletedAt: '2024-01-01T00:00:00Z',
          cascadeCounts: { relations: 0, observations: 0 },
        },
      });

      const { result } = renderHook(() =>
        useContactDelete({
          contactId: 'test-id',
          contactName: 'John Doe',
          enableCountdown: true,
        })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      expect(result.current.undoTimeRemaining).toBe(UNDO_WINDOW_MS);

      // Advance time by 5 seconds
      await act(async () => {
        vi.advanceTimersByTime(5000);
      });

      // Value should have decreased
      expect(result.current.undoTimeRemaining).toBeLessThan(UNDO_WINDOW_MS);
      expect(result.current.undoTimeRemaining).toBeGreaterThan(0);
    });
  });
});
