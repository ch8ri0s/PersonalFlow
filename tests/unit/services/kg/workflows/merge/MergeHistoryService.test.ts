/**
 * MergeHistoryService Unit Tests
 *
 * Tests for Story 4.4: canUndoMerge, getMergeHistory, getRecentMerges
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MergeHistoryService } from '../../../../../../src/services/kg/workflows/merge/MergeHistoryService';

describe('MergeHistoryService', () => {
  let historyService: MergeHistoryService;
  let mockHistoryRepo: any;
  let mockSnapshotRepo: any;
  let mockEntityService: any;

  const baseMergeHistory = {
    id: 'merge-1',
    source_entity_ids: ['contact-a', 'contact-b'],
    source_entity_type: 'Contact' as const,
    target_entity_id: 'contact-merged',
    field_selections: {},
    relationship_handling: null,
    merged_by: 'user-1',
    merged_at: '2026-02-10T10:00:00Z',
    merge_strategy: 'manual' as const,
    is_undone: false,
    undone_at: null,
    undone_by: null,
    undo_reason: null,
    duplicate_group_id: null,
  };

  beforeEach(() => {
    mockHistoryRepo = {
      create: vi.fn(),
      findById: vi.fn(),
      find: vi.fn().mockResolvedValue([]),
      findByTargetEntity: vi.fn().mockResolvedValue([]),
      findBySourceEntity: vi.fn().mockResolvedValue([]),
      findRecent: vi.fn().mockResolvedValue([]),
      findUndoable: vi.fn().mockResolvedValue([]),
      findLaterActiveMergesInvolving: vi.fn().mockResolvedValue([]),
      update: vi.fn(),
      markAsUndone: vi.fn(),
      enrichWithEntityNames: vi
        .fn()
        .mockImplementation((records: any[]) => records),
    };

    mockSnapshotRepo = {
      findByMergeHistory: vi.fn().mockResolvedValue([]),
    };

    mockEntityService = {
      getEntity: vi.fn().mockResolvedValue({ success: true, data: null }),
    };

    historyService = new MergeHistoryService(
      mockHistoryRepo,
      mockSnapshotRepo,
      mockEntityService
    );
  });

  describe('canUndoMerge', () => {
    it('should return can_undo: false when merge history not found', async () => {
      mockHistoryRepo.findById.mockResolvedValue(null);

      const result = await historyService.canUndoMerge('nonexistent');

      expect(result.can_undo).toBe(false);
      expect(result.reason).toBe('Merge history not found');
    });

    it('should return can_undo: false when merge is already undone', async () => {
      mockHistoryRepo.findById.mockResolvedValue({
        ...baseMergeHistory,
        is_undone: true,
        undone_at: '2026-02-10T11:00:00Z',
      });

      const result = await historyService.canUndoMerge('merge-1');

      expect(result.can_undo).toBe(false);
      expect(result.reason).toBe('Merge has already been undone');
    });

    it('should return can_undo: false when snapshots have expired', async () => {
      mockHistoryRepo.findById.mockResolvedValue(baseMergeHistory);
      mockSnapshotRepo.findByMergeHistory.mockResolvedValue([]);

      const result = await historyService.canUndoMerge('merge-1');

      expect(result.can_undo).toBe(false);
      expect(result.reason).toBe('Snapshots have expired or are unavailable');
    });

    it('should return can_undo: true when snapshots exist', async () => {
      mockHistoryRepo.findById.mockResolvedValue(baseMergeHistory);
      mockSnapshotRepo.findByMergeHistory.mockResolvedValue([
        {
          id: 'snap-1',
          entity_id: 'contact-a',
          expires_at: '2026-05-10T10:00:00Z',
        },
        {
          id: 'snap-2',
          entity_id: 'contact-b',
          expires_at: '2026-05-10T10:00:00Z',
        },
      ]);

      const result = await historyService.canUndoMerge('merge-1');

      expect(result.can_undo).toBe(true);
      expect(result.expires_at).toBe('2026-05-10T10:00:00Z');
    });

    it('should return earliest expiration date', async () => {
      mockHistoryRepo.findById.mockResolvedValue(baseMergeHistory);
      mockSnapshotRepo.findByMergeHistory.mockResolvedValue([
        {
          id: 'snap-1',
          entity_id: 'contact-a',
          expires_at: '2026-06-01T10:00:00Z',
        },
        {
          id: 'snap-2',
          entity_id: 'contact-b',
          expires_at: '2026-04-01T10:00:00Z',
        },
      ]);

      const result = await historyService.canUndoMerge('merge-1');

      expect(result.can_undo).toBe(true);
      expect(result.expires_at).toBe('2026-04-01T10:00:00Z');
    });

    it('should handle snapshots with no expiration', async () => {
      mockHistoryRepo.findById.mockResolvedValue(baseMergeHistory);
      mockSnapshotRepo.findByMergeHistory.mockResolvedValue([
        { id: 'snap-1', entity_id: 'contact-a', expires_at: null },
      ]);

      const result = await historyService.canUndoMerge('merge-1');

      expect(result.can_undo).toBe(true);
      expect(result.expires_at).toBeUndefined();
    });

    it('DW-1315: refuses while a later merge involves these contacts, and asks about every one of them', async () => {
      mockHistoryRepo.findById.mockResolvedValue(baseMergeHistory);
      mockHistoryRepo.findLaterActiveMergesInvolving.mockResolvedValue([
        { ...baseMergeHistory, id: 'merge-2' },
      ]);
      mockSnapshotRepo.findByMergeHistory.mockResolvedValue([
        { id: 'snap-1', entity_id: 'contact-a', expires_at: null },
      ]);

      const result = await historyService.canUndoMerge('merge-1');

      expect(result).toEqual({
        can_undo: false,
        reason: 'A later merge involves these contacts; undo that merge first',
      });
      expect(
        mockHistoryRepo.findLaterActiveMergesInvolving
      ).toHaveBeenCalledWith('merge-1', [
        'contact-merged',
        'contact-a',
        'contact-b',
      ]);
    });

    describe('DW-1314: a zone-less SQLite merged_at is UTC in every timezone', () => {
      const sqliteHistory = {
        ...baseMergeHistory,
        merged_at: '2026-02-10 10:00:00',
      };
      const snapshot = {
        id: 'snap-1',
        entity_id: 'contact-merged',
        expires_at: null,
        snapshot_data: { job_title: 'Engineer' },
      };
      let savedTz: string | undefined;
      beforeEach(() => {
        savedTz = process.env.TZ;
      });
      afterEach(() => {
        if (savedTz === undefined) delete process.env.TZ;
        else process.env.TZ = savedTz;
      });

      it.each(['America/Los_Angeles', 'UTC', 'Asia/Tokyo'])(
        'in %s an edit one minute after the merge is reported, and the merge itself is not',
        async (tz) => {
          process.env.TZ = tz;
          mockHistoryRepo.findById.mockResolvedValue(sqliteHistory);
          mockSnapshotRepo.findByMergeHistory.mockResolvedValue([snapshot]);
          mockEntityService.getEntity.mockResolvedValue({
            success: true,
            data: {
              id: 'contact-merged',
              updated_at: '2026-02-10T10:01:00.000Z',
              properties: { job_title: 'CTO' },
            },
          });
          const edited = await historyService.canUndoMerge('merge-1');
          expect(edited.has_modifications).toBe(true);
          expect(edited.modified_fields).toEqual(['job_title']);

          mockEntityService.getEntity.mockResolvedValue({
            success: true,
            data: {
              id: 'contact-merged',
              updated_at: '2026-02-10T10:00:00.000Z',
              properties: { job_title: 'CTO' },
            },
          });
          const untouched = await historyService.canUndoMerge('merge-1');
          expect(untouched.has_modifications).toBe(false);
        }
      );

      it('an unreadable merged_at reports no modification instead of guessing', async () => {
        mockHistoryRepo.findById.mockResolvedValue({
          ...baseMergeHistory,
          merged_at: 'not a date',
        });
        mockSnapshotRepo.findByMergeHistory.mockResolvedValue([snapshot]);
        mockEntityService.getEntity.mockResolvedValue({
          success: true,
          data: {
            id: 'contact-merged',
            updated_at: '2026-02-10T10:01:00.000Z',
            properties: { job_title: 'CTO' },
          },
        });
        const result = await historyService.canUndoMerge('merge-1');
        expect(result.can_undo).toBe(true);
        expect(result.has_modifications).toBe(false);
      });

      it('a contact with no updated_at counts as not modified', async () => {
        mockHistoryRepo.findById.mockResolvedValue(sqliteHistory);
        mockSnapshotRepo.findByMergeHistory.mockResolvedValue([snapshot]);
        mockEntityService.getEntity.mockResolvedValue({
          success: true,
          data: { id: 'contact-merged', properties: { job_title: 'CTO' } },
        });
        const result = await historyService.canUndoMerge('merge-1');
        expect(result.has_modifications).toBe(false);
      });
    });

    it('should detect post-merge modifications (AC #4)', async () => {
      mockHistoryRepo.findById.mockResolvedValue(baseMergeHistory);
      mockSnapshotRepo.findByMergeHistory.mockResolvedValue([
        {
          id: 'snap-1',
          entity_id: 'contact-a',
          expires_at: '2026-05-10T10:00:00Z',
        },
      ]);
      // Entity was updated AFTER the merge
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'contact-merged',
          updated_at: '2026-02-10T12:00:00Z', // 2 hours after merge
        },
      });

      const result = await historyService.canUndoMerge('merge-1');

      expect(result.can_undo).toBe(true);
      expect(result.has_modifications).toBe(true);
    });

    it('should return has_modifications: false when entity not modified after merge', async () => {
      mockHistoryRepo.findById.mockResolvedValue(baseMergeHistory);
      mockSnapshotRepo.findByMergeHistory.mockResolvedValue([
        {
          id: 'snap-1',
          entity_id: 'contact-a',
          expires_at: '2026-05-10T10:00:00Z',
        },
      ]);
      // Entity updated_at matches merge time (no post-merge edits)
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'contact-merged',
          updated_at: '2026-02-10T10:00:00Z',
        },
      });

      const result = await historyService.canUndoMerge('merge-1');

      expect(result.can_undo).toBe(true);
      expect(result.has_modifications).toBe(false);
    });

    it('should handle entity service failure gracefully for modification check', async () => {
      mockHistoryRepo.findById.mockResolvedValue(baseMergeHistory);
      mockSnapshotRepo.findByMergeHistory.mockResolvedValue([
        {
          id: 'snap-1',
          entity_id: 'contact-a',
          expires_at: '2026-05-10T10:00:00Z',
        },
      ]);
      mockEntityService.getEntity.mockRejectedValue(new Error('DB error'));

      const result = await historyService.canUndoMerge('merge-1');

      // Should still allow undo even if modification check fails
      expect(result.can_undo).toBe(true);
      expect(result.has_modifications).toBe(false);
    });
  });

  describe('getMergeHistory', () => {
    it('should return all history when no entityId is provided', async () => {
      const allHistory = [
        baseMergeHistory,
        { ...baseMergeHistory, id: 'merge-2' },
      ];
      mockHistoryRepo.find.mockResolvedValue(allHistory);

      const result = await historyService.getMergeHistory();

      expect(result.history).toHaveLength(2);
      expect(result.total_count).toBe(2);
      expect(result.has_more).toBe(false);
    });

    it('should filter by entityId (target entity)', async () => {
      mockHistoryRepo.findByTargetEntity.mockResolvedValue([baseMergeHistory]);
      mockHistoryRepo.findBySourceEntity.mockResolvedValue([]);

      const result = await historyService.getMergeHistory({
        entityId: 'contact-merged',
      });

      expect(result.history).toHaveLength(1);
      expect(mockHistoryRepo.findByTargetEntity).toHaveBeenCalledWith(
        'contact-merged'
      );
    });

    it('should find merges where entity was a source', async () => {
      mockHistoryRepo.findByTargetEntity.mockResolvedValue([]);
      mockHistoryRepo.findBySourceEntity.mockResolvedValue([baseMergeHistory]);

      const result = await historyService.getMergeHistory({
        entityId: 'contact-a',
      });

      // contact-a is in source_entity_ids, should be found via findBySourceEntity
      expect(result.history).toHaveLength(1);
      expect(result.history[0].id).toBe('merge-1');
      expect(mockHistoryRepo.findBySourceEntity).toHaveBeenCalledWith(
        'contact-a'
      );
    });

    it('should deduplicate results', async () => {
      // If same merge appears in both target and source search
      mockHistoryRepo.findByTargetEntity.mockResolvedValue([baseMergeHistory]);
      mockHistoryRepo.findBySourceEntity.mockResolvedValue([baseMergeHistory]);

      const result = await historyService.getMergeHistory({
        entityId: 'contact-merged',
      });

      expect(result.history).toHaveLength(1);
    });

    it('should paginate results', async () => {
      const manyHistory = Array.from({ length: 10 }, (_, i) => ({
        ...baseMergeHistory,
        id: `merge-${i}`,
        merged_at: `2026-02-${String(10 + i).padStart(2, '0')}T10:00:00Z`,
      }));
      mockHistoryRepo.find.mockResolvedValue(manyHistory);

      const result = await historyService.getMergeHistory({
        limit: 3,
        offset: 0,
      });

      expect(result.history).toHaveLength(3);
      expect(result.total_count).toBe(10);
      expect(result.has_more).toBe(true);
    });

    it('should handle offset near end of results', async () => {
      const manyHistory = Array.from({ length: 5 }, (_, i) => ({
        ...baseMergeHistory,
        id: `merge-${i}`,
      }));
      mockHistoryRepo.find.mockResolvedValue(manyHistory);

      const result = await historyService.getMergeHistory({
        limit: 3,
        offset: 4,
      });

      expect(result.history).toHaveLength(1);
      expect(result.has_more).toBe(false);
    });
  });

  describe('getRecentMerges', () => {
    it('should return recent merges with default limit', async () => {
      const recentMerges = [baseMergeHistory];
      mockHistoryRepo.findRecent.mockResolvedValue(recentMerges);

      const result = await historyService.getRecentMerges();

      expect(result).toHaveLength(1);
      expect(mockHistoryRepo.findRecent).toHaveBeenCalledWith(10);
    });

    it('should pass custom limit to repository', async () => {
      mockHistoryRepo.findRecent.mockResolvedValue([]);

      await historyService.getRecentMerges(25);

      expect(mockHistoryRepo.findRecent).toHaveBeenCalledWith(25);
    });

    it('should return empty array when no merges exist', async () => {
      mockHistoryRepo.findRecent.mockResolvedValue([]);

      const result = await historyService.getRecentMerges();

      expect(result).toHaveLength(0);
    });
  });
});
