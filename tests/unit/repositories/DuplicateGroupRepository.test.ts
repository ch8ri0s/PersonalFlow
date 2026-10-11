/**
 * Unit Tests: DuplicateGroupRepository
 *
 * Tests repository CRUD operations, filtering, member management, and edge cases.
 *
 * @group unit
 * @group repositories
 * @group deduplication
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 for repository tests - we need the real implementation
vi.unmock('better-sqlite3');

import { DuplicateGroupRepository } from '../../../src/repositories/DuplicateGroupRepository';
import type {
  CreateDuplicateGroupData,
  UpdateDuplicateGroupData,
  DuplicateGroupFilter,
  DuplicateGroup,
  DuplicateGroupMember,
} from '../../../src/repositories/DuplicateGroupRepository';
import type { DatabaseService } from '../../../src/types/services';
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

describe('DuplicateGroupRepository', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: DuplicateGroupRepository;
  let testDbPath: string;

  beforeEach(() => {
    // Create in-memory database for testing
    testDbPath = path.join(
      __dirname,
      '../../test-data',
      `test-dedup-${Date.now()}.db`
    );
    db = new Database(':memory:');

    // Create schema
    db.exec(`
      CREATE TABLE IF NOT EXISTS duplicate_groups (
        id TEXT PRIMARY KEY,
        entity_type TEXT NOT NULL,
        confidence_score REAL NOT NULL,
        detection_method TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        reviewed_at TEXT,
        reviewed_by TEXT,
        review_decision TEXT,
        review_notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        batch_id TEXT,
        priority INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS duplicate_group_members (
        id TEXT PRIMARY KEY,
        duplicate_group_id TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        field_scores TEXT,
        is_representative INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (duplicate_group_id) REFERENCES duplicate_groups(id) ON DELETE CASCADE,
        UNIQUE(duplicate_group_id, entity_id)
      );

      CREATE INDEX IF NOT EXISTS idx_duplicate_groups_status ON duplicate_groups(status);
      CREATE INDEX IF NOT EXISTS idx_duplicate_groups_entity_type ON duplicate_groups(entity_type);
      CREATE INDEX IF NOT EXISTS idx_duplicate_groups_batch_id ON duplicate_groups(batch_id);
      CREATE INDEX IF NOT EXISTS idx_duplicate_group_members_group ON duplicate_group_members(duplicate_group_id);
      CREATE INDEX IF NOT EXISTS idx_duplicate_group_members_entity ON duplicate_group_members(entity_id);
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

    repository = new DuplicateGroupRepository(dbService);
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
    it('should create a duplicate group with default status', async () => {
      const data: CreateDuplicateGroupData = {
        id: 'dup_test_001',
        entity_type: 'Contact',
        confidence_score: 0.92,
        detection_method: 'vector',
      };

      const group = await repository.create(data);

      expect(group).toBeDefined();
      expect(group.id).toBe('dup_test_001');
      expect(group.entity_type).toBe('Contact');
      expect(group.confidence_score).toBe(0.92);
      expect(group.detection_method).toBe('vector');
      expect(group.status).toBe('pending');
      expect(group.priority).toBe(0);
      expect(group.batch_id).toBeNull();
      expect(group.created_at).toBeDefined();
      expect(group.updated_at).toBeDefined();
    });

    it('should create a duplicate group with custom status and priority', async () => {
      const data: CreateDuplicateGroupData = {
        id: 'dup_test_002',
        entity_type: 'Company',
        confidence_score: 0.95,
        detection_method: 'fuzzy',
        status: 'reviewed',
        priority: 100,
        batch_id: 'batch_001',
      };

      const group = await repository.create(data);

      expect(group.status).toBe('reviewed');
      expect(group.priority).toBe(100);
      expect(group.batch_id).toBe('batch_001');
    });

    it('should throw error when creating duplicate with existing ID', async () => {
      const data: CreateDuplicateGroupData = {
        id: 'dup_test_003',
        entity_type: 'Contact',
        confidence_score: 0.85,
        detection_method: 'vector',
      };

      await repository.create(data);

      // Attempt to create duplicate
      await expect(repository.create(data)).rejects.toThrow();
    });

    it('should create multiple groups in a transaction', async () => {
      const data: CreateDuplicateGroupData[] = [
        {
          id: 'dup_test_004',
          entity_type: 'Contact',
          confidence_score: 0.88,
          detection_method: 'vector',
        },
        {
          id: 'dup_test_005',
          entity_type: 'Contact',
          confidence_score: 0.9,
          detection_method: 'fuzzy',
        },
      ];

      const groups = await repository.createMany(data);

      expect(groups).toHaveLength(2);
      expect(groups[0].id).toBe('dup_test_004');
      expect(groups[1].id).toBe('dup_test_005');
    });
  });

  // ============================================================================
  // READ Operations
  // ============================================================================

  describe('findById', () => {
    it('should find group by ID', async () => {
      const data: CreateDuplicateGroupData = {
        id: 'dup_test_006',
        entity_type: 'Contact',
        confidence_score: 0.87,
        detection_method: 'vector',
      };

      await repository.create(data);
      const found = await repository.findById('dup_test_006');

      expect(found).toBeDefined();
      expect(found?.id).toBe('dup_test_006');
    });

    it('should return null for non-existent ID', async () => {
      const found = await repository.findById('non_existent');
      expect(found).toBeNull();
    });
  });

  describe('find (filtering)', () => {
    beforeEach(async () => {
      // Create test data
      await repository.createMany([
        {
          id: 'dup_pending_contact_1',
          entity_type: 'Contact',
          confidence_score: 0.95,
          detection_method: 'vector',
          status: 'pending',
          batch_id: 'batch_001',
          priority: 95,
        },
        {
          id: 'dup_pending_contact_2',
          entity_type: 'Contact',
          confidence_score: 0.75,
          detection_method: 'fuzzy',
          status: 'pending',
          priority: 75,
        },
        {
          id: 'dup_reviewed_contact_1',
          entity_type: 'Contact',
          confidence_score: 0.88,
          detection_method: 'vector',
          status: 'reviewed',
          priority: 88,
        },
        {
          id: 'dup_pending_company_1',
          entity_type: 'Company',
          confidence_score: 0.92,
          detection_method: 'vector',
          status: 'pending',
          priority: 92,
        },
      ]);
    });

    it('should find all groups without filters', async () => {
      const groups = await repository.find();
      expect(groups).toHaveLength(4);
    });

    it('should filter by status', async () => {
      const groups = await repository.find({ status: 'pending' });
      expect(groups).toHaveLength(3);
      expect(groups.every((g) => g.status === 'pending')).toBe(true);
    });

    it('should filter by entity_type', async () => {
      const groups = await repository.find({ entity_type: 'Company' });
      expect(groups).toHaveLength(1);
      expect(groups[0].entity_type).toBe('Company');
    });

    it('should filter by confidence_min', async () => {
      const groups = await repository.find({ confidence_min: 0.9 });
      expect(groups).toHaveLength(2);
      expect(groups.every((g) => g.confidence_score >= 0.9)).toBe(true);
    });

    it('should filter by confidence_max', async () => {
      const groups = await repository.find({ confidence_max: 0.8 });
      expect(groups).toHaveLength(1);
      expect(groups[0].confidence_score).toBeLessThanOrEqual(0.8);
    });

    it('should filter by confidence range', async () => {
      const groups = await repository.find({
        confidence_min: 0.85,
        confidence_max: 0.93,
      });
      expect(groups).toHaveLength(2);
      expect(
        groups.every(
          (g) => g.confidence_score >= 0.85 && g.confidence_score <= 0.93
        )
      ).toBe(true);
    });

    it('should filter by batch_id', async () => {
      const groups = await repository.find({ batch_id: 'batch_001' });
      expect(groups).toHaveLength(1);
      expect(groups[0].batch_id).toBe('batch_001');
    });

    it('should filter by multiple criteria', async () => {
      const filter: DuplicateGroupFilter = {
        status: 'pending',
        entity_type: 'Contact',
        confidence_min: 0.8,
      };

      const groups = await repository.find(filter);
      expect(groups).toHaveLength(1);
      expect(groups[0].id).toBe('dup_pending_contact_1');
    });

    it('should order by confidence_score DESC, created_at DESC', async () => {
      const groups = await repository.find({ status: 'pending' });
      expect(groups[0].confidence_score).toBeGreaterThanOrEqual(
        groups[1].confidence_score
      );
    });
  });

  describe('findByStatus', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'dup_status_1',
          entity_type: 'Contact',
          confidence_score: 0.85,
          detection_method: 'vector',
          status: 'pending',
        },
        {
          id: 'dup_status_2',
          entity_type: 'Contact',
          confidence_score: 0.9,
          detection_method: 'vector',
          status: 'merged',
        },
      ]);
    });

    it('should find groups by status', async () => {
      const pending = await repository.findByStatus('pending');
      expect(pending).toHaveLength(1);
      expect(pending[0].status).toBe('pending');

      const merged = await repository.findByStatus('merged');
      expect(merged).toHaveLength(1);
      expect(merged[0].status).toBe('merged');
    });
  });

  describe('findByIds', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'dup_ids_1',
          entity_type: 'Contact',
          confidence_score: 0.85,
          detection_method: 'vector',
        },
        {
          id: 'dup_ids_2',
          entity_type: 'Contact',
          confidence_score: 0.9,
          detection_method: 'vector',
        },
        {
          id: 'dup_ids_3',
          entity_type: 'Contact',
          confidence_score: 0.88,
          detection_method: 'vector',
        },
      ]);
    });

    it('should find multiple groups by IDs', async () => {
      const groups = await repository.findByIds(['dup_ids_1', 'dup_ids_3']);
      expect(groups).toHaveLength(2);
      expect(groups.map((g) => g.id)).toEqual(['dup_ids_3', 'dup_ids_1']); // Ordered by confidence DESC
    });

    it('should return empty array for empty IDs', async () => {
      const groups = await repository.findByIds([]);
      expect(groups).toHaveLength(0);
    });
  });

  // ============================================================================
  // UPDATE Operations
  // ============================================================================

  describe('update', () => {
    beforeEach(async () => {
      await repository.create({
        id: 'dup_update_1',
        entity_type: 'Contact',
        confidence_score: 0.85,
        detection_method: 'vector',
      });
    });

    it('should update status', async () => {
      const updated = await repository.update('dup_update_1', {
        status: 'reviewed',
      });

      expect(updated.status).toBe('reviewed');
    });

    it('should update review metadata', async () => {
      const reviewedAt = new Date().toISOString();
      const updated = await repository.update('dup_update_1', {
        status: 'reviewed',
        reviewed_at: reviewedAt,
        reviewed_by: 'user_001',
        review_decision: 'merge',
        review_notes: 'Confirmed duplicates',
      });

      expect(updated.reviewed_at).toBe(reviewedAt);
      expect(updated.reviewed_by).toBe('user_001');
      expect(updated.review_decision).toBe('merge');
      expect(updated.review_notes).toBe('Confirmed duplicates');
    });

    it('should update batch_id and priority', async () => {
      const updated = await repository.update('dup_update_1', {
        batch_id: 'batch_002',
        priority: 100,
      });

      expect(updated.batch_id).toBe('batch_002');
      expect(updated.priority).toBe(100);
    });

    it('should update updated_at timestamp automatically', async () => {
      const before = await repository.findById('dup_update_1');

      // Wait 1100ms to ensure timestamp difference (SQLite datetime has 1-second precision)
      await new Promise((resolve) => setTimeout(resolve, 1100));

      const updated = await repository.update('dup_update_1', {
        status: 'reviewed',
      });

      expect(updated.updated_at).not.toBe(before?.updated_at);
    });

    it('should throw error when updating non-existent group', async () => {
      await expect(
        repository.update('non_existent', { status: 'reviewed' })
      ).rejects.toThrow();
    });

    it('should throw error when no fields to update', async () => {
      await expect(repository.update('dup_update_1', {})).rejects.toThrow(
        'No fields to update'
      );
    });
  });

  // ============================================================================
  // DELETE Operations
  // ============================================================================

  describe('delete', () => {
    beforeEach(async () => {
      await repository.create({
        id: 'dup_delete_1',
        entity_type: 'Contact',
        confidence_score: 0.85,
        detection_method: 'vector',
      });
    });

    it('should delete group', async () => {
      const result = await repository.delete('dup_delete_1');
      expect(result).toBe(true);

      const found = await repository.findById('dup_delete_1');
      expect(found).toBeNull();
    });

    it('should return false when deleting non-existent group', async () => {
      const result = await repository.delete('non_existent');
      expect(result).toBe(false);
    });

    it('should cascade delete members', async () => {
      await repository.addMember('dup_delete_1', 'entity_001', {}, false);
      await repository.delete('dup_delete_1');

      const members = await repository.getMembers('dup_delete_1');
      expect(members).toHaveLength(0);
    });
  });

  // ============================================================================
  // MEMBER Operations
  // ============================================================================

  describe('addMember', () => {
    beforeEach(async () => {
      await repository.create({
        id: 'dup_members_1',
        entity_type: 'Contact',
        confidence_score: 0.85,
        detection_method: 'vector',
      });
    });

    it('should add member to group', async () => {
      const member = await repository.addMember(
        'dup_members_1',
        'entity_001',
        { first_name: 0.95, last_name: 0.9 },
        true
      );

      expect(member).toBeDefined();
      expect(member.duplicate_group_id).toBe('dup_members_1');
      expect(member.entity_id).toBe('entity_001');
      expect(member.field_scores).toEqual({ first_name: 0.95, last_name: 0.9 });
      expect(member.is_representative).toBe(true);
    });

    it('should add member with empty field_scores', async () => {
      const member = await repository.addMember(
        'dup_members_1',
        'entity_002',
        {},
        false
      );

      expect(member.field_scores).toEqual({});
      expect(member.is_representative).toBe(false);
    });

    it('rejects adding the same entity to a group twice (UNIQUE constraint)', async () => {
      // The production migration declares UNIQUE(duplicate_group_id, entity_id);
      // addMember is a plain INSERT with no ON CONFLICT, so a second add must
      // reject rather than silently double-count the entity in the group.
      await repository.addMember('dup_members_1', 'entity_003', {}, false);

      await expect(
        repository.addMember('dup_members_1', 'entity_003', {}, false)
      ).rejects.toThrow();
    });
  });

  describe('getMembers', () => {
    beforeEach(async () => {
      await repository.create({
        id: 'dup_members_2',
        entity_type: 'Contact',
        confidence_score: 0.85,
        detection_method: 'vector',
      });

      await repository.addMember('dup_members_2', 'entity_001', {}, true);
      await repository.addMember('dup_members_2', 'entity_002', {}, false);
      await repository.addMember('dup_members_2', 'entity_003', {}, false);
    });

    it('should get all members ordered by is_representative DESC', async () => {
      const members = await repository.getMembers('dup_members_2');

      expect(members).toHaveLength(3);
      expect(members[0].is_representative).toBe(true);
      expect(members[0].entity_id).toBe('entity_001');
    });

    it('should return empty array for group with no members', async () => {
      await repository.create({
        id: 'dup_no_members',
        entity_type: 'Contact',
        confidence_score: 0.85,
        detection_method: 'vector',
      });

      const members = await repository.getMembers('dup_no_members');
      expect(members).toHaveLength(0);
    });
  });

  describe('removeMember', () => {
    let memberId: string;

    beforeEach(async () => {
      await repository.create({
        id: 'dup_members_3',
        entity_type: 'Contact',
        confidence_score: 0.85,
        detection_method: 'vector',
      });

      const member = await repository.addMember(
        'dup_members_3',
        'entity_001',
        {},
        false
      );
      memberId = member.id;
    });

    it('should remove member from group', async () => {
      await repository.removeMember(memberId);

      const members = await repository.getMembers('dup_members_3');
      expect(members).toHaveLength(0);
    });
  });

  // ============================================================================
  // STATISTICS Operations
  // ============================================================================

  describe('countByStatus', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'dup_count_1',
          entity_type: 'Contact',
          confidence_score: 0.85,
          detection_method: 'vector',
          status: 'pending',
        },
        {
          id: 'dup_count_2',
          entity_type: 'Contact',
          confidence_score: 0.9,
          detection_method: 'vector',
          status: 'pending',
        },
        {
          id: 'dup_count_3',
          entity_type: 'Contact',
          confidence_score: 0.88,
          detection_method: 'vector',
          status: 'merged',
        },
      ]);
    });

    it('should count groups by status', async () => {
      const pendingCount = await repository.countByStatus('pending');
      expect(pendingCount).toBe(2);

      const mergedCount = await repository.countByStatus('merged');
      expect(mergedCount).toBe(1);

      const reviewedCount = await repository.countByStatus('reviewed');
      expect(reviewedCount).toBe(0);
    });
  });

  // ============================================================================
  // EDGE CASES
  // ============================================================================

  describe('edge cases', () => {
    it('should handle confidence_score boundaries (0.0 and 1.0)', async () => {
      const minGroup = await repository.create({
        id: 'dup_min',
        entity_type: 'Contact',
        confidence_score: 0.0,
        detection_method: 'vector',
      });

      const maxGroup = await repository.create({
        id: 'dup_max',
        entity_type: 'Contact',
        confidence_score: 1.0,
        detection_method: 'vector',
      });

      expect(minGroup.confidence_score).toBe(0.0);
      expect(maxGroup.confidence_score).toBe(1.0);
    });

    it('should handle null values for optional fields', async () => {
      const group = await repository.create({
        id: 'dup_null',
        entity_type: 'Contact',
        confidence_score: 0.85,
        detection_method: 'vector',
        batch_id: null,
      });

      expect(group.batch_id).toBeNull();
      expect(group.reviewed_at).toBeNull();
      expect(group.reviewed_by).toBeNull();
      expect(group.review_decision).toBeNull();
      expect(group.review_notes).toBeNull();
    });

    it('should handle complex field_scores JSON', async () => {
      await repository.create({
        id: 'dup_complex_scores',
        entity_type: 'Contact',
        confidence_score: 0.85,
        detection_method: 'vector',
      });

      const complexScores = {
        first_name: 0.95,
        last_name: 0.9,
        email: 1.0,
        phone: 0.85,
        company: 0.75,
      };

      const member = await repository.addMember(
        'dup_complex_scores',
        'entity_001',
        complexScores,
        false
      );

      expect(member.field_scores).toEqual(complexScores);

      const retrieved = await repository.getMembers('dup_complex_scores');
      expect(retrieved[0].field_scores).toEqual(complexScores);
    });
  });
});
