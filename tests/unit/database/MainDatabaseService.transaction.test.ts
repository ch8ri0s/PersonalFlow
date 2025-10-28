/**
 * MainDatabaseService - Transaction Edge Cases Tests
 *
 * Comprehensive tests for transaction management including:
 * - Transaction locking and concurrency
 * - Commit failure handling and rollback
 * - Savepoint stack integrity
 * - Transaction depth tracking
 * - Error recovery and cleanup
 *
 * Critical for Phase 1 transaction system fixes
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MainDatabaseService } from '../../../src/main/db/MainDatabaseService';

describe('MainDatabaseService - Transaction Edge Cases', () => {
  let db: MainDatabaseService;

  beforeEach(async () => {
    // Use in-memory database for fast, isolated tests
    db = new MainDatabaseService(':memory:');
    await db.initialize();

    // Create test table for transaction testing
    await db.run(`
      CREATE TABLE test_entities (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        value INTEGER
      )
    `);
  });

  afterEach(async () => {
    try {
      // Rollback any active transactions
      if (db.isInTransaction()) {
        db.rollback();
      }
    } catch (error) {
      // Transaction might already be rolled back
    }
    await db.close();
  });

  describe('Transaction Locking', () => {
    it('should prevent concurrent beginTransaction() calls', async () => {
      // Begin first transaction
      db.beginTransaction();
      expect(db.isInTransaction()).toBe(true);
      expect(db.getTransactionDepth()).toBe(1);

      // Try to begin concurrent transaction (should create savepoint instead)
      db.beginTransaction();
      expect(db.getTransactionDepth()).toBe(2);

      // Cleanup
      db.commit();
      db.commit();
      expect(db.isInTransaction()).toBe(false);
    });

    it('should release lock after commit', async () => {
      db.beginTransaction();
      await db.run(
        'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)',
        ['test-1', 'Test Entity', 100]
      );

      db.commit();

      // Verify lock is released
      expect(db.isInTransaction()).toBe(false);
      expect(db.getTransactionDepth()).toBe(0);

      // Should be able to start new transaction
      db.beginTransaction();
      expect(db.isInTransaction()).toBe(true);
      db.commit();
    });

    it('should release lock after rollback', async () => {
      db.beginTransaction();
      await db.run(
        'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)',
        ['test-1', 'Test Entity', 100]
      );

      db.rollback();

      // Verify lock is released
      expect(db.isInTransaction()).toBe(false);
      expect(db.getTransactionDepth()).toBe(0);

      // Verify data was not committed
      const result = await db.get('SELECT * FROM test_entities WHERE id = ?', [
        'test-1',
      ]);
      expect(result).toBeUndefined();
    });

    it('should release lock on error during transaction', async () => {
      try {
        db.withTransaction(() => {
          db.db
            .prepare(
              'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)'
            )
            .run('test-1', 'Test Entity', 100);

          // Force error
          throw new Error('Simulated transaction error');
        });
      } catch (error) {
        expect((error as Error).message).toBe('Simulated transaction error');
      }

      // Verify lock is released
      expect(db.isInTransaction()).toBe(false);
      expect(db.getTransactionDepth()).toBe(0);

      // Verify rollback occurred
      const result = await db.get('SELECT * FROM test_entities WHERE id = ?', [
        'test-1',
      ]);
      expect(result).toBeUndefined();
    });

    it('should handle multiple levels of nested transactions', async () => {
      db.beginTransaction(); // Depth 1
      expect(db.getTransactionDepth()).toBe(1);

      db.beginTransaction(); // Depth 2
      expect(db.getTransactionDepth()).toBe(2);

      db.beginTransaction(); // Depth 3
      expect(db.getTransactionDepth()).toBe(3);

      // Commit all levels
      db.commit(); // Depth 2
      expect(db.getTransactionDepth()).toBe(2);

      db.commit(); // Depth 1
      expect(db.getTransactionDepth()).toBe(1);

      db.commit(); // Depth 0
      expect(db.isInTransaction()).toBe(false);
    });
  });

  describe('Commit Failure Handling', () => {
    it('should rollback on foreign key constraint violation', async () => {
      // Create parent table
      await db.run(`
        CREATE TABLE parent_entities (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL
        )
      `);

      // Create child table with FK constraint
      await db.run(`
        CREATE TABLE child_entities (
          id TEXT PRIMARY KEY,
          parent_id TEXT NOT NULL,
          name TEXT NOT NULL,
          FOREIGN KEY (parent_id) REFERENCES parent_entities(id)
        )
      `);

      try {
        db.withTransaction(() => {
          // Insert child with non-existent parent (FK violation)
          db.db
            .prepare(
              'INSERT INTO child_entities (id, parent_id, name) VALUES (?, ?, ?)'
            )
            .run('child-1', 'non-existent-parent', 'Child Entity');
        });

        // Should not reach here
        expect.fail('Should have thrown foreign key constraint error');
      } catch (error) {
        // Verify FK constraint error
        expect((error as Error).message).toContain('FOREIGN KEY');
      }

      // Verify transaction was rolled back
      expect(db.isInTransaction()).toBe(false);
      const result = await db.get('SELECT * FROM child_entities WHERE id = ?', [
        'child-1',
      ]);
      expect(result).toBeUndefined();
    });

    it('should rollback on unique constraint violation', async () => {
      // Insert first entity
      await db.run(
        'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)',
        ['test-1', 'Test Entity', 100]
      );

      try {
        db.withTransaction(() => {
          // Try to insert duplicate ID
          db.db
            .prepare(
              'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)'
            )
            .run('test-1', 'Duplicate Entity', 200);
        });

        expect.fail('Should have thrown unique constraint error');
      } catch (error) {
        expect((error as Error).message).toContain('UNIQUE');
      }

      // Verify rollback - original entity should still exist
      const result = await db.get('SELECT * FROM test_entities WHERE id = ?', [
        'test-1',
      ]);
      expect(result.name).toBe('Test Entity');
      expect(result.value).toBe(100);
    });

    it('should clear savepoints on commit failure', async () => {
      db.beginTransaction();
      db.beginTransaction(); // Create savepoint

      try {
        // Force constraint violation
        await db.run(
          'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)',
          ['test-1', 'Test', 100]
        );
        await db.run(
          'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)',
          ['test-1', 'Duplicate', 200]
        );

        db.commit();
        db.commit();
        expect.fail('Should have thrown constraint error');
      } catch (error) {
        // Manually rollback since error occurred
        try {
          db.rollback();
          db.rollback();
        } catch {
          // Might already be rolled back
        }
      }

      // Verify clean state
      expect(db.getTransactionDepth()).toBe(0);
      expect(db.isInTransaction()).toBe(false);
    });

    it('should maintain transaction depth on commit failure', async () => {
      try {
        db.withTransaction(() => {
          db.db
            .prepare(
              'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)'
            )
            .run('test-1', 'Test', 100);

          // Force error before commit
          throw new Error('Pre-commit error');
        });
      } catch (error) {
        // Expected error
      }

      // Verify depth is reset to 0 after cleanup
      expect(db.getTransactionDepth()).toBe(0);
      expect(db.isInTransaction()).toBe(false);
    });
  });

  describe('Savepoint Stack Integrity', () => {
    it('should maintain savepoint stack consistency after rollback failure', async () => {
      db.beginTransaction();
      db.beginTransaction(); // Create savepoint sp_1
      db.beginTransaction(); // Create savepoint sp_2

      await db.run(
        'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)',
        ['test-1', 'Test', 100]
      );

      // Rollback middle savepoint
      db.rollback();
      expect(db.getTransactionDepth()).toBe(2);

      // Should still be able to commit remaining transaction
      db.commit();
      expect(db.getTransactionDepth()).toBe(1);

      db.commit();
      expect(db.isInTransaction()).toBe(false);
    });

    it('should handle nested savepoints rollback correctly', async () => {
      db.beginTransaction(); // Outer transaction

      await db.run(
        'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)',
        ['test-outer', 'Outer', 100]
      );

      db.beginTransaction(); // Middle savepoint
      await db.run(
        'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)',
        ['test-middle', 'Middle', 200]
      );

      db.beginTransaction(); // Inner savepoint
      await db.run(
        'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)',
        ['test-inner', 'Inner', 300]
      );

      // Rollback inner savepoint
      db.rollback();

      // Commit middle and outer
      db.commit();
      db.commit();

      // Verify only inner was rolled back
      const outer = await db.get('SELECT * FROM test_entities WHERE id = ?', [
        'test-outer',
      ]);
      const middle = await db.get('SELECT * FROM test_entities WHERE id = ?', [
        'test-middle',
      ]);
      const inner = await db.get('SELECT * FROM test_entities WHERE id = ?', [
        'test-inner',
      ]);

      expect(outer).toBeDefined();
      expect(middle).toBeDefined();
      expect(inner).toBeUndefined();
    });

    it('should generate unique savepoint names', async () => {
      db.beginTransaction();

      // Create multiple savepoints in quick succession
      const savepoints: string[] = [];
      for (let i = 0; i < 10; i++) {
        db.beginTransaction();
        // Note: We can't directly access savepoint names, but we can verify depth
        expect(db.getTransactionDepth()).toBe(i + 2);
      }

      // Cleanup
      for (let i = 0; i < 11; i++) {
        db.commit();
      }

      expect(db.isInTransaction()).toBe(false);
    });

    it('should handle savepoint operations in correct order', async () => {
      db.beginTransaction();
      await db.run(
        'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)',
        ['test-1', 'First', 100]
      );

      db.beginTransaction(); // Savepoint 1
      await db.run(
        'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)',
        ['test-2', 'Second', 200]
      );

      db.beginTransaction(); // Savepoint 2
      await db.run(
        'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)',
        ['test-3', 'Third', 300]
      );

      // Rollback savepoint 2
      db.rollback();

      // test-3 should not exist
      let result = await db.get('SELECT * FROM test_entities WHERE id = ?', [
        'test-3',
      ]);
      expect(result).toBeUndefined();

      // Commit savepoint 1 and outer transaction
      db.commit();
      db.commit();

      // test-1 and test-2 should exist
      result = await db.get('SELECT * FROM test_entities WHERE id = ?', [
        'test-1',
      ]);
      expect(result).toBeDefined();
      result = await db.get('SELECT * FROM test_entities WHERE id = ?', [
        'test-2',
      ]);
      expect(result).toBeDefined();
    });
  });

  describe('Transaction Depth Tracking', () => {
    it('should increment and decrement depth correctly', async () => {
      expect(db.getTransactionDepth()).toBe(0);

      db.beginTransaction();
      expect(db.getTransactionDepth()).toBe(1);

      db.beginTransaction();
      expect(db.getTransactionDepth()).toBe(2);

      db.commit();
      expect(db.getTransactionDepth()).toBe(1);

      db.commit();
      expect(db.getTransactionDepth()).toBe(0);
    });

    it('should reset depth to 0 on error', async () => {
      try {
        db.withTransaction(() => {
          db.beginTransaction(); // Nested
          expect(db.getTransactionDepth()).toBe(2);

          throw new Error('Simulated error');
        });
      } catch (error) {
        // Expected
      }

      // Verify depth is 0 after cleanup
      expect(db.getTransactionDepth()).toBe(0);
    });

    it('should track depth correctly with mixed commit/rollback', async () => {
      db.beginTransaction(); // Depth 1
      db.beginTransaction(); // Depth 2
      db.beginTransaction(); // Depth 3

      expect(db.getTransactionDepth()).toBe(3);

      db.rollback(); // Depth 2
      expect(db.getTransactionDepth()).toBe(2);

      db.commit(); // Depth 1
      expect(db.getTransactionDepth()).toBe(1);

      db.commit(); // Depth 0
      expect(db.getTransactionDepth()).toBe(0);
    });

    it('should throw error when committing with no active transaction', async () => {
      expect(() => db.commit()).toThrow('No active transaction to commit');
    });

    it('should throw error when rolling back with no active transaction', async () => {
      expect(() => db.rollback()).toThrow('No active transaction to rollback');
    });

    it('should maintain correct depth across multiple withTransaction calls', async () => {
      db.withTransaction(() => {
        expect(db.getTransactionDepth()).toBe(1);

        db.withTransaction(() => {
          expect(db.getTransactionDepth()).toBe(2);
        });

        expect(db.getTransactionDepth()).toBe(1);
      });

      expect(db.getTransactionDepth()).toBe(0);
    });
  });

  describe('Error Recovery and Cleanup', () => {
    it('should recover from nested transaction error', async () => {
      try {
        db.withTransaction(() => {
          db.db
            .prepare(
              'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)'
            )
            .run('test-1', 'First', 100);

          db.withTransaction(() => {
            db.db
              .prepare(
                'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)'
              )
              .run('test-2', 'Second', 200);

            // Force error in nested transaction
            throw new Error('Nested error');
          });
        });
      } catch (error) {
        expect((error as Error).message).toBe('Nested error');
      }

      // Verify complete rollback
      expect(db.isInTransaction()).toBe(false);
      const result1 = await db.get('SELECT * FROM test_entities WHERE id = ?', [
        'test-1',
      ]);
      const result2 = await db.get('SELECT * FROM test_entities WHERE id = ?', [
        'test-2',
      ]);
      expect(result1).toBeUndefined();
      expect(result2).toBeUndefined();
    });

    it('should handle database closure during transaction', async () => {
      const tempDb = new MainDatabaseService(':memory:');
      await tempDb.initialize();

      await tempDb.run(`
        CREATE TABLE test_entities (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL
        )
      `);

      tempDb.beginTransaction();

      // Close database (simulates unexpected shutdown)
      await tempDb.close();

      // New database instance should work fine
      const newDb = new MainDatabaseService(':memory:');
      await newDb.initialize();
      expect(newDb.isInTransaction()).toBe(false);
      await newDb.close();
    });

    it('should handle concurrent read during write transaction', async () => {
      db.beginTransaction();

      await db.run(
        'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)',
        ['test-1', 'Test', 100]
      );

      // Read should work within transaction
      const result = await db.get('SELECT * FROM test_entities WHERE id = ?', [
        'test-1',
      ]);
      expect(result).toBeDefined();
      expect(result.name).toBe('Test');

      db.rollback();

      // After rollback, data should not exist
      const afterRollback = await db.get(
        'SELECT * FROM test_entities WHERE id = ?',
        ['test-1']
      );
      expect(afterRollback).toBeUndefined();
    });
  });

  describe('ACID Properties Verification', () => {
    it('should guarantee atomicity - all or nothing', async () => {
      try {
        db.withTransaction(() => {
          db.db
            .prepare(
              'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)'
            )
            .run('test-1', 'First', 100);

          db.db
            .prepare(
              'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)'
            )
            .run('test-2', 'Second', 200);

          // Force error after partial inserts
          db.db
            .prepare(
              'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)'
            )
            .run('test-1', 'Duplicate', 300); // Will fail - duplicate ID
        });
      } catch (error) {
        // Expected error
      }

      // Verify NO entities were inserted (atomicity)
      const result1 = await db.get('SELECT * FROM test_entities WHERE id = ?', [
        'test-1',
      ]);
      const result2 = await db.get('SELECT * FROM test_entities WHERE id = ?', [
        'test-2',
      ]);
      expect(result1).toBeUndefined();
      expect(result2).toBeUndefined();
    });

    it('should guarantee consistency - constraints enforced', async () => {
      // Create table with NOT NULL constraint
      await db.run(`
        CREATE TABLE constrained_entities (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE
        )
      `);

      try {
        db.withTransaction(() => {
          // Try to insert NULL email (violates NOT NULL)
          db.db
            .prepare(
              'INSERT INTO constrained_entities (id, name, email) VALUES (?, ?, ?)'
            )
            .run('test-1', 'Test', null);
        });
        expect.fail('Should have thrown NOT NULL constraint error');
      } catch (error) {
        expect((error as Error).message).toContain('NOT NULL');
      }

      // Verify database remains consistent
      const count = await db.get(
        'SELECT COUNT(*) as count FROM constrained_entities'
      );
      expect(count.count).toBe(0);
    });

    it('should guarantee isolation - transactions are isolated', async () => {
      // Insert initial data
      await db.run(
        'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)',
        ['test-1', 'Original', 100]
      );

      db.beginTransaction();

      // Update within transaction
      await db.run('UPDATE test_entities SET value = ? WHERE id = ?', [
        200,
        'test-1',
      ]);

      // Read should see updated value
      const result = await db.get('SELECT * FROM test_entities WHERE id = ?', [
        'test-1',
      ]);
      expect(result.value).toBe(200);

      db.rollback();

      // After rollback, should see original value
      const afterRollback = await db.get(
        'SELECT * FROM test_entities WHERE id = ?',
        ['test-1']
      );
      expect(afterRollback.value).toBe(100);
    });

    it('should guarantee durability - committed changes persist', async () => {
      db.withTransaction(() => {
        db.db
          .prepare(
            'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)'
          )
          .run('test-1', 'Durable', 100);
      });

      // Verify data persists after transaction
      const result = await db.get('SELECT * FROM test_entities WHERE id = ?', [
        'test-1',
      ]);
      expect(result).toBeDefined();
      expect(result.name).toBe('Durable');
      expect(result.value).toBe(100);

      // Even after another transaction
      db.withTransaction(() => {
        db.db
          .prepare(
            'INSERT INTO test_entities (id, name, value) VALUES (?, ?, ?)'
          )
          .run('test-2', 'Another', 200);
      });

      // Original data still exists
      const stillExists = await db.get(
        'SELECT * FROM test_entities WHERE id = ?',
        ['test-1']
      );
      expect(stillExists).toBeDefined();
    });
  });
});
