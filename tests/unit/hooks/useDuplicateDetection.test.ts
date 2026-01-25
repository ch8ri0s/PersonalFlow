/**
 * @vitest-environment happy-dom
 */
import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { useDuplicateDetection } from '../../../src/renderer/src/hooks/domain/useDuplicateDetection';
import type { DuplicateGroup } from '../../../src/contracts/dedup/duplicate-detection.contract';

// Mock the logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock window.kg.duplicate API
const mockDuplicateApi = {
  findAll: vi.fn(),
  findForEntity: vi.fn(),
  getGroups: vi.fn(),
  getGroup: vi.fn(),
  createBatch: vi.fn(),
  getBatchQueue: vi.fn(),
  markReviewed: vi.fn(),
  dismiss: vi.fn(),
};

// Setup window.kg mock - augment existing window from happy-dom
beforeEach(() => {
  // happy-dom provides window, we just need to add our kg mock
  (window as any).kg = {
    duplicate: mockDuplicateApi,
  };
});

afterEach(() => {
  vi.clearAllMocks();
  // Clean up our mock but don't delete window
  delete (window as any).kg;
});

// Sample test data
const createMockGroup = (
  id: string,
  overrides: Partial<DuplicateGroup> = {}
): DuplicateGroup => ({
  id,
  entity_type: 'Contact',
  confidence_score: 0.85,
  detection_method: 'hybrid',
  status: 'pending',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  member_count: 2,
  members: [
    {
      entity_id: `entity-${id}-1`,
      role: 'primary',
      added_at: new Date().toISOString(),
    },
    {
      entity_id: `entity-${id}-2`,
      role: 'duplicate',
      added_at: new Date().toISOString(),
    },
  ],
  ...overrides,
});

describe('useDuplicateDetection', () => {
  describe('initialization', () => {
    it('should return initial state', () => {
      const { result } = renderHook(() => useDuplicateDetection());

      expect(result.current.groups).toEqual([]);
      expect(result.current.currentGroup).toBeNull();
      expect(result.current.isLoading).toBe(false);
      expect(result.current.error).toBeNull();
      expect(result.current.totalCount).toBe(0);
      expect(result.current.hasMore).toBe(false);
      expect(result.current.batchSession).toBeNull();
      expect(result.current.currentBatchGroup).toBeNull();
    });

    it('should return stable function references', () => {
      const { result, rerender } = renderHook(() => useDuplicateDetection());

      const initialRefs = {
        findAllDuplicates: result.current.findAllDuplicates,
        getGroups: result.current.getGroups,
        createBatch: result.current.createBatch,
        navigateToBatchGroup: result.current.navigateToBatchGroup,
        nextBatchGroup: result.current.nextBatchGroup,
        previousBatchGroup: result.current.previousBatchGroup,
        recordBatchDecision: result.current.recordBatchDecision,
        endBatchSession: result.current.endBatchSession,
      };

      rerender();

      expect(result.current.findAllDuplicates).toBe(
        initialRefs.findAllDuplicates
      );
      expect(result.current.getGroups).toBe(initialRefs.getGroups);
      expect(result.current.createBatch).toBe(initialRefs.createBatch);
      expect(result.current.navigateToBatchGroup).toBe(
        initialRefs.navigateToBatchGroup
      );
      expect(result.current.nextBatchGroup).toBe(initialRefs.nextBatchGroup);
      expect(result.current.previousBatchGroup).toBe(
        initialRefs.previousBatchGroup
      );
      expect(result.current.recordBatchDecision).toBe(
        initialRefs.recordBatchDecision
      );
      expect(result.current.endBatchSession).toBe(initialRefs.endBatchSession);
    });
  });

  describe('findAllDuplicates', () => {
    it('should fetch duplicates and update state', async () => {
      const mockGroups = [
        createMockGroup('group-1'),
        createMockGroup('group-2'),
      ];
      mockDuplicateApi.findAll.mockResolvedValue({
        success: true,
        data: {
          duplicate_groups: mockGroups,
          total_groups: 2,
          total_entities_affected: 4,
          detection_time_ms: 100,
        },
      });
      // findAllDuplicates also calls getGroups to refresh after detection
      mockDuplicateApi.getGroups.mockResolvedValue({
        success: true,
        data: {
          groups: mockGroups,
          total_count: 2,
          has_more: false,
        },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.findAllDuplicates();
      });

      expect(result.current.groups).toEqual(mockGroups);
      expect(result.current.totalCount).toBe(2);
      expect(result.current.error).toBeNull();
    });

    it('should set loading state during fetch', async () => {
      let resolvePromise: (value: any) => void;
      mockDuplicateApi.findAll.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolvePromise = resolve;
          })
      );

      const { result } = renderHook(() => useDuplicateDetection());

      act(() => {
        result.current.findAllDuplicates();
      });

      expect(result.current.isLoading).toBe(true);

      await act(async () => {
        resolvePromise!({
          success: true,
          data: { duplicate_groups: [], total_groups: 0 },
        });
      });

      expect(result.current.isLoading).toBe(false);
    });

    it('should handle errors', async () => {
      mockDuplicateApi.findAll.mockResolvedValue({
        success: false,
        error: 'Database connection failed',
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.findAllDuplicates();
      });

      expect(result.current.error).toBe('Database connection failed');
      expect(result.current.groups).toEqual([]);
    });

    it('should pass entityType parameter', async () => {
      mockDuplicateApi.findAll.mockResolvedValue({
        success: true,
        data: { duplicate_groups: [], total_groups: 0 },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.findAllDuplicates({ entityType: 'Company' });
      });

      expect(mockDuplicateApi.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ entityType: 'Company' })
      );
    });
  });

  describe('findForEntity', () => {
    it('should find duplicates for a specific entity', async () => {
      mockDuplicateApi.findForEntity.mockResolvedValue({
        success: true,
        data: {
          has_duplicates: true,
          potential_duplicates: [
            {
              entity: { id: 'dup-1', first_name: 'John', last_name: 'Doe' },
              confidence_score: 0.9,
              field_scores: { email: 1.0, name: 0.8 },
            },
          ],
        },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      let findResult: any;
      await act(async () => {
        findResult = await result.current.findForEntity('entity-1');
      });

      expect(findResult).not.toBeNull();
      expect(findResult.hasDuplicates).toBe(true);
      expect(findResult.potentialDuplicates).toHaveLength(1);
      expect(findResult.potentialDuplicates[0].confidenceScore).toBe(0.9);
    });

    it('should return null on error', async () => {
      mockDuplicateApi.findForEntity.mockResolvedValue({
        success: false,
        error: 'Entity not found',
      });

      const { result } = renderHook(() => useDuplicateDetection());

      let findResult: any;
      await act(async () => {
        findResult = await result.current.findForEntity('nonexistent');
      });

      expect(findResult).toBeNull();
      expect(result.current.error).toBe('Entity not found');
    });
  });

  describe('getGroups', () => {
    it('should fetch groups with pagination', async () => {
      const mockGroups = [createMockGroup('group-1')];
      mockDuplicateApi.getGroups.mockResolvedValue({
        success: true,
        data: {
          groups: mockGroups,
          total_count: 10,
          has_more: true,
        },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.getGroups({ limit: 5, offset: 0 });
      });

      expect(result.current.groups).toEqual(mockGroups);
      expect(result.current.totalCount).toBe(10);
      expect(result.current.hasMore).toBe(true);
    });

    it('should pass filter parameters', async () => {
      mockDuplicateApi.getGroups.mockResolvedValue({
        success: true,
        data: { groups: [], total_count: 0, has_more: false },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.getGroups({
          status: 'pending',
          entityType: 'Contact',
          confidenceMin: 0.7,
          confidenceMax: 1.0,
          batchId: 'batch-123',
        });
      });

      expect(mockDuplicateApi.getGroups).toHaveBeenCalledWith(
        expect.objectContaining({
          filters: {
            status: 'pending',
            entity_type: 'Contact',
            confidence_min: 0.7,
            confidence_max: 1.0,
            batch_id: 'batch-123',
          },
        })
      );
    });
  });

  describe('getGroup', () => {
    it('should fetch a single group', async () => {
      const mockGroup = createMockGroup('group-1');
      mockDuplicateApi.getGroup.mockResolvedValue({
        success: true,
        data: mockGroup,
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.getGroup('group-1');
      });

      expect(result.current.currentGroup).toEqual(mockGroup);
    });
  });

  describe('createBatch', () => {
    it('should create a batch from group IDs', async () => {
      const mockGroups = [
        createMockGroup('group-1'),
        createMockGroup('group-2'),
      ];
      mockDuplicateApi.createBatch.mockResolvedValue({
        success: true,
        data: { batch_id: 'batch-123', group_count: 2 },
      });
      mockDuplicateApi.getBatchQueue.mockResolvedValue({
        success: true,
        data: {
          groups: mockGroups,
          current_index: 0,
          total_count: 2,
        },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      let batchId: string | null = null;
      await act(async () => {
        batchId = await result.current.createBatch(
          ['group-1', 'group-2'],
          'Test Batch'
        );
      });

      expect(batchId).toBe('batch-123');
      expect(mockDuplicateApi.createBatch).toHaveBeenCalledWith({
        groupIds: ['group-1', 'group-2'],
        batchName: 'Test Batch',
      });
    });

    it('should initialize batch session after creation', async () => {
      const mockGroups = [
        createMockGroup('group-1'),
        createMockGroup('group-2'),
      ];
      mockDuplicateApi.createBatch.mockResolvedValue({
        success: true,
        data: { batch_id: 'batch-123', group_count: 2 },
      });
      mockDuplicateApi.getBatchQueue.mockResolvedValue({
        success: true,
        data: {
          groups: mockGroups,
          current_index: 0,
          total_count: 2,
        },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.createBatch(['group-1', 'group-2']);
      });

      expect(result.current.batchSession).not.toBeNull();
      expect(result.current.batchSession?.batchId).toBe('batch-123');
      expect(result.current.batchSession?.groups).toEqual(mockGroups);
      expect(result.current.batchSession?.currentIndex).toBe(0);
      expect(result.current.batchSession?.totalCount).toBe(2);
      expect(result.current.batchSession?.reviewedCount).toBe(0);
      expect(result.current.batchSession?.mergedCount).toBe(0);
      expect(result.current.batchSession?.skippedCount).toBe(0);
      expect(result.current.batchSession?.dismissedCount).toBe(0);
    });

    it('should return null and set error for empty group IDs', async () => {
      const { result } = renderHook(() => useDuplicateDetection());

      let batchId: string | null = null;
      await act(async () => {
        batchId = await result.current.createBatch([]);
      });

      expect(batchId).toBeNull();
      expect(result.current.error).toBe('No groups selected for batch review');
      expect(mockDuplicateApi.createBatch).not.toHaveBeenCalled();
    });

    it('should handle API error', async () => {
      mockDuplicateApi.createBatch.mockResolvedValue({
        success: false,
        error: 'Failed to create batch',
      });

      const { result } = renderHook(() => useDuplicateDetection());

      let batchId: string | null = null;
      await act(async () => {
        batchId = await result.current.createBatch(['group-1']);
      });

      expect(batchId).toBeNull();
      expect(result.current.error).toBe('Failed to create batch');
      expect(result.current.batchSession).toBeNull();
    });
  });

  describe('getBatchQueue', () => {
    it('should fetch batch queue groups', async () => {
      const mockGroups = [
        createMockGroup('group-1'),
        createMockGroup('group-2'),
      ];
      mockDuplicateApi.getBatchQueue.mockResolvedValue({
        success: true,
        data: {
          groups: mockGroups,
          current_index: 0,
          total_count: 2,
        },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      let queueGroups: DuplicateGroup[] = [];
      await act(async () => {
        queueGroups = await result.current.getBatchQueue('batch-123');
      });

      expect(queueGroups).toEqual(mockGroups);
      expect(mockDuplicateApi.getBatchQueue).toHaveBeenCalledWith('batch-123');
    });

    it('should return empty array on error', async () => {
      mockDuplicateApi.getBatchQueue.mockResolvedValue({
        success: false,
        error: 'Batch not found',
      });

      const { result } = renderHook(() => useDuplicateDetection());

      let queueGroups: DuplicateGroup[] = [];
      await act(async () => {
        queueGroups = await result.current.getBatchQueue('nonexistent');
      });

      expect(queueGroups).toEqual([]);
      expect(result.current.error).toBe('Batch not found');
    });
  });

  describe('markReviewed', () => {
    it('should mark group as reviewed and remove from list', async () => {
      const mockGroups = [
        createMockGroup('group-1'),
        createMockGroup('group-2'),
      ];
      mockDuplicateApi.getGroups.mockResolvedValue({
        success: true,
        data: { groups: mockGroups, total_count: 2, has_more: false },
      });
      mockDuplicateApi.markReviewed.mockResolvedValue({ success: true });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.getGroups();
      });

      expect(result.current.groups).toHaveLength(2);

      await act(async () => {
        await result.current.markReviewed('group-1', 'merge');
      });

      expect(result.current.groups).toHaveLength(1);
      expect(result.current.groups[0].id).toBe('group-2');
    });

    it('should map skip to keep-separate', async () => {
      mockDuplicateApi.markReviewed.mockResolvedValue({ success: true });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.markReviewed('group-1', 'skip');
      });

      expect(mockDuplicateApi.markReviewed).toHaveBeenCalledWith(
        'group-1',
        'keep-separate'
      );
    });
  });

  describe('dismiss', () => {
    it('should dismiss group and remove from list', async () => {
      const mockGroups = [
        createMockGroup('group-1'),
        createMockGroup('group-2'),
      ];
      mockDuplicateApi.getGroups.mockResolvedValue({
        success: true,
        data: { groups: mockGroups, total_count: 2, has_more: false },
      });
      mockDuplicateApi.dismiss.mockResolvedValue({ success: true });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.getGroups();
      });

      await act(async () => {
        await result.current.dismiss('group-1', 'Not a duplicate');
      });

      expect(result.current.groups).toHaveLength(1);
      expect(result.current.groups[0].id).toBe('group-2');
    });
  });

  describe('clearError', () => {
    it('should clear the error state', async () => {
      mockDuplicateApi.findAll.mockResolvedValue({
        success: false,
        error: 'Test error',
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.findAllDuplicates();
      });

      expect(result.current.error).toBe('Test error');

      act(() => {
        result.current.clearError();
      });

      expect(result.current.error).toBeNull();
    });
  });

  describe('batch navigation - currentBatchGroup', () => {
    it('should return null when no batch session', () => {
      const { result } = renderHook(() => useDuplicateDetection());

      expect(result.current.currentBatchGroup).toBeNull();
    });

    it('should return current group from batch session', async () => {
      const mockGroups = [
        createMockGroup('group-1'),
        createMockGroup('group-2'),
      ];
      mockDuplicateApi.createBatch.mockResolvedValue({
        success: true,
        data: { batch_id: 'batch-123', group_count: 2 },
      });
      mockDuplicateApi.getBatchQueue.mockResolvedValue({
        success: true,
        data: { groups: mockGroups, current_index: 0, total_count: 2 },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.createBatch(['group-1', 'group-2']);
      });

      expect(result.current.currentBatchGroup).toEqual(mockGroups[0]);
    });
  });

  describe('batch navigation - navigateToBatchGroup', () => {
    it('should navigate to specific index', async () => {
      const mockGroups = [
        createMockGroup('group-1'),
        createMockGroup('group-2'),
        createMockGroup('group-3'),
      ];
      mockDuplicateApi.createBatch.mockResolvedValue({
        success: true,
        data: { batch_id: 'batch-123', group_count: 3 },
      });
      mockDuplicateApi.getBatchQueue.mockResolvedValue({
        success: true,
        data: { groups: mockGroups, current_index: 0, total_count: 3 },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.createBatch(['group-1', 'group-2', 'group-3']);
      });

      act(() => {
        result.current.navigateToBatchGroup(2);
      });

      expect(result.current.batchSession?.currentIndex).toBe(2);
      expect(result.current.currentBatchGroup?.id).toBe('group-3');
    });

    it('should not navigate to invalid index (negative)', async () => {
      const mockGroups = [createMockGroup('group-1')];
      mockDuplicateApi.createBatch.mockResolvedValue({
        success: true,
        data: { batch_id: 'batch-123', group_count: 1 },
      });
      mockDuplicateApi.getBatchQueue.mockResolvedValue({
        success: true,
        data: { groups: mockGroups, current_index: 0, total_count: 1 },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.createBatch(['group-1']);
      });

      act(() => {
        result.current.navigateToBatchGroup(-1);
      });

      expect(result.current.batchSession?.currentIndex).toBe(0);
    });

    it('should not navigate beyond array bounds', async () => {
      const mockGroups = [createMockGroup('group-1')];
      mockDuplicateApi.createBatch.mockResolvedValue({
        success: true,
        data: { batch_id: 'batch-123', group_count: 1 },
      });
      mockDuplicateApi.getBatchQueue.mockResolvedValue({
        success: true,
        data: { groups: mockGroups, current_index: 0, total_count: 1 },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.createBatch(['group-1']);
      });

      act(() => {
        result.current.navigateToBatchGroup(5);
      });

      expect(result.current.batchSession?.currentIndex).toBe(0);
    });

    it('should do nothing when no batch session', () => {
      const { result } = renderHook(() => useDuplicateDetection());

      act(() => {
        result.current.navigateToBatchGroup(1);
      });

      expect(result.current.batchSession).toBeNull();
    });
  });

  describe('batch navigation - nextBatchGroup', () => {
    it('should advance to next group', async () => {
      const mockGroups = [
        createMockGroup('group-1'),
        createMockGroup('group-2'),
      ];
      mockDuplicateApi.createBatch.mockResolvedValue({
        success: true,
        data: { batch_id: 'batch-123', group_count: 2 },
      });
      mockDuplicateApi.getBatchQueue.mockResolvedValue({
        success: true,
        data: { groups: mockGroups, current_index: 0, total_count: 2 },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.createBatch(['group-1', 'group-2']);
      });

      expect(result.current.batchSession?.currentIndex).toBe(0);

      act(() => {
        result.current.nextBatchGroup();
      });

      expect(result.current.batchSession?.currentIndex).toBe(1);
      expect(result.current.currentBatchGroup?.id).toBe('group-2');
    });

    it('should not advance past last group', async () => {
      const mockGroups = [createMockGroup('group-1')];
      mockDuplicateApi.createBatch.mockResolvedValue({
        success: true,
        data: { batch_id: 'batch-123', group_count: 1 },
      });
      mockDuplicateApi.getBatchQueue.mockResolvedValue({
        success: true,
        data: { groups: mockGroups, current_index: 0, total_count: 1 },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.createBatch(['group-1']);
      });

      act(() => {
        result.current.nextBatchGroup();
      });

      expect(result.current.batchSession?.currentIndex).toBe(0);
    });
  });

  describe('batch navigation - previousBatchGroup', () => {
    it('should go to previous group', async () => {
      const mockGroups = [
        createMockGroup('group-1'),
        createMockGroup('group-2'),
      ];
      mockDuplicateApi.createBatch.mockResolvedValue({
        success: true,
        data: { batch_id: 'batch-123', group_count: 2 },
      });
      mockDuplicateApi.getBatchQueue.mockResolvedValue({
        success: true,
        data: { groups: mockGroups, current_index: 0, total_count: 2 },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.createBatch(['group-1', 'group-2']);
      });

      // Navigate to second group first
      act(() => {
        result.current.nextBatchGroup();
      });

      expect(result.current.batchSession?.currentIndex).toBe(1);

      // Now go back
      act(() => {
        result.current.previousBatchGroup();
      });

      expect(result.current.batchSession?.currentIndex).toBe(0);
      expect(result.current.currentBatchGroup?.id).toBe('group-1');
    });

    it('should not go before first group', async () => {
      const mockGroups = [createMockGroup('group-1')];
      mockDuplicateApi.createBatch.mockResolvedValue({
        success: true,
        data: { batch_id: 'batch-123', group_count: 1 },
      });
      mockDuplicateApi.getBatchQueue.mockResolvedValue({
        success: true,
        data: { groups: mockGroups, current_index: 0, total_count: 1 },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.createBatch(['group-1']);
      });

      act(() => {
        result.current.previousBatchGroup();
      });

      expect(result.current.batchSession?.currentIndex).toBe(0);
    });
  });

  describe('batch navigation - recordBatchDecision', () => {
    const setupBatchSession = async (result: any) => {
      const mockGroups = [
        createMockGroup('group-1'),
        createMockGroup('group-2'),
        createMockGroup('group-3'),
      ];
      mockDuplicateApi.createBatch.mockResolvedValue({
        success: true,
        data: { batch_id: 'batch-123', group_count: 3 },
      });
      mockDuplicateApi.getBatchQueue.mockResolvedValue({
        success: true,
        data: { groups: mockGroups, current_index: 0, total_count: 3 },
      });

      await act(async () => {
        await result.current.createBatch(['group-1', 'group-2', 'group-3']);
      });
    };

    it('should record merge decision and advance', async () => {
      const { result } = renderHook(() => useDuplicateDetection());
      await setupBatchSession(result);

      act(() => {
        result.current.recordBatchDecision('merge');
      });

      expect(result.current.batchSession?.reviewedCount).toBe(1);
      expect(result.current.batchSession?.mergedCount).toBe(1);
      expect(result.current.batchSession?.skippedCount).toBe(0);
      expect(result.current.batchSession?.dismissedCount).toBe(0);
      expect(result.current.batchSession?.currentIndex).toBe(1);
    });

    it('should record skip decision and advance', async () => {
      const { result } = renderHook(() => useDuplicateDetection());
      await setupBatchSession(result);

      act(() => {
        result.current.recordBatchDecision('skip');
      });

      expect(result.current.batchSession?.reviewedCount).toBe(1);
      expect(result.current.batchSession?.mergedCount).toBe(0);
      expect(result.current.batchSession?.skippedCount).toBe(1);
      expect(result.current.batchSession?.dismissedCount).toBe(0);
      expect(result.current.batchSession?.currentIndex).toBe(1);
    });

    it('should record dismiss decision and advance', async () => {
      const { result } = renderHook(() => useDuplicateDetection());
      await setupBatchSession(result);

      act(() => {
        result.current.recordBatchDecision('dismiss');
      });

      expect(result.current.batchSession?.reviewedCount).toBe(1);
      expect(result.current.batchSession?.mergedCount).toBe(0);
      expect(result.current.batchSession?.skippedCount).toBe(0);
      expect(result.current.batchSession?.dismissedCount).toBe(1);
      expect(result.current.batchSession?.currentIndex).toBe(1);
    });

    it('should track multiple decisions correctly', async () => {
      const { result } = renderHook(() => useDuplicateDetection());
      await setupBatchSession(result);

      act(() => {
        result.current.recordBatchDecision('merge');
      });

      act(() => {
        result.current.recordBatchDecision('skip');
      });

      act(() => {
        result.current.recordBatchDecision('dismiss');
      });

      expect(result.current.batchSession?.reviewedCount).toBe(3);
      expect(result.current.batchSession?.mergedCount).toBe(1);
      expect(result.current.batchSession?.skippedCount).toBe(1);
      expect(result.current.batchSession?.dismissedCount).toBe(1);
    });

    it('should not advance past last group', async () => {
      const { result } = renderHook(() => useDuplicateDetection());
      await setupBatchSession(result);

      // Review all groups
      act(() => {
        result.current.recordBatchDecision('merge');
        result.current.recordBatchDecision('merge');
        result.current.recordBatchDecision('merge');
      });

      // Should stay at last index (2)
      expect(result.current.batchSession?.currentIndex).toBe(2);
      expect(result.current.batchSession?.reviewedCount).toBe(3);
    });
  });

  describe('batch navigation - endBatchSession', () => {
    it('should clear batch session', async () => {
      const mockGroups = [createMockGroup('group-1')];
      mockDuplicateApi.createBatch.mockResolvedValue({
        success: true,
        data: { batch_id: 'batch-123', group_count: 1 },
      });
      mockDuplicateApi.getBatchQueue.mockResolvedValue({
        success: true,
        data: { groups: mockGroups, current_index: 0, total_count: 1 },
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.createBatch(['group-1']);
      });

      expect(result.current.batchSession).not.toBeNull();

      act(() => {
        result.current.endBatchSession();
      });

      expect(result.current.batchSession).toBeNull();
      expect(result.current.currentBatchGroup).toBeNull();
    });
  });

  describe('error handling', () => {
    it('should handle network errors in findAllDuplicates', async () => {
      mockDuplicateApi.findAll.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.findAllDuplicates();
      });

      expect(result.current.error).toBe('Network error');
      expect(result.current.isLoading).toBe(false);
    });

    it('should handle unknown error types', async () => {
      mockDuplicateApi.findAll.mockRejectedValue('String error');

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.findAllDuplicates();
      });

      expect(result.current.error).toBe('Unknown error occurred');
    });
  });
});
