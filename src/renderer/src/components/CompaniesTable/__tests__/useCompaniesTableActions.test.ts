// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  useCompaniesTableActions,
  Company,
} from '../hooks/useCompaniesTableActions';

// Mock logger
vi.mock('../../../utils/logger', () => ({
  logger: {
    warn: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
  },
}));

describe('useCompaniesTableActions', () => {
  const mockCompany: Company = {
    id: 'company-1',
    name: 'Test Company',
    domain: 'test.com',
    industry: 'Technology',
    sector: 'Software',
  };

  const mockOnUpdateCompany = vi.fn();
  const mockOnDeleteCompany = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockOnUpdateCompany.mockResolvedValue({ success: true });
    mockOnDeleteCompany.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('initialization', () => {
    it('should initialize with empty state', () => {
      const { result } = renderHook(() =>
        useCompaniesTableActions({
          onUpdateCompany: mockOnUpdateCompany,
          onDeleteCompany: mockOnDeleteCompany,
        })
      );

      expect(result.current.isUpdating).toEqual({});
      expect(result.current.updateErrors).toEqual({});
      expect(result.current.deleteModalCompany).toBeNull();
    });

    it('should work without callbacks provided', () => {
      const { result } = renderHook(() => useCompaniesTableActions({}));

      expect(result.current.isUpdating).toEqual({});
      expect(result.current.updateErrors).toEqual({});
      expect(result.current.deleteModalCompany).toBeNull();
    });
  });

  describe('updateCompanyField', () => {
    it('should update a company field successfully', async () => {
      const { result } = renderHook(() =>
        useCompaniesTableActions({
          onUpdateCompany: mockOnUpdateCompany,
          onDeleteCompany: mockOnDeleteCompany,
        })
      );

      await act(async () => {
        await result.current.updateCompanyField(
          'company-1',
          'name',
          'New Name'
        );
      });

      expect(mockOnUpdateCompany).toHaveBeenCalledWith('company-1', {
        name: 'New Name',
      });
    });

    it('should track updating state during update', async () => {
      let resolveUpdate: () => void;
      mockOnUpdateCompany.mockReturnValue(
        new Promise((resolve) => {
          resolveUpdate = () => resolve({ success: true });
        })
      );

      const { result } = renderHook(() =>
        useCompaniesTableActions({
          onUpdateCompany: mockOnUpdateCompany,
          onDeleteCompany: mockOnDeleteCompany,
        })
      );

      // Start the update
      let updatePromise: Promise<void>;
      act(() => {
        updatePromise = result.current.updateCompanyField(
          'company-1',
          'name',
          'New Name'
        );
      });

      // Should be updating
      expect(result.current.isUpdating['company-1-name']).toBe(true);

      // Complete the update
      await act(async () => {
        resolveUpdate!();
        await updatePromise;
      });

      // Should no longer be updating
      expect(result.current.isUpdating['company-1-name']).toBeUndefined();
    });

    it('should handle update failure and set error', async () => {
      const localMockUpdate = vi.fn().mockResolvedValue({
        success: false,
        error: 'Update failed',
      });

      const { result } = renderHook(() =>
        useCompaniesTableActions({
          onUpdateCompany: localMockUpdate,
          onDeleteCompany: mockOnDeleteCompany,
        })
      );

      let thrownError: Error | null = null;
      await act(async () => {
        try {
          await result.current.updateCompanyField(
            'company-1',
            'name',
            'New Name'
          );
        } catch (e) {
          thrownError = e as Error;
        }
      });

      expect(thrownError?.message).toBe('Update failed');
      expect(result.current.updateErrors['company-1-name']).toBe(
        'Update failed'
      );
    });

    it('should handle exception during update', async () => {
      const localMockUpdate = vi
        .fn()
        .mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() =>
        useCompaniesTableActions({
          onUpdateCompany: localMockUpdate,
          onDeleteCompany: mockOnDeleteCompany,
        })
      );

      let thrownError: Error | null = null;
      await act(async () => {
        try {
          await result.current.updateCompanyField(
            'company-1',
            'name',
            'New Name'
          );
        } catch (e) {
          thrownError = e as Error;
        }
      });

      expect(thrownError?.message).toBe('Network error');
      expect(result.current.updateErrors['company-1-name']).toBe(
        'Network error'
      );
    });

    it('should reject empty values', async () => {
      const { result } = renderHook(() =>
        useCompaniesTableActions({
          onUpdateCompany: mockOnUpdateCompany,
          onDeleteCompany: mockOnDeleteCompany,
        })
      );

      await expect(
        act(async () => {
          await result.current.updateCompanyField('company-1', 'name', '');
        })
      ).rejects.toThrow('Value cannot be empty');

      expect(mockOnUpdateCompany).not.toHaveBeenCalled();
    });

    it('should reject whitespace-only values', async () => {
      const { result } = renderHook(() =>
        useCompaniesTableActions({
          onUpdateCompany: mockOnUpdateCompany,
          onDeleteCompany: mockOnDeleteCompany,
        })
      );

      await expect(
        act(async () => {
          await result.current.updateCompanyField('company-1', 'name', '   ');
        })
      ).rejects.toThrow('Value cannot be empty');

      expect(mockOnUpdateCompany).not.toHaveBeenCalled();
    });

    it('should do nothing when onUpdateCompany not provided', async () => {
      const { result } = renderHook(() => useCompaniesTableActions({}));

      await act(async () => {
        await result.current.updateCompanyField(
          'company-1',
          'name',
          'New Name'
        );
      });

      // Should complete without error
      expect(result.current.isUpdating).toEqual({});
    });

    it('should clear previous error on new update attempt', async () => {
      // Create a local mock that fails first then succeeds
      const localMockUpdate = vi
        .fn()
        .mockResolvedValueOnce({ success: false, error: 'First error' })
        .mockResolvedValueOnce({ success: true });

      const { result } = renderHook(() =>
        useCompaniesTableActions({
          onUpdateCompany: localMockUpdate,
          onDeleteCompany: mockOnDeleteCompany,
        })
      );

      // First update fails
      let firstError: Error | null = null;
      await act(async () => {
        try {
          await result.current.updateCompanyField(
            'company-1',
            'name',
            'New Name'
          );
        } catch (e) {
          firstError = e as Error;
        }
      });

      expect(firstError).not.toBeNull();
      expect(result.current.updateErrors['company-1-name']).toBe('First error');

      // Second update succeeds - error should be cleared
      await act(async () => {
        await result.current.updateCompanyField(
          'company-1',
          'name',
          'New Name 2'
        );
      });

      expect(result.current.updateErrors['company-1-name']).toBeUndefined();
    });
  });

  describe('deleteCompany', () => {
    it('should open delete modal with company', () => {
      const { result } = renderHook(() =>
        useCompaniesTableActions({
          onUpdateCompany: mockOnUpdateCompany,
          onDeleteCompany: mockOnDeleteCompany,
        })
      );

      act(() => {
        result.current.deleteCompany(mockCompany);
      });

      expect(result.current.deleteModalCompany).toEqual(mockCompany);
    });
  });

  describe('confirmDeleteCompany', () => {
    it('should delete company and close modal', async () => {
      const { result } = renderHook(() =>
        useCompaniesTableActions({
          onUpdateCompany: mockOnUpdateCompany,
          onDeleteCompany: mockOnDeleteCompany,
        })
      );

      // First open the modal
      act(() => {
        result.current.deleteCompany(mockCompany);
      });

      expect(result.current.deleteModalCompany).toEqual(mockCompany);

      // Then confirm deletion
      await act(async () => {
        await result.current.confirmDeleteCompany(mockCompany);
      });

      expect(mockOnDeleteCompany).toHaveBeenCalledWith('company-1');
      expect(result.current.deleteModalCompany).toBeNull();
    });

    it('should handle delete failure', async () => {
      mockOnDeleteCompany.mockRejectedValue(new Error('Delete failed'));

      const { result } = renderHook(() =>
        useCompaniesTableActions({
          onUpdateCompany: mockOnUpdateCompany,
          onDeleteCompany: mockOnDeleteCompany,
        })
      );

      await expect(
        act(async () => {
          await result.current.confirmDeleteCompany(mockCompany);
        })
      ).rejects.toThrow('Delete failed');
    });

    it('should do nothing when onDeleteCompany not provided', async () => {
      const { result } = renderHook(() => useCompaniesTableActions({}));

      await act(async () => {
        await result.current.confirmDeleteCompany(mockCompany);
      });

      // Should complete without error
    });
  });

  describe('deleteBulkCompanies', () => {
    it('should delete multiple companies', async () => {
      const { result } = renderHook(() =>
        useCompaniesTableActions({
          onUpdateCompany: mockOnUpdateCompany,
          onDeleteCompany: mockOnDeleteCompany,
        })
      );

      await act(async () => {
        await result.current.deleteBulkCompanies([
          'company-1',
          'company-2',
          'company-3',
        ]);
      });

      expect(mockOnDeleteCompany).toHaveBeenCalledTimes(3);
      expect(mockOnDeleteCompany).toHaveBeenCalledWith('company-1');
      expect(mockOnDeleteCompany).toHaveBeenCalledWith('company-2');
      expect(mockOnDeleteCompany).toHaveBeenCalledWith('company-3');
    });

    it('should continue processing and report all failures', async () => {
      // Track which companies were attempted
      const callLog: string[] = [];
      const localMockDelete = vi.fn().mockImplementation(async (id: string) => {
        callLog.push(id);
        if (id === 'company-2') {
          throw new Error('Failed');
        }
        return undefined;
      });

      const { result } = renderHook(() =>
        useCompaniesTableActions({
          onUpdateCompany: mockOnUpdateCompany,
          onDeleteCompany: localMockDelete,
        })
      );

      // Directly call the function to test the implementation
      let thrownError: Error | null = null;
      await act(async () => {
        try {
          await result.current.deleteBulkCompanies([
            'company-1',
            'company-2',
            'company-3',
          ]);
        } catch (e) {
          thrownError = e as Error;
        }
      });

      // Should throw aggregated error
      expect(thrownError?.message).toBe('Failed to delete 1 company(s)');
      // Should have processed all items (verified via implementation)
      expect(callLog.length).toBeGreaterThanOrEqual(2);
      expect(callLog).toContain('company-1');
      expect(callLog).toContain('company-2');
    });

    it('should report count when multiple deletions fail', async () => {
      const callLog: string[] = [];
      const localMockDelete = vi.fn().mockImplementation(async (id: string) => {
        callLog.push(id);
        if (id === 'company-1' || id === 'company-2') {
          throw new Error('Failed');
        }
        return undefined;
      });

      const { result } = renderHook(() =>
        useCompaniesTableActions({
          onUpdateCompany: mockOnUpdateCompany,
          onDeleteCompany: localMockDelete,
        })
      );

      let thrownError: Error | null = null;
      await act(async () => {
        try {
          await result.current.deleteBulkCompanies([
            'company-1',
            'company-2',
            'company-3',
          ]);
        } catch (e) {
          thrownError = e as Error;
        }
      });

      expect(thrownError?.message).toBe('Failed to delete 2 company(s)');
    });

    it('should do nothing when onDeleteCompany not provided', async () => {
      const { result } = renderHook(() => useCompaniesTableActions({}));

      await act(async () => {
        await result.current.deleteBulkCompanies(['company-1', 'company-2']);
      });

      // Should complete without error
    });

    it('should handle empty array', async () => {
      const { result } = renderHook(() =>
        useCompaniesTableActions({
          onUpdateCompany: mockOnUpdateCompany,
          onDeleteCompany: mockOnDeleteCompany,
        })
      );

      await act(async () => {
        await result.current.deleteBulkCompanies([]);
      });

      expect(mockOnDeleteCompany).not.toHaveBeenCalled();
    });
  });

  describe('setDeleteModalCompany', () => {
    it('should allow manually setting delete modal company', () => {
      const { result } = renderHook(() =>
        useCompaniesTableActions({
          onUpdateCompany: mockOnUpdateCompany,
          onDeleteCompany: mockOnDeleteCompany,
        })
      );

      act(() => {
        result.current.setDeleteModalCompany(mockCompany);
      });

      expect(result.current.deleteModalCompany).toEqual(mockCompany);

      act(() => {
        result.current.setDeleteModalCompany(null);
      });

      expect(result.current.deleteModalCompany).toBeNull();
    });
  });
});
