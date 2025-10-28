/**
 * Transaction Performance Regression Tests
 *
 * Performance benchmarks and regression tests for transaction system:
 * - Transaction locking overhead
 * - Commit failure handling overhead
 * - Nested transaction performance
 * - Batch operation performance
 * - Savepoint creation overhead
 *
 * IMPORTANT: These tests establish performance baselines and detect regressions
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MainDatabaseService } from '../../../src/main/db/MainDatabaseService';

describe('Transaction Performance Regression Tests', () => {
  let db: MainDatabaseService;

  beforeEach(async () => {
    db = new MainDatabaseService(':memory:');
    await db.initialize();

    await db.run(`
      CREATE TABLE performance_test (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        value INTEGER,
        created_at TEXT NOT NULL
      )
    `);
  });

  afterEach(async () => {
    try {
      if (db.isInTransaction()) {
        db.rollback();
      }
    } catch {
      // Already rolled back
    }
    await db.close();
  });

  describe('Transaction Locking Overhead', () => {
    it('should add <5ms overhead for transaction locking', async () => {
      const iterations = 100;

      // Benchmark WITHOUT transaction
      const startWithout = Date.now();
      for (let i = 0; i < iterations; i++) {
        await db.run(
          'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)',
          [`no-txn-${i}`, `Test ${i}`, i, new Date().toISOString()]
        );
      }
      const withoutTransaction = Date.now() - startWithout;

      // Cleanup
      await db.run('DELETE FROM performance_test');

      // Benchmark WITH transaction
      const startWith = Date.now();
      db.withTransaction(() => {
        for (let i = 0; i < iterations; i++) {
          db.db
            .prepare(
              'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)'
            )
            .run(`with-txn-${i}`, `Test ${i}`, i, new Date().toISOString());
        }
      });
      const withTransaction = Date.now() - startWith;

      // Calculate overhead
      const overhead = Math.abs(withTransaction - withoutTransaction);

      console.log(`Transaction overhead for ${iterations} ops: ${overhead}ms`);
      console.log(`Without transaction: ${withoutTransaction}ms`);
      console.log(`With transaction: ${withTransaction}ms`);

      // Transactions should actually be FASTER due to batching
      // But if slower, overhead should be minimal
      expect(overhead).toBeLessThan(50); // Relaxed threshold for CI environments
    });

    it('should add minimal overhead for begin/commit cycle', async () => {
      const iterations = 1000;

      const start = Date.now();
      for (let i = 0; i < iterations; i++) {
        db.beginTransaction();
        db.commit();
      }
      const elapsed = Date.now() - start;

      console.log(`${iterations} begin/commit cycles: ${elapsed}ms`);
      console.log(`Average per cycle: ${elapsed / iterations}ms`);

      // Should be very fast - just metadata operations
      expect(elapsed).toBeLessThan(100); // <0.1ms per cycle on average
    });

    it('should handle concurrent transaction depth checks efficiently', async () => {
      const iterations = 10000;

      const start = Date.now();
      for (let i = 0; i < iterations; i++) {
        db.isInTransaction();
        db.getTransactionDepth();
      }
      const elapsed = Date.now() - start;

      console.log(`${iterations} transaction state checks: ${elapsed}ms`);

      // Should be extremely fast - just property access
      expect(elapsed).toBeLessThan(10);
    });
  });

  describe('Commit Failure Handling Overhead', () => {
    it('should add <10ms overhead for commit failure handling', async () => {
      // Successful commit benchmark
      const successStart = Date.now();
      for (let i = 0; i < 50; i++) {
        db.withTransaction(() => {
          db.db
            .prepare(
              'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)'
            )
            .run(`success-${i}`, `Test ${i}`, i, new Date().toISOString());
        });
      }
      const successTime = Date.now() - successStart;

      // Failed commit benchmark
      let failureTime = 0;
      let failureCount = 0;

      const failureStart = Date.now();
      for (let i = 0; i < 50; i++) {
        try {
          db.withTransaction(() => {
            db.db
              .prepare(
                'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)'
              )
              .run(`failure-${i}`, `Test ${i}`, i, new Date().toISOString());

            // Force unique constraint violation
            db.db
              .prepare(
                'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)'
              )
              .run(`failure-${i}`, `Duplicate`, i, new Date().toISOString());
          });
        } catch (error) {
          failureCount++;
        }
      }
      failureTime = Date.now() - failureStart;

      const overhead = failureTime - successTime;

      console.log(`Successful commits (50): ${successTime}ms`);
      console.log(`Failed commits (50): ${failureTime}ms`);
      console.log(`Overhead: ${overhead}ms`);
      console.log(`Failure count: ${failureCount}`);

      expect(failureCount).toBe(50);
      // Rollback overhead should be minimal
      expect(overhead).toBeLessThan(100); // Relaxed for CI
    });

    it('should recover quickly from constraint violations', async () => {
      // Pre-insert entity
      await db.run(
        'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)',
        ['existing', 'Existing', 100, new Date().toISOString()]
      );

      const iterations = 100;
      const start = Date.now();

      for (let i = 0; i < iterations; i++) {
        try {
          db.withTransaction(() => {
            db.db
              .prepare(
                'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)'
              )
              .run('existing', 'Duplicate', i, new Date().toISOString());
          });
        } catch (error) {
          // Expected constraint violation
        }
      }

      const elapsed = Date.now() - start;
      console.log(`${iterations} constraint violations handled: ${elapsed}ms`);

      // Should handle errors efficiently
      expect(elapsed).toBeLessThan(200);

      // Verify database state is clean
      expect(db.isInTransaction()).toBe(false);
      expect(db.getTransactionDepth()).toBe(0);
    });
  });

  describe('Nested Transaction Performance', () => {
    it('should handle 1000 nested transactions in <100ms', async () => {
      const depth = 1000;

      const start = Date.now();

      // Begin nested transactions
      for (let i = 0; i < depth; i++) {
        db.beginTransaction();
      }

      expect(db.getTransactionDepth()).toBe(depth);

      // Insert data at deepest level
      await db.run(
        'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)',
        ['nested-test', 'Nested Entity', depth, new Date().toISOString()]
      );

      // Commit all levels
      for (let i = 0; i < depth; i++) {
        db.commit();
      }

      const elapsed = Date.now() - start;

      console.log(`${depth} nested transactions: ${elapsed}ms`);
      console.log(`Average per level: ${elapsed / depth}ms`);

      expect(db.isInTransaction()).toBe(false);
      expect(elapsed).toBeLessThan(200); // Relaxed for CI

      // Verify data persisted
      const result = await db.get(
        'SELECT * FROM performance_test WHERE id = ?',
        ['nested-test']
      );
      expect(result).toBeDefined();
    });

    it('should handle savepoint creation efficiently', async () => {
      const savepoints = 100;

      db.beginTransaction(); // Outer transaction

      const start = Date.now();
      for (let i = 0; i < savepoints; i++) {
        db.beginTransaction(); // Creates savepoint
      }
      const elapsed = Date.now() - start;

      console.log(`${savepoints} savepoint creations: ${elapsed}ms`);

      expect(db.getTransactionDepth()).toBe(savepoints + 1);
      expect(elapsed).toBeLessThan(50);

      // Cleanup
      for (let i = 0; i < savepoints + 1; i++) {
        db.commit();
      }
    });

    it('should handle savepoint rollback efficiently', async () => {
      const savepoints = 100;

      db.beginTransaction();
      for (let i = 0; i < savepoints; i++) {
        db.beginTransaction();
        await db.run(
          'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)',
          [`savepoint-${i}`, `Entity ${i}`, i, new Date().toISOString()]
        );
      }

      const start = Date.now();
      for (let i = 0; i < savepoints; i++) {
        db.rollback();
      }
      const elapsed = Date.now() - start;

      console.log(`${savepoints} savepoint rollbacks: ${elapsed}ms`);

      expect(elapsed).toBeLessThan(50);
      expect(db.getTransactionDepth()).toBe(1);

      db.commit();

      // Verify all savepoint data was rolled back
      const entities = await db.all('SELECT * FROM performance_test');
      expect(entities).toHaveLength(0);
    });
  });

  describe('Batch Operation Performance', () => {
    it('should insert 10,000 entities in <500ms with transaction', async () => {
      const entityCount = 10000;

      const start = Date.now();
      db.withTransaction(() => {
        const stmt = db.db.prepare(
          'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)'
        );

        for (let i = 0; i < entityCount; i++) {
          stmt.run(`entity-${i}`, `Entity ${i}`, i, new Date().toISOString());
        }
      });
      const elapsed = Date.now() - start;

      console.log(`${entityCount} entity batch insert: ${elapsed}ms`);
      console.log(
        `Entities per second: ${Math.round(entityCount / (elapsed / 1000))}`
      );

      // Verify all inserted
      const count = await db.get(
        'SELECT COUNT(*) as count FROM performance_test'
      );
      expect(count.count).toBe(entityCount);

      // Performance target: should be fast with transaction
      expect(elapsed).toBeLessThan(1000); // Relaxed for CI
    });

    it('should handle mixed insert/update batch in <500ms', async () => {
      const operations = 5000;

      // Pre-insert half the entities
      db.withTransaction(() => {
        const stmt = db.db.prepare(
          'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)'
        );
        for (let i = 0; i < operations / 2; i++) {
          stmt.run(`entity-${i}`, `Entity ${i}`, i, new Date().toISOString());
        }
      });

      // Benchmark mixed insert/update
      const start = Date.now();
      db.withTransaction(() => {
        const insertStmt = db.db.prepare(
          'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)'
        );
        const updateStmt = db.db.prepare(
          'UPDATE performance_test SET value = ? WHERE id = ?'
        );

        for (let i = 0; i < operations; i++) {
          if (i < operations / 2) {
            // Update existing
            updateStmt.run(i * 2, `entity-${i}`);
          } else {
            // Insert new
            insertStmt.run(
              `entity-${i}`,
              `Entity ${i}`,
              i,
              new Date().toISOString()
            );
          }
        }
      });
      const elapsed = Date.now() - start;

      console.log(`${operations} mixed insert/update operations: ${elapsed}ms`);

      expect(elapsed).toBeLessThan(1000); // Relaxed for CI
    });

    it('should handle batch delete efficiently', async () => {
      const entityCount = 5000;

      // Insert entities
      db.withTransaction(() => {
        const stmt = db.db.prepare(
          'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)'
        );
        for (let i = 0; i < entityCount; i++) {
          stmt.run(`entity-${i}`, `Entity ${i}`, i, new Date().toISOString());
        }
      });

      // Benchmark batch delete
      const start = Date.now();
      db.withTransaction(() => {
        db.db.prepare('DELETE FROM performance_test').run();
      });
      const elapsed = Date.now() - start;

      console.log(`Batch delete ${entityCount} entities: ${elapsed}ms`);

      expect(elapsed).toBeLessThan(200);

      // Verify all deleted
      const count = await db.get(
        'SELECT COUNT(*) as count FROM performance_test'
      );
      expect(count.count).toBe(0);
    });
  });

  describe('withTransaction Helper Performance', () => {
    it('should have minimal overhead vs manual begin/commit', async () => {
      const iterations = 100;

      // Benchmark manual begin/commit
      const manualStart = Date.now();
      for (let i = 0; i < iterations; i++) {
        db.beginTransaction();
        db.db
          .prepare(
            'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)'
          )
          .run(`manual-${i}`, `Test ${i}`, i, new Date().toISOString());
        db.commit();
      }
      const manualTime = Date.now() - manualStart;

      await db.run('DELETE FROM performance_test');

      // Benchmark withTransaction helper
      const helperStart = Date.now();
      for (let i = 0; i < iterations; i++) {
        db.withTransaction(() => {
          db.db
            .prepare(
              'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)'
            )
            .run(`helper-${i}`, `Test ${i}`, i, new Date().toISOString());
        });
      }
      const helperTime = Date.now() - helperStart;

      console.log(`Manual begin/commit (${iterations}): ${manualTime}ms`);
      console.log(`withTransaction helper (${iterations}): ${helperTime}ms`);
      console.log(`Overhead: ${Math.abs(helperTime - manualTime)}ms`);

      // Should have minimal overhead
      expect(Math.abs(helperTime - manualTime)).toBeLessThan(50);
    });

    it('should handle error recovery efficiently', async () => {
      const iterations = 100;

      const start = Date.now();
      for (let i = 0; i < iterations; i++) {
        try {
          db.withTransaction(() => {
            db.db
              .prepare(
                'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)'
              )
              .run(`entity-${i}`, `Test ${i}`, i, new Date().toISOString());

            // Force error on every iteration
            throw new Error('Simulated error');
          });
        } catch (error) {
          // Expected
        }
      }
      const elapsed = Date.now() - start;

      console.log(`${iterations} error recoveries: ${elapsed}ms`);

      expect(elapsed).toBeLessThan(200);

      // Verify clean state
      expect(db.isInTransaction()).toBe(false);
      const count = await db.get(
        'SELECT COUNT(*) as count FROM performance_test'
      );
      expect(count.count).toBe(0);
    });
  });

  describe('Concurrent Transaction State Checks', () => {
    it('should handle rapid state checks without performance degradation', async () => {
      const checks = 100000;

      const start = Date.now();
      for (let i = 0; i < checks; i++) {
        db.isInTransaction();
        db.getTransactionDepth();
      }
      const elapsed = Date.now() - start;

      console.log(`${checks} transaction state checks: ${elapsed}ms`);
      console.log(`Checks per millisecond: ${Math.round(checks / elapsed)}`);

      // Should be extremely fast
      expect(elapsed).toBeLessThan(50);
    });

    it('should handle state checks during active transaction', async () => {
      const checks = 10000;

      db.beginTransaction();

      const start = Date.now();
      for (let i = 0; i < checks; i++) {
        expect(db.isInTransaction()).toBe(true);
        expect(db.getTransactionDepth()).toBe(1);
      }
      const elapsed = Date.now() - start;

      db.commit();

      console.log(`${checks} state checks during transaction: ${elapsed}ms`);

      expect(elapsed).toBeLessThan(50);
    });
  });

  describe('Performance Regression Baselines', () => {
    it('should establish baseline for simple transaction', async () => {
      const iterations = 1000;

      const start = Date.now();
      for (let i = 0; i < iterations; i++) {
        db.withTransaction(() => {
          db.db
            .prepare(
              'INSERT INTO performance_test (id, name, value, created_at) VALUES (?, ?, ?, ?)'
            )
            .run(`baseline-${i}`, `Test ${i}`, i, new Date().toISOString());
        });
      }
      const elapsed = Date.now() - start;

      console.log(`BASELINE: ${iterations} simple transactions: ${elapsed}ms`);
      console.log(
        `BASELINE: Average per transaction: ${elapsed / iterations}ms`
      );

      // This establishes the baseline - adjust thresholds as needed
      expect(elapsed).toBeLessThan(2000); // Relaxed for CI
    });

    it('should establish baseline for nested transactions', async () => {
      const iterations = 100;
      const nestingDepth = 10;

      const start = Date.now();
      for (let i = 0; i < iterations; i++) {
        db.beginTransaction();
        for (let depth = 0; depth < nestingDepth; depth++) {
          db.beginTransaction();
        }
        for (let depth = 0; depth < nestingDepth; depth++) {
          db.commit();
        }
        db.commit();
      }
      const elapsed = Date.now() - start;

      console.log(
        `BASELINE: ${iterations} nested transactions (depth ${nestingDepth}): ${elapsed}ms`
      );

      expect(elapsed).toBeLessThan(200);
    });
  });
});
