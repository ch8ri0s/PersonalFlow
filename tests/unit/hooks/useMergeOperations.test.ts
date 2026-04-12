import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { useMergeOperations } from '../../../src/renderer/src/hooks/mergeOperations/useMergeOperations';

// Mock IPC clients (all sub-hooks import mergeDirectClient from ipc/clients)
const mockMergeApi = vi.hoisted(() => ({
  preview: vi.fn(),
  execute: vi.fn(),
  validate: vi.fn(),
  undo: vi.fn(),
  canUndo: vi.fn(),
  getHistory: vi.fn(),
  getRecent: vi.fn(),
  createSnapshot: vi.fn(),
  getSnapshots: vi.fn(),
  restoreFromSnapshot: vi.fn(),
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  mergeDirectClient: mockMergeApi,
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

describe('useMergeOperations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('initialization', () => {
    it('should return initial state with null values and empty arrays', () => {
      const { result } = renderHook(() => useMergeOperations());

      expect(result.current.mergePreview).toBeNull();
      expect(result.current.mergeHistory).toEqual([]);
      expect(result.current.recentMerges).toEqual([]);
      expect(result.current.snapshots).toEqual([]);
      expect(result.current.validationResult).toBeNull();
      expect(result.current.isLoading).toBe(false);
      expect(result.current.error).toBeNull();
      expect(result.current.totalCount).toBe(0);
      expect(result.current.hasMore).toBe(false);
    });

    it('should return all action functions', () => {
      const { result } = renderHook(() => useMergeOperations());

      expect(typeof result.current.previewMerge).toBe('function');
      expect(typeof result.current.executeMerge).toBe('function');
      expect(typeof result.current.validateMerge).toBe('function');
      expect(typeof result.current.undoMerge).toBe('function');
      expect(typeof result.current.canUndoMerge).toBe('function');
      expect(typeof result.current.getMergeHistory).toBe('function');
      expect(typeof result.current.getRecentMerges).toBe('function');
      expect(typeof result.current.createSnapshot).toBe('function');
      expect(typeof result.current.getSnapshots).toBe('function');
      expect(typeof result.current.restoreFromSnapshot).toBe('function');
      expect(typeof result.current.clearError).toBe('function');
      expect(typeof result.current.clearPreview).toBe('function');
    });

    it('should return stable function references', () => {
      const { result, rerender } = renderHook(() => useMergeOperations());

      const firstRefs = {
        previewMerge: result.current.previewMerge,
        executeMerge: result.current.executeMerge,
        validateMerge: result.current.validateMerge,
        // Note: clearError depends on sub-hooks and may change across renders
      };

      rerender();

      expect(result.current.previewMerge).toBe(firstRefs.previewMerge);
      expect(result.current.executeMerge).toBe(firstRefs.executeMerge);
      expect(result.current.validateMerge).toBe(firstRefs.validateMerge);
      // clearError stability not guaranteed due to composed hook dependencies
    });
  });

  describe('previewMerge', () => {
    const mockPreviewData = {
      primary_entity: { id: 'primary-1', first_name: 'John' },
      duplicate_entities: [{ id: 'dup-1', first_name: 'Jon' }],
      field_comparisons: [
        {
          field_name: 'first_name',
          values: [
            { entity_id: 'primary-1', value: 'John', source: 'primary' },
            { entity_id: 'dup-1', value: 'Jon', source: 'duplicate' },
          ],
          recommended_source: 'primary-1',
          confidence: 0.9,
        },
      ],
      relationship_summary: {
        emails: 2,
        phones: 1,
        companies: 1,
        addresses: 0,
        social_profiles: 0,
        total: 4,
      },
      warnings: [],
    };

    it('should generate merge preview successfully', async () => {
      mockMergeApi.preview.mockResolvedValue({
        success: true,
        data: mockPreviewData,
      });

      const { result } = renderHook(() => useMergeOperations());

      let preview: any;
      await act(async () => {
        preview = await result.current.previewMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
        });
      });

      expect(preview).toEqual(mockPreviewData);
      expect(result.current.mergePreview).toEqual(mockPreviewData);
      expect(result.current.isLoading).toBe(false);
      expect(result.current.error).toBeNull();
    });

    it('should set loading state during preview', async () => {
      let resolvePromise: (value: any) => void;
      mockMergeApi.preview.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolvePromise = resolve;
          })
      );

      const { result } = renderHook(() => useMergeOperations());

      act(() => {
        result.current.previewMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
        });
      });

      expect(result.current.isLoading).toBe(true);

      await act(async () => {
        resolvePromise!({ success: true, data: mockPreviewData });
      });

      expect(result.current.isLoading).toBe(false);
    });

    it('should handle preview failure with error response', async () => {
      mockMergeApi.preview.mockResolvedValue({
        success: false,
        error: 'Entity not found',
      });

      const { result } = renderHook(() => useMergeOperations());

      let preview: any;
      await act(async () => {
        preview = await result.current.previewMerge({
          primaryEntityId: 'invalid-id',
          duplicateEntityIds: ['dup-1'],
        });
      });

      expect(preview).toBeNull();
      expect(result.current.mergePreview).toBeNull();
      expect(result.current.error).toBe('Entity not found');
    });

    it('should handle preview exception', async () => {
      mockMergeApi.preview.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() => useMergeOperations());

      let preview: any;
      await act(async () => {
        preview = await result.current.previewMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
        });
      });

      expect(preview).toBeNull();
      expect(result.current.error).toBe('Network error');
    });

    it('should pass field selections to API', async () => {
      mockMergeApi.preview.mockResolvedValue({
        success: true,
        data: mockPreviewData,
      });

      const { result } = renderHook(() => useMergeOperations());

      const fieldSelections = {
        first_name: { source_entity_id: 'primary-1', value: 'John' },
      };

      await act(async () => {
        await result.current.previewMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
          fieldSelections,
        });
      });

      expect(mockMergeApi.preview).toHaveBeenCalledWith({
        primaryEntityId: 'primary-1',
        duplicateEntityIds: ['dup-1'],
        fieldSelections,
      });
    });
  });

  describe('executeMerge', () => {
    const mockMergeResult = {
      merged_entity: { id: 'merged-1', first_name: 'John' },
      merge_history_id: 'history-1',
      snapshot_ids: ['snapshot-1', 'snapshot-2'],
      deleted_entity_ids: ['dup-1'],
      relationships_transferred: 5,
    };

    it('should execute merge successfully', async () => {
      mockMergeApi.execute.mockResolvedValue({
        success: true,
        data: mockMergeResult,
      });

      const { result } = renderHook(() => useMergeOperations());

      let mergeResult: any;
      await act(async () => {
        mergeResult = await result.current.executeMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
          fieldSelections: {
            first_name: { source_entity_id: 'primary-1', value: 'John' },
          },
        });
      });

      expect(mergeResult).toEqual(mockMergeResult);
      expect(result.current.isLoading).toBe(false);
      expect(result.current.error).toBeNull();
    });

    it('should clear preview and validation after successful merge', async () => {
      mockMergeApi.preview.mockResolvedValue({
        success: true,
        data: { primary_entity: {}, duplicate_entities: [] },
      });
      mockMergeApi.validate.mockResolvedValue({
        success: true,
        data: { is_valid: true, errors: [], warnings: [] },
      });
      mockMergeApi.execute.mockResolvedValue({
        success: true,
        data: mockMergeResult,
      });

      const { result } = renderHook(() => useMergeOperations());

      // First set preview and validation
      await act(async () => {
        await result.current.previewMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
        });
      });

      await act(async () => {
        await result.current.validateMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
          fieldSelections: {},
        });
      });

      expect(result.current.mergePreview).not.toBeNull();
      expect(result.current.validationResult).not.toBeNull();

      // Execute merge
      await act(async () => {
        await result.current.executeMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
          fieldSelections: {},
        });
      });

      // Preview and validation should be cleared
      expect(result.current.mergePreview).toBeNull();
      expect(result.current.validationResult).toBeNull();
    });

    it('should handle merge failure', async () => {
      mockMergeApi.execute.mockResolvedValue({
        success: false,
        error: 'Merge validation failed',
      });

      const { result } = renderHook(() => useMergeOperations());

      let mergeResult: any;
      await act(async () => {
        mergeResult = await result.current.executeMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
          fieldSelections: {},
        });
      });

      expect(mergeResult).toBeNull();
      expect(result.current.error).toBe('Merge validation failed');
    });

    it('should default createSnapshot to true', async () => {
      mockMergeApi.execute.mockResolvedValue({
        success: true,
        data: mockMergeResult,
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.executeMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
          fieldSelections: {},
        });
      });

      expect(mockMergeApi.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          createSnapshot: true,
        })
      );
    });

    it('should respect createSnapshot parameter', async () => {
      mockMergeApi.execute.mockResolvedValue({
        success: true,
        data: mockMergeResult,
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.executeMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
          fieldSelections: {},
          createSnapshot: false,
        });
      });

      expect(mockMergeApi.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          createSnapshot: false,
        })
      );
    });
  });

  describe('validateMerge', () => {
    const mockValidationResult = {
      is_valid: true,
      errors: [],
      warnings: ['Some data may be lost'],
      field_issues: [],
    };

    it('should validate merge parameters successfully', async () => {
      mockMergeApi.validate.mockResolvedValue({
        success: true,
        data: mockValidationResult,
      });

      const { result } = renderHook(() => useMergeOperations());

      let validationResult: any;
      await act(async () => {
        validationResult = await result.current.validateMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
          fieldSelections: {},
        });
      });

      expect(validationResult).toEqual(mockValidationResult);
      expect(result.current.validationResult).toEqual(mockValidationResult);
    });

    it('should return validation with errors', async () => {
      const invalidResult = {
        is_valid: false,
        errors: ['Primary entity not found'],
        warnings: [],
        field_issues: [
          {
            field_name: 'email',
            issue: 'Conflicting values',
            severity: 'error',
          },
        ],
      };

      mockMergeApi.validate.mockResolvedValue({
        success: true,
        data: invalidResult,
      });

      const { result } = renderHook(() => useMergeOperations());

      let validationResult: any;
      await act(async () => {
        validationResult = await result.current.validateMerge({
          primaryEntityId: 'invalid',
          duplicateEntityIds: ['dup-1'],
          fieldSelections: {},
        });
      });

      expect(validationResult?.is_valid).toBe(false);
      expect(validationResult?.errors).toContain('Primary entity not found');
    });

    it('should handle validation failure', async () => {
      mockMergeApi.validate.mockResolvedValue({
        success: false,
        error: 'Server error',
      });

      const { result } = renderHook(() => useMergeOperations());

      let validationResult: any;
      await act(async () => {
        validationResult = await result.current.validateMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
          fieldSelections: {},
        });
      });

      expect(validationResult).toBeNull();
      expect(result.current.error).toBe('Server error');
    });
  });

  describe('undoMerge', () => {
    const mockUndoResult = {
      restored_entities: [{ id: 'dup-1', first_name: 'Jon' }],
      deleted_merged_entity_id: 'merged-1',
      relationships_restored: 3,
    };

    it('should undo merge successfully', async () => {
      mockMergeApi.undo.mockResolvedValue({
        success: true,
        data: mockUndoResult,
      });

      const { result } = renderHook(() => useMergeOperations());

      let undoResult: any;
      await act(async () => {
        undoResult = await result.current.undoMerge('history-1');
      });

      expect(undoResult).toEqual(mockUndoResult);
      expect(result.current.error).toBeNull();
    });

    it('should handle undo failure', async () => {
      mockMergeApi.undo.mockResolvedValue({
        success: false,
        error: 'Merge cannot be undone',
      });

      const { result } = renderHook(() => useMergeOperations());

      let undoResult: any;
      await act(async () => {
        undoResult = await result.current.undoMerge('history-1');
      });

      expect(undoResult).toBeNull();
      expect(result.current.error).toBe('Merge cannot be undone');
    });

    it('should handle undo exception', async () => {
      mockMergeApi.undo.mockRejectedValue(new Error('Connection lost'));

      const { result } = renderHook(() => useMergeOperations());

      let undoResult: any;
      await act(async () => {
        undoResult = await result.current.undoMerge('history-1');
      });

      expect(undoResult).toBeNull();
      expect(result.current.error).toBe('Connection lost');
    });
  });

  describe('canUndoMerge', () => {
    it('should return true when merge can be undone', async () => {
      mockMergeApi.canUndo.mockResolvedValue({
        success: true,
        data: { can_undo: true },
      });

      const { result } = renderHook(() => useMergeOperations());

      let canUndoResult: any;
      await act(async () => {
        canUndoResult = await result.current.canUndoMerge('history-1');
      });

      expect(canUndoResult?.can_undo).toBe(true);
    });

    it('should return false with reason when merge cannot be undone', async () => {
      mockMergeApi.canUndo.mockResolvedValue({
        success: true,
        data: {
          can_undo: false,
          reason: 'Undo window expired',
          expires_at: '2024-01-01T00:00:00Z',
        },
      });

      const { result } = renderHook(() => useMergeOperations());

      let canUndoResult: any;
      await act(async () => {
        canUndoResult = await result.current.canUndoMerge('history-1');
      });

      expect(canUndoResult?.can_undo).toBe(false);
      expect(canUndoResult?.reason).toBe('Undo window expired');
    });

    it('should handle canUndo failure', async () => {
      mockMergeApi.canUndo.mockResolvedValue({
        success: false,
        error: 'History not found',
      });

      const { result } = renderHook(() => useMergeOperations());

      let canUndoResult: any;
      await act(async () => {
        canUndoResult = await result.current.canUndoMerge('invalid-id');
      });

      expect(canUndoResult).toBeNull();
      expect(result.current.error).toBe('History not found');
    });
  });

  describe('getMergeHistory', () => {
    const mockHistoryData = {
      history: [
        { id: 'history-1', merged_at: '2024-01-01T00:00:00Z' },
        { id: 'history-2', merged_at: '2024-01-02T00:00:00Z' },
      ],
      total_count: 10,
      has_more: true,
    };

    it('should fetch merge history successfully', async () => {
      mockMergeApi.getHistory.mockResolvedValue({
        success: true,
        data: mockHistoryData,
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.getMergeHistory();
      });

      expect(result.current.mergeHistory).toHaveLength(2);
      expect(result.current.totalCount).toBe(10);
      expect(result.current.hasMore).toBe(true);
    });

    it('should use default limit and offset', async () => {
      mockMergeApi.getHistory.mockResolvedValue({
        success: true,
        data: mockHistoryData,
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.getMergeHistory();
      });

      expect(mockMergeApi.getHistory).toHaveBeenCalledWith({
        entityId: undefined,
        limit: 50,
        offset: 0,
      });
    });

    it('should pass custom parameters', async () => {
      mockMergeApi.getHistory.mockResolvedValue({
        success: true,
        data: mockHistoryData,
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.getMergeHistory({
          entityId: 'entity-1',
          limit: 10,
          offset: 20,
        });
      });

      expect(mockMergeApi.getHistory).toHaveBeenCalledWith({
        entityId: 'entity-1',
        limit: 10,
        offset: 20,
      });
    });

    it('should handle history fetch failure', async () => {
      mockMergeApi.getHistory.mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.getMergeHistory();
      });

      expect(result.current.mergeHistory).toEqual([]);
      expect(result.current.error).toBe('Database error');
    });
  });

  describe('getRecentMerges', () => {
    const mockRecentData = [
      { id: 'recent-1', merged_at: '2024-01-03T00:00:00Z' },
      { id: 'recent-2', merged_at: '2024-01-02T00:00:00Z' },
    ];

    it('should fetch recent merges successfully', async () => {
      mockMergeApi.getRecent.mockResolvedValue({
        success: true,
        data: mockRecentData,
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.getRecentMerges();
      });

      expect(result.current.recentMerges).toHaveLength(2);
    });

    it('should use default limit of 10', async () => {
      mockMergeApi.getRecent.mockResolvedValue({
        success: true,
        data: mockRecentData,
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.getRecentMerges();
      });

      expect(mockMergeApi.getRecent).toHaveBeenCalledWith(10);
    });

    it('should pass custom limit', async () => {
      mockMergeApi.getRecent.mockResolvedValue({
        success: true,
        data: mockRecentData,
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.getRecentMerges(5);
      });

      expect(mockMergeApi.getRecent).toHaveBeenCalledWith(5);
    });

    it('should handle response with history property', async () => {
      mockMergeApi.getRecent.mockResolvedValue({
        success: true,
        data: { history: mockRecentData },
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.getRecentMerges();
      });

      expect(result.current.recentMerges).toHaveLength(2);
    });

    it('should handle recent merges fetch failure', async () => {
      mockMergeApi.getRecent.mockResolvedValue({
        success: false,
        error: 'Failed to fetch',
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.getRecentMerges();
      });

      expect(result.current.recentMerges).toEqual([]);
      expect(result.current.error).toBe('Failed to fetch');
    });
  });

  describe('createSnapshot', () => {
    const mockSnapshot = {
      id: 'snapshot-1',
      entity_id: 'entity-1',
      data: { first_name: 'John' },
      created_at: '2024-01-01T00:00:00Z',
    };

    it('should create snapshot successfully', async () => {
      mockMergeApi.createSnapshot.mockResolvedValue({
        success: true,
        data: mockSnapshot,
      });

      const { result } = renderHook(() => useMergeOperations());

      let snapshot: any;
      await act(async () => {
        snapshot = await result.current.createSnapshot({
          entityId: 'entity-1',
        });
      });

      expect(snapshot).toEqual(mockSnapshot);
    });

    it('should pass metadata to API', async () => {
      mockMergeApi.createSnapshot.mockResolvedValue({
        success: true,
        data: mockSnapshot,
      });

      const { result } = renderHook(() => useMergeOperations());

      const metadata = { reason: 'Before merge', user: 'admin' };
      await act(async () => {
        await result.current.createSnapshot({
          entityId: 'entity-1',
          metadata,
        });
      });

      expect(mockMergeApi.createSnapshot).toHaveBeenCalledWith({
        entityId: 'entity-1',
        metadata,
      });
    });

    it('should handle snapshot creation failure', async () => {
      mockMergeApi.createSnapshot.mockResolvedValue({
        success: false,
        error: 'Entity not found',
      });

      const { result } = renderHook(() => useMergeOperations());

      let snapshot: any;
      await act(async () => {
        snapshot = await result.current.createSnapshot({
          entityId: 'invalid-id',
        });
      });

      expect(snapshot).toBeNull();
      expect(result.current.error).toBe('Entity not found');
    });
  });

  describe('getSnapshots', () => {
    const mockSnapshots = [
      { id: 'snapshot-1', created_at: '2024-01-01T00:00:00Z' },
      { id: 'snapshot-2', created_at: '2024-01-02T00:00:00Z' },
    ];

    it('should fetch snapshots successfully', async () => {
      mockMergeApi.getSnapshots.mockResolvedValue({
        success: true,
        data: mockSnapshots,
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.getSnapshots('entity-1');
      });

      expect(result.current.snapshots).toHaveLength(2);
    });

    it('should handle response with snapshots property', async () => {
      mockMergeApi.getSnapshots.mockResolvedValue({
        success: true,
        data: { snapshots: mockSnapshots },
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.getSnapshots('entity-1');
      });

      expect(result.current.snapshots).toHaveLength(2);
    });

    it('should handle snapshots fetch failure', async () => {
      mockMergeApi.getSnapshots.mockResolvedValue({
        success: false,
        error: 'No snapshots found',
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.getSnapshots('entity-1');
      });

      expect(result.current.snapshots).toEqual([]);
      expect(result.current.error).toBe('No snapshots found');
    });
  });

  describe('restoreFromSnapshot', () => {
    const mockRestoredEntity = {
      id: 'entity-1',
      first_name: 'John',
      restored: true,
    };

    it('should restore from snapshot successfully', async () => {
      mockMergeApi.restoreFromSnapshot.mockResolvedValue({
        success: true,
        data: mockRestoredEntity,
      });

      const { result } = renderHook(() => useMergeOperations());

      let restored: any;
      await act(async () => {
        restored = await result.current.restoreFromSnapshot('snapshot-1');
      });

      expect(restored).toEqual(mockRestoredEntity);
    });

    it('should handle restore failure', async () => {
      mockMergeApi.restoreFromSnapshot.mockResolvedValue({
        success: false,
        error: 'Snapshot corrupted',
      });

      const { result } = renderHook(() => useMergeOperations());

      let restored: any;
      await act(async () => {
        restored = await result.current.restoreFromSnapshot('snapshot-1');
      });

      expect(restored).toBeNull();
      expect(result.current.error).toBe('Snapshot corrupted');
    });

    it('should handle restore exception', async () => {
      mockMergeApi.restoreFromSnapshot.mockRejectedValue(
        new Error('Database locked')
      );

      const { result } = renderHook(() => useMergeOperations());

      let restored: any;
      await act(async () => {
        restored = await result.current.restoreFromSnapshot('snapshot-1');
      });

      expect(restored).toBeNull();
      expect(result.current.error).toBe('Database locked');
    });
  });

  describe('clearError', () => {
    it('should clear error state', async () => {
      mockMergeApi.preview.mockResolvedValue({
        success: false,
        error: 'Some error',
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.previewMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
        });
      });

      expect(result.current.error).toBe('Some error');

      act(() => {
        result.current.clearError();
      });

      expect(result.current.error).toBeNull();
    });
  });

  describe('clearPreview', () => {
    it('should clear merge preview and validation result', async () => {
      mockMergeApi.preview.mockResolvedValue({
        success: true,
        data: { primary_entity: {}, duplicate_entities: [] },
      });
      mockMergeApi.validate.mockResolvedValue({
        success: true,
        data: { is_valid: true, errors: [], warnings: [] },
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.previewMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
        });
      });

      await act(async () => {
        await result.current.validateMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
          fieldSelections: {},
        });
      });

      expect(result.current.mergePreview).not.toBeNull();
      expect(result.current.validationResult).not.toBeNull();

      act(() => {
        result.current.clearPreview();
      });

      expect(result.current.mergePreview).toBeNull();
      expect(result.current.validationResult).toBeNull();
    });
  });

  describe('error handling', () => {
    it('should clear previous error on new operation', async () => {
      mockMergeApi.preview
        .mockResolvedValueOnce({
          success: false,
          error: 'First error',
        })
        .mockResolvedValueOnce({
          success: true,
          data: { primary_entity: {}, duplicate_entities: [] },
        });

      const { result } = renderHook(() => useMergeOperations());

      // First call fails
      await act(async () => {
        await result.current.previewMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
        });
      });

      expect(result.current.error).toBe('First error');

      // Second call succeeds
      await act(async () => {
        await result.current.previewMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
        });
      });

      expect(result.current.error).toBeNull();
    });

    it('should handle non-Error exceptions', async () => {
      mockMergeApi.preview.mockRejectedValue('String error');

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.previewMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
        });
      });

      expect(result.current.error).toBe('Unknown error occurred');
    });

    it('should use default error message when response has no error', async () => {
      mockMergeApi.execute.mockResolvedValue({
        success: false,
        // No error property
      });

      const { result } = renderHook(() => useMergeOperations());

      await act(async () => {
        await result.current.executeMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
          fieldSelections: {},
        });
      });

      expect(result.current.error).toBe('Failed to execute merge');
    });
  });

  describe('loading state management', () => {
    it('should manage loading state correctly during sequential operations', async () => {
      mockMergeApi.preview.mockResolvedValue({
        success: true,
        data: { primary_entity: {}, duplicate_entities: [] },
      });
      mockMergeApi.validate.mockResolvedValue({
        success: true,
        data: { is_valid: true, errors: [], warnings: [] },
      });

      const { result } = renderHook(() => useMergeOperations());

      expect(result.current.isLoading).toBe(false);

      const previewPromise = act(async () => {
        await result.current.previewMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
        });
      });

      await previewPromise;
      expect(result.current.isLoading).toBe(false);

      const validatePromise = act(async () => {
        await result.current.validateMerge({
          primaryEntityId: 'primary-1',
          duplicateEntityIds: ['dup-1'],
          fieldSelections: {},
        });
      });

      await validatePromise;
      expect(result.current.isLoading).toBe(false);
    });
  });
});
