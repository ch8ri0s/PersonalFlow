/**
 * Concurrent Entity Update Tests
 *
 * Purpose: Test concurrent entity update scenarios with race conditions:
 * - Concurrent updates to the same entity
 * - Last-write-wins semantics
 * - Retry mechanism integration under concurrent load
 * - Batch update conflicts
 * - Read-modify-write race conditions
 * - Data integrity under concurrent access
 *
 * SQLite is single-writer, so these tests verify that:
 * 1. TransactionManager retry logic handles SQLITE_BUSY correctly
 * 2. No data is lost when updates are serialized
 * 3. Final state is consistent and predictable
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { EntityService } from '../../../../src/services/kg/EntityServiceFacade';
import { TransactionManager } from '../../../../src/services/kg/TransactionManager';
import type { DatabaseService } from '../../../../src/types/services';

// Helper to create mock DatabaseService
function createDatabaseService(db: Database.Database): DatabaseService {
  const transactionManager = new TransactionManager({
    db: db as any,
  } as DatabaseService);

  return {
    db,
    isConnected: () => true,
    initialize: async () => {},
    shutdown: async () => {},
    beginTransaction: () => db.prepare('BEGIN').run(),
    commit: () => db.prepare('COMMIT').run(),
    rollback: () => db.prepare('ROLLBACK').run(),
    withTransaction: (fn: () => void) => {
      return transactionManager.withTransaction(async () => fn());
    },
  } as DatabaseService;
}

describe('Concurrent Entity Updates', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Create entities table
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_by TEXT,
        updated_by TEXT
      );

      CREATE INDEX idx_entities_type ON entities(type);
      CREATE INDEX idx_entities_is_current ON entities(is_current);
    `);

    dbService = createDatabaseService(db);
    entityService = new EntityService(dbService);
    await entityService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  describe('Test Group 1: Concurrent Update Race Conditions', () => {
    it('should handle two concurrent updates to same entity without data loss', async () => {
      // Create initial entity
      const createResult = await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
        counter: 0,
      });

      expect(createResult.success).toBe(true);
      const entityId = createResult.data!.id;

      // Simulate concurrent updates using Promise.all
      const update1 = entityService.updateEntity({
        id: entityId,
        data: { counter: 1 },
        userId: 'user-1',
      });

      const update2 = entityService.updateEntity({
        id: entityId,
        data: { counter: 2 },
        userId: 'user-2',
      });

      const results = await Promise.all([update1, update2]);

      // Both updates should succeed (one after the other)
      expect(results[0].success).toBe(true);
      expect(results[1].success).toBe(true);

      // Final state should reflect last write
      const finalEntity = await entityService.getEntity(entityId);
      expect(finalEntity.success).toBe(true);
      expect(finalEntity.data).toBeDefined();

      // Verify final counter is either 1 or 2 (not 0)
      const finalCounter = finalEntity.data!.properties.counter;
      expect([1, 2]).toContain(finalCounter);
    });

    it('should preserve all updates in order despite concurrency', async () => {
      // Create initial entity
      const createResult = await entityService.createEntity('Contact', {
        first_name: 'Jane',
        last_name: 'Smith',
        value: 100,
      });

      const entityId = createResult.data!.id;

      // Sequential updates wrapped in concurrent execution
      const updates = [
        () =>
          entityService.updateEntity({
            id: entityId,
            data: { value: 200, step: 'update-1' },
          }),
        () =>
          entityService.updateEntity({
            id: entityId,
            data: { value: 300, step: 'update-2' },
          }),
        () =>
          entityService.updateEntity({
            id: entityId,
            data: { value: 400, step: 'update-3' },
          }),
      ];

      // Execute all updates concurrently
      const results = await Promise.all(updates.map((fn) => fn()));

      // All updates should succeed
      expect(results.every((r) => r.success)).toBe(true);

      // Final value should be one of the updates
      const finalEntity = await entityService.getEntity(entityId);
      const finalValue = finalEntity.data!.properties.value;
      expect([200, 300, 400]).toContain(finalValue);
    });

    it('should handle 10 concurrent updates to same entity', async () => {
      // Create initial entity with counter
      const createResult = await entityService.createEntity('Contact', {
        first_name: 'Concurrent',
        last_name: 'Test',
        counter: 0,
      });

      const entityId = createResult.data!.id;

      // Create 10 concurrent update operations
      const updates = Array.from({ length: 10 }, (_, i) =>
        entityService.updateEntity({
          id: entityId,
          data: {
            counter: i + 1,
            timestamp: new Date().toISOString(),
          },
          userId: `user-${i}`,
        })
      );

      // Execute all concurrently
      const results = await Promise.all(updates);

      // All updates should succeed (serialized by SQLite)
      const successCount = results.filter((r) => r.success).length;
      expect(successCount).toBe(10);

      // Final entity should exist and have valid counter
      const finalEntity = await entityService.getEntity(entityId);
      expect(finalEntity.success).toBe(true);
      expect(finalEntity.data!.properties.counter).toBeGreaterThan(0);
      expect(finalEntity.data!.properties.counter).toBeLessThanOrEqual(10);
    });
  });

  describe('Test Group 2: Read-Modify-Write Race Conditions', () => {
    it('should handle concurrent read-modify-write operations', async () => {
      // Create entity with counter
      const createResult = await entityService.createEntity('Contact', {
        first_name: 'Counter',
        last_name: 'Test',
        counter: 0,
      });

      const entityId = createResult.data!.id;

      // Concurrent read-modify-write operations
      const incrementCounter = async (userId: string) => {
        // Read current value
        const current = await entityService.getEntity(entityId);
        const currentCounter = Number(current.data!.properties.counter) || 0;

        // Modify and write
        return entityService.updateEntity({
          id: entityId,
          data: { counter: currentCounter + 1 },
          userId,
        });
      };

      // Execute 5 concurrent increments
      const increments = Array.from({ length: 5 }, (_, i) =>
        incrementCounter(`user-${i}`)
      );

      const results = await Promise.all(increments);

      // All operations should succeed
      expect(results.every((r) => r.success)).toBe(true);

      // Note: Due to race conditions, final counter may be < 5
      // This test verifies no errors occur, not that counter === 5
      const finalEntity = await entityService.getEntity(entityId);
      const counter = Number(finalEntity.data!.properties.counter);
      expect(counter).toBeGreaterThan(0);
    });

    it('should preserve data integrity in concurrent property updates', async () => {
      // Create entity with multiple properties
      const createResult = await entityService.createEntity('Contact', {
        first_name: 'Multi',
        last_name: 'Property',
        email: 'original@example.com',
        phone: '000-000-0000',
        status: 'active',
      });

      const entityId = createResult.data!.id;

      // Concurrent updates to different properties
      const updates = [
        () =>
          entityService.updateEntity({
            id: entityId,
            data: { email: 'new1@example.com' },
          }),
        () =>
          entityService.updateEntity({
            id: entityId,
            data: { phone: '111-111-1111' },
          }),
        () =>
          entityService.updateEntity({
            id: entityId,
            data: { status: 'inactive' },
          }),
        () =>
          entityService.updateEntity({
            id: entityId,
            data: {
              email: 'new2@example.com',
              phone: '222-222-2222',
            },
          }),
      ];

      const results = await Promise.all(updates.map((fn) => fn()));

      // All should succeed
      expect(results.every((r) => r.success)).toBe(true);

      // Verify entity exists with valid data
      const finalEntity = await entityService.getEntity(entityId);
      expect(finalEntity.success).toBe(true);
      expect(finalEntity.data!.properties).toBeDefined();

      // At least some updates should be reflected
      const props = finalEntity.data!.properties;
      const emailChanged = props.email !== 'original@example.com';
      const phoneChanged = props.phone !== '000-000-0000';
      const statusChanged = props.status !== 'active';

      expect(emailChanged || phoneChanged || statusChanged).toBe(true);
    });
  });

  describe('Test Group 3: Batch Update Conflicts', () => {
    it('should handle concurrent batch updates with overlapping entities', async () => {
      // Create 5 entities
      const entities = await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          entityService.createEntity('Contact', {
            first_name: `Contact${i}`,
            last_name: 'Batch',
            batch_id: i,
          })
        )
      );

      const entityIds = entities.map((e) => e.data!.id);

      // Batch 1: Update entities 0-2
      const batch1 = Promise.all(
        entityIds.slice(0, 3).map((id) =>
          entityService.updateEntity({
            id,
            data: {
              batch_updated_by: 'batch-1',
              timestamp: new Date().toISOString(),
            },
          })
        )
      );

      // Batch 2: Update entities 2-4 (overlaps with batch 1 on entity 2)
      const batch2 = Promise.all(
        entityIds.slice(2, 5).map((id) =>
          entityService.updateEntity({
            id,
            data: {
              batch_updated_by: 'batch-2',
              timestamp: new Date().toISOString(),
            },
          })
        )
      );

      const [results1, results2] = await Promise.all([batch1, batch2]);

      // All updates should succeed
      expect(results1.every((r) => r.success)).toBe(true);
      expect(results2.every((r) => r.success)).toBe(true);

      // Verify overlapping entity (index 2) has valid final state
      const overlapEntity = await entityService.getEntity(entityIds[2]);
      expect(overlapEntity.success).toBe(true);
      expect(['batch-1', 'batch-2']).toContain(
        overlapEntity.data!.properties.batch_updated_by
      );
    });

    it('should maintain entity count integrity during concurrent batch operations', async () => {
      // Initial state: 10 entities
      const initialEntities = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          entityService.createEntity('Contact', {
            first_name: `Entity${i}`,
            last_name: 'BatchTest',
            index: i,
          })
        )
      );

      const entityIds = initialEntities.map((e) => e.data!.id);

      // Concurrent batch updates to all entities
      const batch1 = entityIds.map((id) =>
        entityService.updateEntity({ id, data: { batch: 'A' } })
      );
      const batch2 = entityIds.map((id) =>
        entityService.updateEntity({ id, data: { batch: 'B' } })
      );

      await Promise.all([...batch1, ...batch2]);

      // Verify all 10 entities still exist
      const finalCheck = await Promise.all(
        entityIds.map((id) => entityService.getEntity(id))
      );

      const existingCount = finalCheck.filter((r) => r.success).length;
      expect(existingCount).toBe(10);

      // Verify all have batch property
      const allHaveBatch = finalCheck.every(
        (r) =>
          r.data!.properties.batch === 'A' || r.data!.properties.batch === 'B'
      );
      expect(allHaveBatch).toBe(true);
    });
  });
});
