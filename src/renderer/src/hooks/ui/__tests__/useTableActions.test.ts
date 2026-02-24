// SPDX-License-Identifier: EUPL-1.2
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  useTableActions,
  type TableEntity,
  type UpdateResponse,
} from '../useTableActions';

// Mock the logger to prevent console output during tests
vi.mock('../../utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

interface TestEntity extends TableEntity {
  id: string;
  name: string;
  email?: string;
  status?: string;
}

describe('useTableActions', () => {
  let mockOnUpdate: ReturnType<typeof vi.fn>;
  let mockOnDelete: ReturnType<typeof vi.fn>;
  let mockOnEnhance: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockOnUpdate = vi
      .fn()
      .mockResolvedValue({ success: true } as UpdateResponse);
    mockOnDelete = vi.fn().mockResolvedValue(undefined);
    mockOnEnhance = vi.fn();
  });

  describe('Initialization', () => {
    it('should initialize with empty state', () => {
      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onUpdate: mockOnUpdate,
          onDelete: mockOnDelete,
        })
      );

      expect(result.current.isUpdating).toEqual({});
      expect(result.current.updateErrors).toEqual({});
      expect(result.current.deleteModalEntity).toBeNull();
    });

    it('should work without any callbacks', () => {
      const { result } = renderHook(() => useTableActions<TestEntity>({}));

      expect(result.current.updateField).toBeDefined();
      expect(result.current.initiateDelete).toBeDefined();
      expect(result.current.confirmDelete).toBeDefined();
      expect(result.current.enhance).toBeDefined();
      expect(result.current.deleteBulk).toBeDefined();
    });
  });

  describe('updateField', () => {
    it('should call onUpdate with correct parameters', async () => {
      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onUpdate: mockOnUpdate,
          entityType: 'contact',
        })
      );

      await act(async () => {
        await result.current.updateField('entity-1', 'name', 'New Name');
      });

      expect(mockOnUpdate).toHaveBeenCalledWith('entity-1', {
        name: 'New Name',
      });
    });

    it('should set isUpdating state during update', async () => {
      let resolveUpdate: (value: UpdateResponse) => void;
      const slowUpdate = new Promise<UpdateResponse>((resolve) => {
        resolveUpdate = resolve;
      });
      mockOnUpdate.mockReturnValueOnce(slowUpdate);

      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onUpdate: mockOnUpdate,
        })
      );

      // Start the update without awaiting
      let updatePromise: Promise<void>;
      act(() => {
        updatePromise = result.current.updateField(
          'entity-1',
          'name',
          'New Name'
        );
      });

      // Check isUpdating is true while update is in progress
      expect(result.current.isUpdating['entity-1-name']).toBe(true);

      // Resolve the update
      await act(async () => {
        resolveUpdate!({ success: true });
        await updatePromise;
      });

      // Check isUpdating is cleared
      expect(result.current.isUpdating['entity-1-name']).toBeUndefined();
    });

    it('should reject empty values', async () => {
      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onUpdate: mockOnUpdate,
        })
      );

      let caughtError: Error | null = null;
      await act(async () => {
        try {
          await result.current.updateField('entity-1', 'name', '');
        } catch (error) {
          caughtError = error as Error;
        }
      });

      expect(caughtError?.message).toBe('Value cannot be empty');
      expect(mockOnUpdate).not.toHaveBeenCalled();
    });

    it('should reject whitespace-only values', async () => {
      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onUpdate: mockOnUpdate,
        })
      );

      let caughtError: Error | null = null;
      await act(async () => {
        try {
          await result.current.updateField('entity-1', 'name', '   ');
        } catch (error) {
          caughtError = error as Error;
        }
      });

      expect(caughtError?.message).toBe('Value cannot be empty');
      expect(mockOnUpdate).not.toHaveBeenCalled();
    });

    it('should handle update failure and set error', async () => {
      mockOnUpdate.mockResolvedValue({
        success: false,
        error: 'Update failed',
      });

      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onUpdate: mockOnUpdate,
          entityType: 'contact',
        })
      );

      let caughtError: Error | null = null;
      await act(async () => {
        try {
          await result.current.updateField('entity-1', 'name', 'New Name');
        } catch (error) {
          caughtError = error as Error;
        }
      });

      expect(caughtError?.message).toBe('Update failed');
      expect(result.current.updateErrors['entity-1-name']).toBe(
        'Update failed'
      );
    });

    it('should handle update exception and set error', async () => {
      mockOnUpdate.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onUpdate: mockOnUpdate,
        })
      );

      let caughtError: Error | null = null;
      await act(async () => {
        try {
          await result.current.updateField('entity-1', 'name', 'New Name');
        } catch (error) {
          caughtError = error as Error;
        }
      });

      expect(caughtError?.message).toBe('Network error');
      expect(result.current.updateErrors['entity-1-name']).toBe(
        'Network error'
      );
    });

    it('should clear previous error on successful update', async () => {
      // First, create an error
      mockOnUpdate.mockResolvedValueOnce({
        success: false,
        error: 'First error',
      });

      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onUpdate: mockOnUpdate,
        })
      );

      await act(async () => {
        try {
          await result.current.updateField('entity-1', 'name', 'Name 1');
        } catch {
          // Expected to throw
        }
      });

      expect(result.current.updateErrors['entity-1-name']).toBe('First error');

      // Now succeed
      mockOnUpdate.mockResolvedValueOnce({ success: true });

      await act(async () => {
        await result.current.updateField('entity-1', 'name', 'Name 2');
      });

      expect(result.current.updateErrors['entity-1-name']).toBeUndefined();
    });

    it('should not call onUpdate when not provided', async () => {
      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          entityType: 'contact',
        })
      );

      // Should not throw, just return early
      await act(async () => {
        await result.current.updateField('entity-1', 'name', 'New Name');
      });

      // Verify nothing was called (we don't have mockOnUpdate in this test)
      expect(result.current.isUpdating).toEqual({});
    });

    it('should use custom transformField when provided', async () => {
      const transformField = vi
        .fn()
        .mockReturnValue({ displayName: 'Transformed Name' });

      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onUpdate: mockOnUpdate,
          transformField,
        })
      );

      await act(async () => {
        await result.current.updateField('entity-1', 'name', 'New Name');
      });

      expect(transformField).toHaveBeenCalledWith(
        'entity-1',
        'name',
        'New Name'
      );
      expect(mockOnUpdate).toHaveBeenCalledWith('entity-1', {
        displayName: 'Transformed Name',
      });
    });

    it('should throw when transformField returns null', async () => {
      const transformField = vi.fn().mockReturnValue(null);

      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onUpdate: mockOnUpdate,
          transformField,
        })
      );

      let caughtError: Error | null = null;
      await act(async () => {
        try {
          await result.current.updateField('entity-1', 'name', 'New Name');
        } catch (error) {
          caughtError = error as Error;
        }
      });

      expect(caughtError?.message).toBe(
        'Invalid field transformation for name'
      );
    });
  });

  describe('Delete Actions', () => {
    const testEntity: TestEntity = {
      id: 'entity-1',
      name: 'Test Entity',
      email: 'test@example.com',
    };

    describe('initiateDelete', () => {
      it('should set deleteModalEntity', () => {
        const { result } = renderHook(() =>
          useTableActions<TestEntity>({
            onDelete: mockOnDelete,
          })
        );

        act(() => {
          result.current.initiateDelete(testEntity);
        });

        expect(result.current.deleteModalEntity).toEqual(testEntity);
      });
    });

    describe('confirmDelete', () => {
      it('should call onDelete and clear deleteModalEntity', async () => {
        const { result } = renderHook(() =>
          useTableActions<TestEntity>({
            onDelete: mockOnDelete,
          })
        );

        // First initiate
        act(() => {
          result.current.initiateDelete(testEntity);
        });

        // Then confirm
        await act(async () => {
          await result.current.confirmDelete(testEntity);
        });

        expect(mockOnDelete).toHaveBeenCalledWith('entity-1');
        expect(result.current.deleteModalEntity).toBeNull();
      });

      it('should handle delete failure', async () => {
        mockOnDelete.mockRejectedValue(new Error('Delete failed'));

        const { result } = renderHook(() =>
          useTableActions<TestEntity>({
            onDelete: mockOnDelete,
          })
        );

        let caughtError: Error | null = null;
        await act(async () => {
          try {
            await result.current.confirmDelete(testEntity);
          } catch (error) {
            caughtError = error as Error;
          }
        });

        expect(caughtError?.message).toBe('Delete failed');
      });

      it('should not call onDelete when not provided', async () => {
        const { result } = renderHook(() =>
          useTableActions<TestEntity>({
            entityType: 'contact',
          })
        );

        // Should not throw
        await act(async () => {
          await result.current.confirmDelete(testEntity);
        });

        // Verify hook is still valid
        expect(result.current.deleteModalEntity).toBeNull();
      });
    });

    describe('setDeleteModalEntity', () => {
      it('should allow manual control of delete modal state', () => {
        const { result } = renderHook(() =>
          useTableActions<TestEntity>({
            onDelete: mockOnDelete,
          })
        );

        act(() => {
          result.current.setDeleteModalEntity(testEntity);
        });

        expect(result.current.deleteModalEntity).toEqual(testEntity);

        act(() => {
          result.current.setDeleteModalEntity(null);
        });

        expect(result.current.deleteModalEntity).toBeNull();
      });
    });
  });

  describe('enhance', () => {
    it('should call onEnhance with entity id', () => {
      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onEnhance: mockOnEnhance,
        })
      );

      act(() => {
        result.current.enhance('entity-1');
      });

      expect(mockOnEnhance).toHaveBeenCalledWith('entity-1');
    });

    it('should not throw when onEnhance is not provided', () => {
      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          entityType: 'contact',
        })
      );

      // Should not throw
      act(() => {
        result.current.enhance('entity-1');
      });

      // Verify hook is still valid
      expect(result.current.isUpdating).toEqual({});
    });
  });

  describe('deleteBulk', () => {
    it('should delete all entities in the list', async () => {
      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onDelete: mockOnDelete,
        })
      );

      await act(async () => {
        await result.current.deleteBulk(['entity-1', 'entity-2', 'entity-3']);
      });

      expect(mockOnDelete).toHaveBeenCalledTimes(3);
      expect(mockOnDelete).toHaveBeenCalledWith('entity-1');
      expect(mockOnDelete).toHaveBeenCalledWith('entity-2');
      expect(mockOnDelete).toHaveBeenCalledWith('entity-3');
    });

    it('should throw error when some deletions fail', async () => {
      mockOnDelete
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('Delete failed'))
        .mockResolvedValueOnce(undefined);

      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onDelete: mockOnDelete,
          entityType: 'contact',
        })
      );

      let caughtError: Error | null = null;
      await act(async () => {
        try {
          await result.current.deleteBulk(['entity-1', 'entity-2', 'entity-3']);
        } catch (error) {
          caughtError = error as Error;
        }
      });

      expect(caughtError?.message).toBe('Failed to delete 1 contact(s)');
      // All deletions should have been attempted
      expect(mockOnDelete).toHaveBeenCalledTimes(3);
    });

    it('should not call onDelete when not provided', async () => {
      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          entityType: 'contact',
        })
      );

      // Should not throw
      await act(async () => {
        await result.current.deleteBulk(['entity-1', 'entity-2']);
      });

      // Verify hook is still valid
      expect(result.current.isUpdating).toEqual({});
    });

    it('should handle empty array', async () => {
      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onDelete: mockOnDelete,
        })
      );

      await act(async () => {
        await result.current.deleteBulk([]);
      });

      expect(mockOnDelete).not.toHaveBeenCalled();
    });
  });

  describe('Multiple Concurrent Updates', () => {
    it('should track multiple concurrent updates independently', async () => {
      let resolveFirst: (value: UpdateResponse) => void;
      let resolveSecond: (value: UpdateResponse) => void;

      const firstUpdate = new Promise<UpdateResponse>((resolve) => {
        resolveFirst = resolve;
      });
      const secondUpdate = new Promise<UpdateResponse>((resolve) => {
        resolveSecond = resolve;
      });

      mockOnUpdate
        .mockReturnValueOnce(firstUpdate)
        .mockReturnValueOnce(secondUpdate);

      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onUpdate: mockOnUpdate,
        })
      );

      // Start both updates without awaiting
      let firstPromise: Promise<void>;
      let secondPromise: Promise<void>;

      act(() => {
        firstPromise = result.current.updateField('entity-1', 'name', 'Name 1');
      });

      act(() => {
        secondPromise = result.current.updateField(
          'entity-2',
          'email',
          'email@test.com'
        );
      });

      // Both should be updating
      expect(result.current.isUpdating['entity-1-name']).toBe(true);
      expect(result.current.isUpdating['entity-2-email']).toBe(true);

      // Resolve first update
      await act(async () => {
        resolveFirst!({ success: true });
        await firstPromise;
      });

      // First should be done, second still updating
      expect(result.current.isUpdating['entity-1-name']).toBeUndefined();
      expect(result.current.isUpdating['entity-2-email']).toBe(true);

      // Resolve second update
      await act(async () => {
        resolveSecond!({ success: true });
        await secondPromise;
      });

      // Both should be done
      expect(result.current.isUpdating['entity-1-name']).toBeUndefined();
      expect(result.current.isUpdating['entity-2-email']).toBeUndefined();
    });
  });

  describe('Entity Type Logging', () => {
    it('should use default entity type when not provided', async () => {
      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onUpdate: mockOnUpdate,
        })
      );

      await act(async () => {
        await result.current.updateField('entity-1', 'name', 'New Name');
      });

      // Hook should work without entity type specified
      expect(mockOnUpdate).toHaveBeenCalled();
    });

    it('should use custom entity type for error messages', async () => {
      mockOnUpdate.mockResolvedValue({ success: false });

      const { result } = renderHook(() =>
        useTableActions<TestEntity>({
          onUpdate: mockOnUpdate,
          entityType: 'company',
        })
      );

      let caughtError: Error | null = null;
      await act(async () => {
        try {
          await result.current.updateField('entity-1', 'name', 'New Name');
        } catch (error) {
          caughtError = error as Error;
        }
      });

      expect(caughtError?.message).toBe('Failed to update company');
    });
  });
});
