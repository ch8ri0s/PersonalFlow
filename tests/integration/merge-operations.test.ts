/**
 * Integration Tests: Merge Operations Flow
 *
 * Tests the complete merge and undo flow using real SQLite :memory: database.
 * Covers the cross-repo merge/undo journeys (T006, T008, T009, T011) from the
 * dedup-merge-optimization spec. Pure repository CRUD (formerly T005/T007/T010)
 * is owned by the dedicated unit tests
 * (tests/unit/repositories/MergeHistoryRepository.test.ts and
 * tests/unit/repositories/ContactSnapshotRepository.test.ts) per ADR-009.
 *
 * @module tests/integration/merge-operations.test.ts
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import type { DatabaseService } from '../../src/types/services';
import { MergeHistoryRepository } from '../../src/repositories/MergeHistoryRepository';
import { ContactSnapshotRepository } from '../../src/repositories/ContactSnapshotRepository';

// Ensure we use REAL better-sqlite3 for integration tests
vi.unmock('better-sqlite3');

/**
 * Extended KG schema including merge operations tables
 */
const MERGE_OPERATIONS_SCHEMA = `
  -- Core KG tables
  CREATE TABLE IF NOT EXISTS entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT NOT NULL,
    properties TEXT DEFAULT '{}',
    is_current INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS relations (
    id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL,
    target_id TEXT NOT NULL,
    type TEXT NOT NULL,
    properties TEXT DEFAULT '{}',
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (source_id) REFERENCES entities(id) ON DELETE CASCADE,
    FOREIGN KEY (target_id) REFERENCES entities(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS observations (
    id TEXT PRIMARY KEY,
    entity_id TEXT NOT NULL,
    type TEXT NOT NULL,
    value TEXT NOT NULL,
    confidence REAL DEFAULT 1.0,
    source TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );

  -- Duplicate detection tables (needed for merge history reference)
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

  -- Merge history table
  CREATE TABLE IF NOT EXISTS merge_history (
    id TEXT PRIMARY KEY,
    source_entity_ids TEXT NOT NULL,
    source_entity_type TEXT NOT NULL,
    target_entity_id TEXT NOT NULL,
    field_selections TEXT NOT NULL DEFAULT '{}',
    relationship_handling TEXT,
    merged_by TEXT NOT NULL,
    merged_at TEXT NOT NULL DEFAULT (datetime('now')),
    merge_strategy TEXT NOT NULL DEFAULT 'manual',
    is_undone INTEGER NOT NULL DEFAULT 0,
    undone_at TEXT,
    undone_by TEXT,
    undo_reason TEXT,
    duplicate_group_id TEXT,
    FOREIGN KEY (duplicate_group_id) REFERENCES duplicate_groups(id) ON DELETE SET NULL
  );

  -- Contact snapshots table
  CREATE TABLE IF NOT EXISTS contact_snapshots (
    id TEXT PRIMARY KEY,
    entity_id TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    snapshot_data TEXT NOT NULL DEFAULT '{}',
    snapshot_relationships TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    snapshot_reason TEXT NOT NULL DEFAULT 'pre_merge',
    merge_history_id TEXT,
    expires_at TEXT,
    FOREIGN KEY (merge_history_id) REFERENCES merge_history(id) ON DELETE SET NULL
  );

  -- Indexes for merge operations
  CREATE INDEX IF NOT EXISTS idx_merge_history_target ON merge_history(target_entity_id);
  CREATE INDEX IF NOT EXISTS idx_merge_history_merged_by ON merge_history(merged_by);
  CREATE INDEX IF NOT EXISTS idx_merge_history_merged_at ON merge_history(merged_at);
  CREATE INDEX IF NOT EXISTS idx_merge_history_is_undone ON merge_history(is_undone);
  CREATE INDEX IF NOT EXISTS idx_merge_history_strategy ON merge_history(merge_strategy);
  CREATE INDEX IF NOT EXISTS idx_contact_snapshots_entity ON contact_snapshots(entity_id);
  CREATE INDEX IF NOT EXISTS idx_contact_snapshots_merge ON contact_snapshots(merge_history_id);
  CREATE INDEX IF NOT EXISTS idx_contact_snapshots_expires ON contact_snapshots(expires_at);
`;

/**
 * Create DatabaseService wrapper for real SQLite database
 */
function createDatabaseService(db: Database.Database): DatabaseService {
  return {
    db,
    isConnected: () => true,
    executeQuery: <T>(sql: string, params: any[] = []): T[] => {
      const stmt = db.prepare(sql);
      return stmt.all(...params) as T[];
    },
    executeQueryOne: <T>(sql: string, params: any[] = []): T | null => {
      const stmt = db.prepare(sql);
      return (stmt.get(...params) as T) || null;
    },
    executeStatement: (sql: string, params: any[] = []): Database.RunResult => {
      const stmt = db.prepare(sql);
      return stmt.run(...params);
    },
    withTransaction: <T>(callback: () => T): T => {
      const transaction = db.transaction(() => callback());
      return transaction();
    },
  } as DatabaseService;
}

/**
 * Create test entities in the database
 */
function createTestEntities(db: Database.Database): string[] {
  const entityIds: string[] = [];

  // Create sample Contact entities for merge operations
  const contacts = [
    {
      id: 'contact-1',
      type: 'Contact',
      name: 'John Doe',
      properties: JSON.stringify({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
        phone: '+1-555-0101',
      }),
    },
    {
      id: 'contact-2',
      type: 'Contact',
      name: 'John D.',
      properties: JSON.stringify({
        first_name: 'John',
        last_name: 'D.',
        email: 'john.d@example.com',
        phone: '+1-555-0102',
      }),
    },
    {
      id: 'contact-3',
      type: 'Contact',
      name: 'Jane Smith',
      properties: JSON.stringify({
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane.smith@example.com',
      }),
    },
  ];

  const stmt = db.prepare(`
    INSERT INTO entities (id, type, name, properties, is_current)
    VALUES (?, ?, ?, ?, 1)
  `);

  for (const contact of contacts) {
    stmt.run(contact.id, contact.type, contact.name, contact.properties);
    entityIds.push(contact.id);
  }

  return entityIds;
}

/**
 * Create test relations in the database
 */
function createTestRelations(db: Database.Database, entityIds: string[]): void {
  const relations = [
    {
      id: 'rel-1',
      source_id: entityIds[0],
      target_id: entityIds[2],
      type: 'knows',
      properties: JSON.stringify({ since: '2023-01-01' }),
    },
    {
      id: 'rel-2',
      source_id: entityIds[1],
      target_id: entityIds[2],
      type: 'colleague',
      properties: JSON.stringify({ company: 'Acme Inc' }),
    },
  ];

  const stmt = db.prepare(`
    INSERT INTO relations (id, source_id, target_id, type, properties)
    VALUES (?, ?, ?, ?, ?)
  `);

  for (const rel of relations) {
    stmt.run(rel.id, rel.source_id, rel.target_id, rel.type, rel.properties);
  }
}

describe('Merge Operations Integration Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let mergeHistoryRepo: MergeHistoryRepository;
  let snapshotRepo: ContactSnapshotRepository;
  let testEntityIds: string[];

  beforeEach(() => {
    // Create in-memory database
    db = new Database(':memory:');

    // Enable foreign keys
    db.exec('PRAGMA foreign_keys = ON;');

    // Initialize schema
    db.exec(MERGE_OPERATIONS_SCHEMA);

    // Create DatabaseService wrapper
    dbService = createDatabaseService(db);

    // Create repositories
    mergeHistoryRepo = new MergeHistoryRepository(dbService);
    snapshotRepo = new ContactSnapshotRepository(dbService);

    // Create test entities
    testEntityIds = createTestEntities(db);
    createTestRelations(db, testEntityIds);
  });

  afterEach(() => {
    db.close();
  });

  // ============================================================
  // T006: Undo Operations with MergeHistory
  // ============================================================
  describe('T006: Undo Operations', () => {
    it('should mark merge as undone', async () => {
      await mergeHistoryRepo.create({
        id: 'merge-1',
        source_entity_ids: ['contact-1', 'contact-2'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact-1',
        field_selections: {},
        merged_by: 'user-1',
      });

      const undone = await mergeHistoryRepo.markAsUndone(
        'merge-1',
        'user-2',
        'Accidental merge'
      );

      expect(undone.is_undone).toBe(true);
      expect(undone.undone_by).toBe('user-2');
      expect(undone.undo_reason).toBe('Accidental merge');
      expect(undone.undone_at).not.toBeNull();
    });

    it('should find undoable merges within time window', async () => {
      await mergeHistoryRepo.create({
        id: 'merge-1',
        source_entity_ids: ['contact-1'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact-2',
        field_selections: {},
        merged_by: 'user-1',
      });

      // This merge is marked as undone, so should not appear
      await mergeHistoryRepo.create({
        id: 'merge-2',
        source_entity_ids: ['contact-2'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact-3',
        field_selections: {},
        merged_by: 'user-1',
      });
      await mergeHistoryRepo.markAsUndone('merge-2', 'user-1');

      const undoable = await mergeHistoryRepo.findUndoable(90);

      expect(undoable).toHaveLength(1);
      expect(undoable[0].id).toBe('merge-1');
    });

    it('should exclude undone merges from recent queries', async () => {
      await mergeHistoryRepo.create({
        id: 'merge-1',
        source_entity_ids: ['contact-1'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact-2',
        field_selections: {},
        merged_by: 'user-1',
      });

      await mergeHistoryRepo.create({
        id: 'merge-2',
        source_entity_ids: ['contact-2'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact-3',
        field_selections: {},
        merged_by: 'user-1',
      });
      await mergeHistoryRepo.markAsUndone('merge-2', 'user-1');

      const recent = await mergeHistoryRepo.findRecent(10);

      expect(recent).toHaveLength(1);
      expect(recent[0].id).toBe('merge-1');
    });

    it('should not count undone merges in strategy counts', async () => {
      await mergeHistoryRepo.create({
        id: 'merge-1',
        source_entity_ids: ['contact-1'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact-2',
        field_selections: {},
        merged_by: 'user-1',
        merge_strategy: 'manual',
      });

      await mergeHistoryRepo.create({
        id: 'merge-2',
        source_entity_ids: ['contact-2'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact-3',
        field_selections: {},
        merged_by: 'user-1',
        merge_strategy: 'manual',
      });
      await mergeHistoryRepo.markAsUndone('merge-2', 'user-1');

      const count = await mergeHistoryRepo.countByStrategy('manual');
      expect(count).toBe(1);
    });

    it('should update merge history with undo fields', async () => {
      await mergeHistoryRepo.create({
        id: 'merge-1',
        source_entity_ids: ['contact-1'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact-2',
        field_selections: {},
        merged_by: 'user-1',
      });

      const updated = await mergeHistoryRepo.update('merge-1', {
        is_undone: true,
        undone_at: new Date().toISOString(),
        undone_by: 'admin',
        undo_reason: 'Test reason',
      });

      expect(updated.is_undone).toBe(true);
      expect(updated.undone_by).toBe('admin');
      expect(updated.undo_reason).toBe('Test reason');
    });
  });

  // ============================================================
  // T008: Snapshot Expiration and TTL
  // ============================================================
  describe('T008: Snapshot Expiration and TTL', () => {
    it('should create snapshot with expiration date', async () => {
      const expiresAt = new Date(
        Date.now() + 90 * 24 * 60 * 60 * 1000
      ).toISOString();

      await snapshotRepo.create({
        id: 'snapshot-1',
        entity_id: 'contact-1',
        entity_type: 'Contact',
        snapshot_data: { name: 'John' },
        expires_at: expiresAt,
      });

      const found = await snapshotRepo.findById('snapshot-1');

      expect(found!.expires_at).toBe(expiresAt);
    });

    it('should set expiration date on existing snapshot', async () => {
      await snapshotRepo.create({
        id: 'snapshot-1',
        entity_id: 'contact-1',
        entity_type: 'Contact',
        snapshot_data: { name: 'John' },
      });

      const updated = await snapshotRepo.setExpiration('snapshot-1', 30);

      expect(updated.expires_at).not.toBeNull();
    });

    it('should find restorable (non-expired) snapshots', async () => {
      // Create non-expired snapshot
      await snapshotRepo.create({
        id: 'snapshot-1',
        entity_id: 'contact-1',
        entity_type: 'Contact',
        snapshot_data: { name: 'John' },
        expires_at: new Date(
          Date.now() + 30 * 24 * 60 * 60 * 1000
        ).toISOString(),
      });

      // Create snapshot with no expiration
      await snapshotRepo.create({
        id: 'snapshot-2',
        entity_id: 'contact-1',
        entity_type: 'Contact',
        snapshot_data: { name: 'John v2' },
      });

      const restorable = await snapshotRepo.findRestorable('contact-1');

      expect(restorable).toHaveLength(2);
    });

    it('should count snapshots by entity', async () => {
      await snapshotRepo.create({
        id: 'snapshot-1',
        entity_id: 'contact-1',
        entity_type: 'Contact',
        snapshot_data: { version: 1 },
      });

      await snapshotRepo.create({
        id: 'snapshot-2',
        entity_id: 'contact-1',
        entity_type: 'Contact',
        snapshot_data: { version: 2 },
      });

      const count = await snapshotRepo.countByEntity('contact-1');
      expect(count).toBe(2);
    });

    it('should count expired snapshots', async () => {
      // Create expired snapshot (past date)
      const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      db.prepare(
        `
        INSERT INTO contact_snapshots (id, entity_id, entity_type, snapshot_data, snapshot_reason, expires_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `
      ).run(
        'snapshot-expired',
        'contact-1',
        'Contact',
        '{}',
        'pre_merge',
        pastDate
      );

      // Create non-expired snapshot
      await snapshotRepo.create({
        id: 'snapshot-active',
        entity_id: 'contact-1',
        entity_type: 'Contact',
        snapshot_data: {},
      });

      const expiredCount = await snapshotRepo.countExpired();
      expect(expiredCount).toBe(1);
    });

    it('should delete expired snapshots', async () => {
      // Create expired snapshot (past date)
      const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      db.prepare(
        `
        INSERT INTO contact_snapshots (id, entity_id, entity_type, snapshot_data, snapshot_reason, expires_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `
      ).run(
        'snapshot-expired',
        'contact-1',
        'Contact',
        '{}',
        'pre_merge',
        pastDate
      );

      // Create non-expired snapshot
      await snapshotRepo.create({
        id: 'snapshot-active',
        entity_id: 'contact-1',
        entity_type: 'Contact',
        snapshot_data: {},
      });

      const deletedCount = await snapshotRepo.deleteExpired();
      expect(deletedCount).toBe(1);

      // Verify active snapshot still exists
      const found = await snapshotRepo.findById('snapshot-active');
      expect(found).not.toBeNull();
    });
  });

  // ============================================================
  // T009: Merge + Undo Complete Flow
  // ============================================================
  describe('T009: Merge + Undo Complete Flow', () => {
    it('should complete full merge workflow with snapshot and history', async () => {
      // Step 1: Create snapshots before merge
      const snapshot1 = await snapshotRepo.create({
        id: 'snapshot-1',
        entity_id: 'contact-1',
        entity_type: 'Contact',
        snapshot_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe@example.com',
        },
        snapshot_reason: 'pre_merge',
      });

      const snapshot2 = await snapshotRepo.create({
        id: 'snapshot-2',
        entity_id: 'contact-2',
        entity_type: 'Contact',
        snapshot_data: {
          first_name: 'John',
          last_name: 'D.',
          email: 'john.d@example.com',
        },
        snapshot_reason: 'pre_merge',
      });

      // Step 2: Create merge history
      const mergeHistory = await mergeHistoryRepo.create({
        id: 'merge-1',
        source_entity_ids: ['contact-1', 'contact-2'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact-1',
        field_selections: {
          first_name: 'contact-1',
          last_name: 'contact-1',
          email: 'contact-2',
        },
        relationship_handling: {
          emails: 'merge',
          companies: 'keep_all',
        },
        merged_by: 'user-1',
        merge_strategy: 'manual',
      });

      // Step 3: Link snapshots to merge history
      // Note: In real implementation, this would be done during snapshot creation
      // Here we verify the relationship can be queried
      const snapshotsForMerge =
        await snapshotRepo.findByMergeHistory('merge-1');
      // Snapshots weren't linked in this test, so we expect 0
      expect(snapshotsForMerge).toHaveLength(0);

      // Verify merge history created correctly
      expect(mergeHistory.is_undone).toBe(false);
      expect(mergeHistory.source_entity_ids).toHaveLength(2);
      expect(mergeHistory.field_selections).toHaveProperty(
        'email',
        'contact-2'
      );
    });

    it('should complete undo workflow restoring from snapshots', async () => {
      // Setup: Create merge history and linked snapshots
      const mergeId = 'merge-undo-test';

      await mergeHistoryRepo.create({
        id: mergeId,
        source_entity_ids: ['contact-1', 'contact-2'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact-1',
        field_selections: { name: 'contact-1' },
        merged_by: 'user-1',
      });

      await snapshotRepo.create({
        id: 'snapshot-undo-1',
        entity_id: 'contact-1',
        entity_type: 'Contact',
        snapshot_data: {
          first_name: 'John',
          last_name: 'Doe',
          original: true,
        },
        snapshot_reason: 'pre_merge',
        merge_history_id: mergeId,
      });

      await snapshotRepo.create({
        id: 'snapshot-undo-2',
        entity_id: 'contact-2',
        entity_type: 'Contact',
        snapshot_data: {
          first_name: 'John',
          last_name: 'D.',
          original: true,
        },
        snapshot_reason: 'pre_merge',
        merge_history_id: mergeId,
      });

      // Step 1: Find the merge to undo
      const mergeToUndo = await mergeHistoryRepo.findById(mergeId);
      expect(mergeToUndo).not.toBeNull();
      expect(mergeToUndo!.is_undone).toBe(false);

      // Step 2: Retrieve snapshots for restoration
      const snapshots = await snapshotRepo.findByMergeHistory(mergeId);
      expect(snapshots).toHaveLength(2);

      // Step 3: Verify snapshot data is intact
      const snapshot1 = snapshots.find((s) => s.entity_id === 'contact-1');
      const snapshot2 = snapshots.find((s) => s.entity_id === 'contact-2');

      expect(snapshot1!.snapshot_data.original).toBe(true);
      expect(snapshot2!.snapshot_data.original).toBe(true);

      // Step 4: Mark merge as undone
      const undoneResult = await mergeHistoryRepo.markAsUndone(
        mergeId,
        'admin-user',
        'User requested undo'
      );

      expect(undoneResult.is_undone).toBe(true);
      expect(undoneResult.undone_by).toBe('admin-user');
      expect(undoneResult.undo_reason).toBe('User requested undo');
      expect(undoneResult.undone_at).not.toBeNull();

      // Step 5: Verify merge no longer appears in active queries
      const recentMerges = await mergeHistoryRepo.findRecent(10);
      const hasUndone = recentMerges.some((m) => m.id === mergeId);
      expect(hasUndone).toBe(false);
    });
  });

  // ============================================================
  // T011: Edge Cases and Error Handling
  // ============================================================
  describe('T011: Edge Cases and Error Handling', () => {
    it('should handle empty source_entity_ids array', async () => {
      const result = await mergeHistoryRepo.create({
        id: 'merge-empty',
        source_entity_ids: [],
        source_entity_type: 'Contact',
        target_entity_id: 'contact-1',
        field_selections: {},
        merged_by: 'user-1',
      });

      expect(result.source_entity_ids).toEqual([]);
    });

    it('should handle empty field_selections object', async () => {
      const result = await mergeHistoryRepo.create({
        id: 'merge-no-fields',
        source_entity_ids: ['contact-1'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact-2',
        field_selections: {},
        merged_by: 'user-1',
      });

      expect(result.field_selections).toEqual({});
    });

    it('should handle null relationship_handling', async () => {
      const result = await mergeHistoryRepo.create({
        id: 'merge-no-relations',
        source_entity_ids: ['contact-1'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact-2',
        field_selections: {},
        relationship_handling: null,
        merged_by: 'user-1',
      });

      expect(result.relationship_handling).toBeNull();
    });

    it('should handle large snapshot data', async () => {
      const largeData: Record<string, any> = {};
      for (let i = 0; i < 100; i++) {
        largeData[`field_${i}`] = `value_${i}_`.repeat(100);
      }

      const result = await snapshotRepo.create({
        id: 'snapshot-large',
        entity_id: 'contact-1',
        entity_type: 'Contact',
        snapshot_data: largeData,
      });

      expect(Object.keys(result.snapshot_data)).toHaveLength(100);
    });

    it('should handle special characters in field values', async () => {
      const result = await mergeHistoryRepo.create({
        id: 'merge-special',
        source_entity_ids: ['contact-1'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact-2',
        field_selections: {
          'field with spaces': 'contact-1',
          'field-with-dashes': 'contact-2',
          field_with_unicode: 'contact-1',
        },
        merged_by: "user with ' quotes",
      });

      expect(result.merged_by).toBe("user with ' quotes");
      expect(result.field_selections['field with spaces']).toBe('contact-1');
    });

    it('should handle findByIds with empty array', async () => {
      const results = await mergeHistoryRepo.findByIds([]);
      expect(results).toEqual([]);

      const snapshotResults = await snapshotRepo.findByIds([]);
      expect(snapshotResults).toEqual([]);
    });

    it('should handle findByIds with mixed existing and non-existing IDs', async () => {
      await mergeHistoryRepo.create({
        id: 'merge-exists',
        source_entity_ids: ['contact-1'],
        source_entity_type: 'Contact',
        target_entity_id: 'contact-2',
        field_selections: {},
        merged_by: 'user-1',
      });

      const results = await mergeHistoryRepo.findByIds([
        'merge-exists',
        'merge-not-exists',
      ]);

      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('merge-exists');
    });

    it('should return false when deleting non-existent merge history', async () => {
      const result = await mergeHistoryRepo.delete('non-existent');
      expect(result).toBe(false);
    });

    it('should return false when deleting non-existent snapshot', async () => {
      const result = await snapshotRepo.delete('non-existent');
      expect(result).toBe(false);
    });

    it('should handle concurrent snapshot creation', async () => {
      const promises = [];
      for (let i = 0; i < 10; i++) {
        promises.push(
          snapshotRepo.create({
            id: `snapshot-concurrent-${i}`,
            entity_id: 'contact-1',
            entity_type: 'Contact',
            snapshot_data: { index: i },
          })
        );
      }

      const results = await Promise.all(promises);

      expect(results).toHaveLength(10);
      const uniqueIds = new Set(results.map((r) => r.id));
      expect(uniqueIds.size).toBe(10);
    });
  });
});
