/**
 * Unit Tests: MergeHistoryRepository
 *
 * Tests merge history CRUD operations, undo support, filtering, and audit trail.
 *
 * @group unit
 * @group repositories
 * @group merge
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 for repository tests - we need the real implementation
vi.unmock('better-sqlite3');

import { MergeHistoryRepository } from '../../../src/repositories/MergeHistoryRepository';
import type {
  CreateMergeHistoryData,
  UpdateMergeHistoryData,
  MergeHistoryFilter,
  MergeHistory,
} from '../../../src/repositories/MergeHistoryRepository';
import type { DatabaseService } from '../../../src/types/services';
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

describe('MergeHistoryRepository', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: MergeHistoryRepository;
  let testDbPath: string;

  beforeEach(() => {
    // Create in-memory database for testing
    testDbPath = path.join(
      __dirname,
      '../../test-data',
      `test-merge-history-${Date.now()}.db`
    );
    db = new Database(':memory:');

    // Create schema
    db.exec(`
      CREATE TABLE IF NOT EXISTS merge_history (
        id TEXT PRIMARY KEY,
        source_entity_ids TEXT NOT NULL,
        source_entity_type TEXT NOT NULL,
        target_entity_id TEXT NOT NULL,
        field_selections TEXT NOT NULL,
        relationship_handling TEXT,
        merged_by TEXT NOT NULL,
        merged_at TEXT NOT NULL DEFAULT (datetime('now')),
        merge_strategy TEXT NOT NULL DEFAULT 'manual',
        is_undone INTEGER NOT NULL DEFAULT 0,
        undone_at TEXT,
        undone_by TEXT,
        undo_reason TEXT,
        duplicate_group_id TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_merge_history_target ON merge_history(target_entity_id);
      CREATE INDEX IF NOT EXISTS idx_merge_history_merged_by ON merge_history(merged_by);
      CREATE INDEX IF NOT EXISTS idx_merge_history_merged_at ON merge_history(merged_at);
      CREATE INDEX IF NOT EXISTS idx_merge_history_is_undone ON merge_history(is_undone);
    `);

    // Create DatabaseService mock
    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      executeQuery: <T>(sql: string, params: any[] = []): T[] => {
        const stmt = db.prepare(sql);
        return stmt.all(...params) as T[];
      },
      executeQueryOne: <T>(sql: string, params: any[] = []): T | null => {
        const stmt = db.prepare(sql);
        return (stmt.get(...params) as T) || null;
      },
      executeStatement: (
        sql: string,
        params: any[] = []
      ): Database.RunResult => {
        const stmt = db.prepare(sql);
        return stmt.run(...params);
      },
      // Transaction method required by BaseRepository
      withTransaction: <T>(callback: () => T): T => {
        // Execute synchronous callback within better-sqlite3 transaction
        const transaction = db.transaction(() => {
          return callback();
        });
        return transaction();
      },
    } as DatabaseService;

    repository = new MergeHistoryRepository(dbService);
  });

  afterEach(() => {
    db.close();
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
  });

  // ============================================================================
  // CREATE Operations
  // ============================================================================

  describe('create', () => {
    it('should create merge history record with required fields', async () => {
      const data: CreateMergeHistoryData = {
        id: 'merge_001',
        source_entity_ids: ['contact_001', 'contact_002'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact_merged_001',
        field_selections: {
          first_name: 'contact_001',
          last_name: 'contact_002',
          email: 'contact_001',
        },
        merged_by: 'user_001',
      };

      const history = await repository.create(data);

      expect(history).toBeDefined();
      expect(history.id).toBe('merge_001');
      expect(history.source_entity_ids).toEqual(['contact_001', 'contact_002']);
      expect(history.source_entity_type).toBe('Contact');
      expect(history.target_entity_id).toBe('contact_merged_001');
      expect(history.field_selections).toEqual(data.field_selections);
      expect(history.merged_by).toBe('user_001');
      expect(history.merge_strategy).toBe('manual');
      expect(history.is_undone).toBe(false);
      expect(history.merged_at).toBeDefined();
    });

    it('should create merge history with relationship handling', async () => {
      const data: CreateMergeHistoryData = {
        id: 'merge_002',
        source_entity_ids: ['contact_003', 'contact_004'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact_merged_002',
        field_selections: { first_name: 'contact_003' },
        relationship_handling: {
          emails: 'merge_all',
          phones: 'keep_primary',
        },
        merged_by: 'user_001',
      };

      const history = await repository.create(data);

      expect(history.relationship_handling).toEqual({
        emails: 'merge_all',
        phones: 'keep_primary',
      });
    });

    it('should create merge history with custom merge_strategy', async () => {
      const data: CreateMergeHistoryData = {
        id: 'merge_003',
        source_entity_ids: ['contact_005', 'contact_006'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact_merged_003',
        field_selections: {},
        merged_by: 'system',
        merge_strategy: 'ai_assisted',
      };

      const history = await repository.create(data);

      expect(history.merge_strategy).toBe('ai_assisted');
    });

    it('should create merge history with duplicate_group_id', async () => {
      const data: CreateMergeHistoryData = {
        id: 'merge_004',
        source_entity_ids: ['contact_007', 'contact_008'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact_merged_004',
        field_selections: {},
        merged_by: 'user_001',
        duplicate_group_id: 'dup_group_001',
      };

      const history = await repository.create(data);

      expect(history.duplicate_group_id).toBe('dup_group_001');
    });

    it('should create multiple merge history records in transaction', async () => {
      const data: CreateMergeHistoryData[] = [
        {
          id: 'merge_005',
          source_entity_ids: ['contact_009', 'contact_010'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_005',
          field_selections: {},
          merged_by: 'user_001',
        },
        {
          id: 'merge_006',
          source_entity_ids: ['company_001', 'company_002'],
          source_entity_type: 'Company',
          target_entity_id: 'company_merged_001',
          field_selections: {},
          merged_by: 'user_002',
        },
      ];

      const histories = await repository.createMany(data);

      expect(histories).toHaveLength(2);
      expect(histories[0].source_entity_type).toBe('Contact');
      expect(histories[1].source_entity_type).toBe('Company');
    });
  });

  // ============================================================================
  // READ Operations
  // ============================================================================

  describe('findById', () => {
    it('should find merge history by ID', async () => {
      const data: CreateMergeHistoryData = {
        id: 'merge_find_001',
        source_entity_ids: ['contact_011', 'contact_012'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact_merged_006',
        field_selections: {},
        merged_by: 'user_001',
      };

      await repository.create(data);
      const found = await repository.findById('merge_find_001');

      expect(found).toBeDefined();
      expect(found?.id).toBe('merge_find_001');
    });

    it('should return null for non-existent ID', async () => {
      const found = await repository.findById('non_existent');
      expect(found).toBeNull();
    });
  });

  describe('find (filtering)', () => {
    beforeEach(async () => {
      // Create test data
      const now = new Date();
      const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const lastWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

      await repository.createMany([
        {
          id: 'merge_filter_001',
          source_entity_ids: ['contact_013', 'contact_014'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_007',
          field_selections: {},
          merged_by: 'user_001',
          merge_strategy: 'manual',
        },
        {
          id: 'merge_filter_002',
          source_entity_ids: ['contact_015', 'contact_016'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_008',
          field_selections: {},
          merged_by: 'user_002',
          merge_strategy: 'auto',
        },
        {
          id: 'merge_filter_003',
          source_entity_ids: ['company_003', 'company_004'],
          source_entity_type: 'Company',
          target_entity_id: 'company_merged_002',
          field_selections: {},
          merged_by: 'user_001',
          merge_strategy: 'ai_assisted',
        },
      ]);

      // Mark one as undone
      await repository.markAsUndone('merge_filter_002', 'user_002', 'Mistake');
    });

    it('should find all merge history without filters', async () => {
      const histories = await repository.find();
      expect(histories).toHaveLength(3);
    });

    it('should filter by target_entity_id', async () => {
      const histories = await repository.find({
        target_entity_id: 'contact_merged_007',
      });

      expect(histories).toHaveLength(1);
      expect(histories[0].target_entity_id).toBe('contact_merged_007');
    });

    it('should filter by merged_by', async () => {
      const histories = await repository.find({
        merged_by: 'user_001',
      });

      expect(histories).toHaveLength(2);
      expect(histories.every((h) => h.merged_by === 'user_001')).toBe(true);
    });

    it('should filter by merge_strategy', async () => {
      const histories = await repository.find({
        merge_strategy: 'auto',
      });

      expect(histories).toHaveLength(1);
      expect(histories[0].merge_strategy).toBe('auto');
    });

    it('should filter by is_undone', async () => {
      const undone = await repository.find({ is_undone: true });
      expect(undone).toHaveLength(1);
      expect(undone[0].is_undone).toBe(true);

      const notUndone = await repository.find({ is_undone: false });
      expect(notUndone).toHaveLength(2);
      expect(notUndone.every((h) => h.is_undone === false)).toBe(true);
    });

    it('should order by merged_at DESC', async () => {
      const histories = await repository.find();

      // Ensure they're ordered by merged_at descending
      for (let i = 0; i < histories.length - 1; i++) {
        const current = new Date(histories[i].merged_at).getTime();
        const next = new Date(histories[i + 1].merged_at).getTime();
        expect(current).toBeGreaterThanOrEqual(next);
      }
    });
  });

  describe('findByTargetEntity', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'merge_target_001',
          source_entity_ids: ['contact_017', 'contact_018'],
          source_entity_type: 'Contact',
          target_entity_id: 'target_contact_001',
          field_selections: {},
          merged_by: 'user_001',
        },
        {
          id: 'merge_target_002',
          source_entity_ids: ['contact_019', 'contact_020'],
          source_entity_type: 'Contact',
          target_entity_id: 'target_contact_002',
          field_selections: {},
          merged_by: 'user_001',
        },
      ]);
    });

    it('should find merge history by target entity', async () => {
      const histories =
        await repository.findByTargetEntity('target_contact_001');

      expect(histories).toHaveLength(1);
      expect(histories[0].target_entity_id).toBe('target_contact_001');
    });
  });

  describe('findByMergedBy', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'merge_user_001',
          source_entity_ids: ['contact_021', 'contact_022'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_009',
          field_selections: {},
          merged_by: 'user_alpha',
        },
        {
          id: 'merge_user_002',
          source_entity_ids: ['contact_023', 'contact_024'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_010',
          field_selections: {},
          merged_by: 'user_beta',
        },
      ]);
    });

    it('should find merge history by merged_by user', async () => {
      const histories = await repository.findByMergedBy('user_alpha');

      expect(histories).toHaveLength(1);
      expect(histories[0].merged_by).toBe('user_alpha');
    });
  });

  describe('findLaterActiveMergesInvolving (DW-1315)', () => {
    const merge = (id: string, target: string, sources: string[]) =>
      repository.create({
        id,
        source_entity_ids: sources,
        source_entity_type: 'Contact',
        target_entity_id: target,
        field_selections: {},
        merged_by: 'user_001',
      });

    it('finds later, not-undone merges naming any of the ids as survivor or loser, in order', async () => {
      await merge('m1', 'a', ['b']);
      await merge('m2', 'a', ['c']); // same survivor
      await merge('m3', 'x', ['b']); // the first loser merged elsewhere
      await merge('m4', 'y', ['z']); // unrelated
      await merge('m5', 'a', ['d']);
      await repository.markAsUndone('m5', 'user_001');

      const later = await repository.findLaterActiveMergesInvolving('m1', [
        'a',
        'b',
      ]);

      expect(later.map((m) => m.id)).toEqual(['m2', 'm3']);
    });

    it('ignores merges recorded before it, even within the same second', async () => {
      await merge('m1', 'a', ['b']);
      await merge('m2', 'a', ['c']);

      expect(
        await repository.findLaterActiveMergesInvolving('m2', ['a', 'c'])
      ).toEqual([]);
    });

    it('returns nothing for no ids', async () => {
      await merge('m1', 'a', ['b']);
      await merge('m2', 'a', ['c']);
      expect(await repository.findLaterActiveMergesInvolving('m1', [])).toEqual(
        []
      );
    });
  });

  describe('findRecent', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'merge_recent_001',
          source_entity_ids: ['contact_025', 'contact_026'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_011',
          field_selections: {},
          merged_by: 'user_001',
        },
        {
          id: 'merge_recent_002',
          source_entity_ids: ['contact_027', 'contact_028'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_012',
          field_selections: {},
          merged_by: 'user_001',
        },
        {
          id: 'merge_recent_003',
          source_entity_ids: ['contact_029', 'contact_030'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_013',
          field_selections: {},
          merged_by: 'user_001',
        },
      ]);

      // Mark one as undone
      await repository.markAsUndone('merge_recent_002', 'user_001');
    });

    it('should find recent merges excluding undone', async () => {
      const histories = await repository.findRecent(10);

      expect(histories).toHaveLength(2);
      expect(histories.every((h) => h.is_undone === false)).toBe(true);
    });

    it('should limit results', async () => {
      const histories = await repository.findRecent(1);

      expect(histories).toHaveLength(1);
    });
  });

  describe('findUndoable', () => {
    it('should find merge operations that can be undone within time window', async () => {
      await repository.createMany([
        {
          id: 'merge_undoable_001',
          source_entity_ids: ['contact_031', 'contact_032'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_014',
          field_selections: {},
          merged_by: 'user_001',
        },
      ]);

      const undoable = await repository.findUndoable(90);

      expect(undoable).toHaveLength(1);
      expect(undoable[0].is_undone).toBe(false);
    });
  });

  describe('findByIds', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'merge_ids_001',
          source_entity_ids: ['contact_033', 'contact_034'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_015',
          field_selections: {},
          merged_by: 'user_001',
        },
        {
          id: 'merge_ids_002',
          source_entity_ids: ['contact_035', 'contact_036'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_016',
          field_selections: {},
          merged_by: 'user_001',
        },
        {
          id: 'merge_ids_003',
          source_entity_ids: ['contact_037', 'contact_038'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_017',
          field_selections: {},
          merged_by: 'user_001',
        },
      ]);
    });

    it('should find multiple merge histories by IDs', async () => {
      const histories = await repository.findByIds([
        'merge_ids_001',
        'merge_ids_003',
      ]);

      expect(histories).toHaveLength(2);
      expect(histories.map((h) => h.id)).toContain('merge_ids_001');
      expect(histories.map((h) => h.id)).toContain('merge_ids_003');
    });

    it('should return empty array for empty IDs', async () => {
      const histories = await repository.findByIds([]);
      expect(histories).toHaveLength(0);
    });
  });

  // ============================================================================
  // UPDATE Operations (Undo Support)
  // ============================================================================

  describe('update', () => {
    beforeEach(async () => {
      await repository.create({
        id: 'merge_update_001',
        source_entity_ids: ['contact_039', 'contact_040'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact_merged_018',
        field_selections: {},
        merged_by: 'user_001',
      });
    });

    it('should update undo fields', async () => {
      const undoneAt = new Date().toISOString();
      const updated = await repository.update('merge_update_001', {
        is_undone: true,
        undone_at: undoneAt,
        undone_by: 'user_001',
        undo_reason: 'Accidental merge',
      });

      expect(updated.is_undone).toBe(true);
      expect(updated.undone_at).toBe(undoneAt);
      expect(updated.undone_by).toBe('user_001');
      expect(updated.undo_reason).toBe('Accidental merge');
    });

    it('should throw error when updating non-existent record', async () => {
      await expect(
        repository.update('non_existent', { is_undone: true })
      ).rejects.toThrow();
    });

    it('should throw error when no fields to update', async () => {
      await expect(repository.update('merge_update_001', {})).rejects.toThrow(
        'No fields to update'
      );
    });
  });

  describe('markAsUndone', () => {
    beforeEach(async () => {
      await repository.create({
        id: 'merge_mark_undone_001',
        source_entity_ids: ['contact_041', 'contact_042'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact_merged_019',
        field_selections: {},
        merged_by: 'user_001',
      });
    });

    it('should mark merge as undone', async () => {
      const updated = await repository.markAsUndone(
        'merge_mark_undone_001',
        'user_001',
        'Wrong entities merged'
      );

      expect(updated.is_undone).toBe(true);
      expect(updated.undone_by).toBe('user_001');
      expect(updated.undo_reason).toBe('Wrong entities merged');
      expect(updated.undone_at).toBeDefined();
    });

    it('should mark as undone without reason', async () => {
      const updated = await repository.markAsUndone(
        'merge_mark_undone_001',
        'user_001'
      );

      expect(updated.is_undone).toBe(true);
      expect(updated.undo_reason).toBeNull();
    });
  });

  // ============================================================================
  // DELETE Operations
  // ============================================================================

  describe('delete', () => {
    beforeEach(async () => {
      await repository.create({
        id: 'merge_delete_001',
        source_entity_ids: ['contact_043', 'contact_044'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact_merged_020',
        field_selections: {},
        merged_by: 'user_001',
      });
    });

    it('should delete merge history', async () => {
      const result = await repository.delete('merge_delete_001');
      expect(result).toBe(true);

      const found = await repository.findById('merge_delete_001');
      expect(found).toBeNull();
    });

    it('should return false when deleting non-existent record', async () => {
      const result = await repository.delete('non_existent');
      expect(result).toBe(false);
    });
  });

  // ============================================================================
  // STATISTICS Operations
  // ============================================================================

  describe('countByStrategy', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'merge_count_strategy_001',
          source_entity_ids: ['contact_045', 'contact_046'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_021',
          field_selections: {},
          merged_by: 'user_001',
          merge_strategy: 'manual',
        },
        {
          id: 'merge_count_strategy_002',
          source_entity_ids: ['contact_047', 'contact_048'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_022',
          field_selections: {},
          merged_by: 'user_001',
          merge_strategy: 'manual',
        },
        {
          id: 'merge_count_strategy_003',
          source_entity_ids: ['contact_049', 'contact_050'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_023',
          field_selections: {},
          merged_by: 'system',
          merge_strategy: 'auto',
        },
      ]);
    });

    it('should count merges by strategy excluding undone', async () => {
      const manualCount = await repository.countByStrategy('manual');
      expect(manualCount).toBe(2);

      const autoCount = await repository.countByStrategy('auto');
      expect(autoCount).toBe(1);

      const aiCount = await repository.countByStrategy('ai_assisted');
      expect(aiCount).toBe(0);
    });
  });

  describe('countByUser', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'merge_count_user_001',
          source_entity_ids: ['contact_051', 'contact_052'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_024',
          field_selections: {},
          merged_by: 'user_alpha',
        },
        {
          id: 'merge_count_user_002',
          source_entity_ids: ['contact_053', 'contact_054'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_025',
          field_selections: {},
          merged_by: 'user_alpha',
        },
        {
          id: 'merge_count_user_003',
          source_entity_ids: ['contact_055', 'contact_056'],
          source_entity_type: 'Contact',
          target_entity_id: 'contact_merged_026',
          field_selections: {},
          merged_by: 'user_beta',
        },
      ]);
    });

    it('should count merges by user excluding undone', async () => {
      const alphaCount = await repository.countByUser('user_alpha');
      expect(alphaCount).toBe(2);

      const betaCount = await repository.countByUser('user_beta');
      expect(betaCount).toBe(1);

      const nonExistentCount = await repository.countByUser('user_gamma');
      expect(nonExistentCount).toBe(0);
    });
  });

  // ============================================================================
  // EDGE CASES
  // ============================================================================

  describe('edge cases', () => {
    it('should handle multiple source entities', async () => {
      const data: CreateMergeHistoryData = {
        id: 'merge_multi_source',
        source_entity_ids: [
          'contact_057',
          'contact_058',
          'contact_059',
          'contact_060',
          'contact_061',
        ],
        source_entity_type: 'Contact',
        target_entity_id: 'contact_merged_027',
        field_selections: {},
        merged_by: 'user_001',
      };

      const history = await repository.create(data);

      expect(history.source_entity_ids).toHaveLength(5);
      expect(history.source_entity_ids).toEqual(data.source_entity_ids);
    });

    it('should handle complex field_selections JSON', async () => {
      const complexSelections = {
        first_name: 'contact_062',
        last_name: 'contact_063',
        email: 'contact_062',
        phone: 'contact_063',
        company: 'contact_062',
        title: 'contact_063',
        bio: 'contact_062',
      };

      const data: CreateMergeHistoryData = {
        id: 'merge_complex_selections',
        source_entity_ids: ['contact_062', 'contact_063'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact_merged_028',
        field_selections: complexSelections,
        merged_by: 'user_001',
      };

      const history = await repository.create(data);

      expect(history.field_selections).toEqual(complexSelections);
    });

    it('should handle null relationship_handling', async () => {
      const data: CreateMergeHistoryData = {
        id: 'merge_null_relationships',
        source_entity_ids: ['contact_064', 'contact_065'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact_merged_029',
        field_selections: {},
        merged_by: 'user_001',
        relationship_handling: null,
      };

      const history = await repository.create(data);

      expect(history.relationship_handling).toBeNull();
    });

    it('should preserve data integrity after undo then create new merge', async () => {
      // Create initial merge
      await repository.create({
        id: 'merge_integrity_001',
        source_entity_ids: ['contact_066', 'contact_067'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact_merged_030',
        field_selections: {},
        merged_by: 'user_001',
      });

      // Mark as undone
      await repository.markAsUndone('merge_integrity_001', 'user_001');

      // Create new merge with same source entities (should be allowed)
      const newMerge = await repository.create({
        id: 'merge_integrity_002',
        source_entity_ids: ['contact_066', 'contact_067'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact_merged_031',
        field_selections: {},
        merged_by: 'user_001',
      });

      expect(newMerge).toBeDefined();

      // Verify both records exist
      const first = await repository.findById('merge_integrity_001');
      const second = await repository.findById('merge_integrity_002');

      expect(first?.is_undone).toBe(true);
      expect(second?.is_undone).toBe(false);
    });
  });
});
