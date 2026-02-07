import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest';

// Mock react-router-dom
const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

// Mock react-i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock toast
const mockToast = {
  success: vi.fn().mockReturnValue('toast-success-id'),
  successWithUndo: vi.fn().mockReturnValue('toast-undo-id'),
  error: vi.fn().mockReturnValue('toast-error-id'),
  dismiss: vi.fn(),
};

vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => mockToast,
}));

// Mock window.kg
const mockKg = {
  entity: {
    getCascadeImpact: vi.fn(),
    delete: vi.fn(),
    restore: vi.fn(),
  },
};

(global as any).window = {
  kg: mockKg,
};

import { useContactDelete } from '../../../src/renderer/src/hooks/domain/useContactDelete';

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
    });
  });

  describe('handleDeleteDialogOpenChange', () => {
    it('should open dialog and fetch cascade impact', async () => {
      mockKg.entity.getCascadeImpact.mockResolvedValue({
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
      expect(mockKg.entity.getCascadeImpact).toHaveBeenCalledWith({
        id: 'test-id',
      });
      expect(result.current.cascadeImpact).toEqual({
        relationCount: 5,
        observationCount: 10,
      });
    });

    it('should close dialog and clear cascade impact', async () => {
      mockKg.entity.getCascadeImpact.mockResolvedValue({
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

      expect(mockKg.entity.getCascadeImpact).not.toHaveBeenCalled();
    });

    it('should set cascadeImpactError when fetch fails', async () => {
      mockKg.entity.getCascadeImpact.mockRejectedValue(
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
      mockKg.entity.getCascadeImpact.mockResolvedValue({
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
      mockKg.entity.getCascadeImpact.mockRejectedValue(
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
      mockKg.entity.getCascadeImpact.mockRejectedValueOnce(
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
      mockKg.entity.getCascadeImpact.mockResolvedValueOnce({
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
    it('should not delete if contactId is undefined', async () => {
      const { result } = renderHook(() =>
        useContactDelete({ contactId: undefined, contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      expect(mockKg.entity.delete).not.toHaveBeenCalled();
    });

    it('should delete contact and show success toast with undo', async () => {
      mockKg.entity.delete.mockResolvedValue({
        success: true,
        data: {
          deletedAt: '2024-01-01T00:00:00Z',
          cascadeCounts: { relations: 5, observations: 10 },
        },
      });

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      expect(mockKg.entity.delete).toHaveBeenCalledWith({ id: 'test-id' });
      expect(mockToast.successWithUndo).toHaveBeenCalledWith(
        'contacts.contactDeleted',
        expect.any(Function),
        { duration: 10000, undoLabel: 'common.undo' }
      );
      expect(mockNavigate).toHaveBeenCalledWith('/contacts');
    });

    it('should show error toast on delete failure', async () => {
      mockKg.entity.delete.mockResolvedValue({
        success: false,
        error: 'Delete failed',
      });

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      expect(mockToast.error).toHaveBeenCalledWith('Delete failed');
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('should handle delete exception', async () => {
      mockKg.entity.delete.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      expect(mockToast.error).toHaveBeenCalledWith('common.error');
    });
  });

  describe('undo functionality', () => {
    it('should restore contact when undo is called within window', async () => {
      mockKg.entity.delete.mockResolvedValue({
        success: true,
        data: {
          deletedAt: '2024-01-01T00:00:00Z',
          cascadeCounts: { relations: 0, observations: 0 },
        },
      });
      mockKg.entity.restore.mockResolvedValue({ success: true });

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      // Get the undo callback that was passed to successWithUndo
      const undoCallback = mockToast.successWithUndo.mock.calls[0][1];

      await act(async () => {
        await undoCallback();
      });

      expect(mockKg.entity.restore).toHaveBeenCalledWith({
        id: 'test-id',
        deletedAt: '2024-01-01T00:00:00Z',
      });
      expect(mockToast.dismiss).toHaveBeenCalledWith('toast-undo-id');
      expect(mockToast.success).toHaveBeenCalledWith(
        'contacts.contactRestored'
      );
      expect(mockNavigate).toHaveBeenCalledWith('/contacts/test-id');
    });

    it('should dismiss only the specific undo toast, not all toasts', async () => {
      mockKg.entity.delete.mockResolvedValue({
        success: true,
        data: {
          deletedAt: '2024-01-01T00:00:00Z',
          cascadeCounts: { relations: 0, observations: 0 },
        },
      });
      mockKg.entity.restore.mockResolvedValue({ success: true });

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      const undoCallback = mockToast.successWithUndo.mock.calls[0][1];

      await act(async () => {
        await undoCallback();
      });

      // Verify dismiss was called with the specific toast ID, not without arguments
      expect(mockToast.dismiss).toHaveBeenCalledWith('toast-undo-id');
      expect(mockToast.dismiss).not.toHaveBeenCalledWith();
    });

    it('should show error if undo is called after window expires', async () => {
      mockKg.entity.delete.mockResolvedValue({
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
      vi.advanceTimersByTime(11000);

      const undoCallback = mockToast.successWithUndo.mock.calls[0][1];

      await act(async () => {
        await undoCallback();
      });

      expect(mockKg.entity.restore).not.toHaveBeenCalled();
      expect(mockToast.error).toHaveBeenCalledWith('contacts.undoFailed');
    });

    it('should show error if restore fails', async () => {
      mockKg.entity.delete.mockResolvedValue({
        success: true,
        data: {
          deletedAt: '2024-01-01T00:00:00Z',
          cascadeCounts: { relations: 0, observations: 0 },
        },
      });
      mockKg.entity.restore.mockResolvedValue({ success: false });

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      const undoCallback = mockToast.successWithUndo.mock.calls[0][1];

      await act(async () => {
        await undoCallback();
      });

      expect(mockToast.error).toHaveBeenCalledWith('contacts.undoFailed');
    });

    it('should show error if restore throws exception', async () => {
      mockKg.entity.delete.mockResolvedValue({
        success: true,
        data: {
          deletedAt: '2024-01-01T00:00:00Z',
          cascadeCounts: { relations: 0, observations: 0 },
        },
      });
      mockKg.entity.restore.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      const undoCallback = mockToast.successWithUndo.mock.calls[0][1];

      await act(async () => {
        await undoCallback();
      });

      expect(mockToast.error).toHaveBeenCalledWith('contacts.undoFailed');
    });
  });

  describe('isDeleting state', () => {
    it('should set isDeleting to true during delete operation', async () => {
      let resolveDelete: (value: any) => void;
      const deletePromise = new Promise((resolve) => {
        resolveDelete = resolve;
      });
      mockKg.entity.delete.mockReturnValue(deletePromise);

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
      mockKg.entity.delete.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() =>
        useContactDelete({ contactId: 'test-id', contactName: 'John Doe' })
      );

      await act(async () => {
        await result.current.handleDeleteConfirm();
      });

      expect(result.current.isDeleting).toBe(false);
    });
  });
});
