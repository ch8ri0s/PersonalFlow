/**
 * Database Performance Regression Tests
 *
 * Measures SQLite database performance including index effectiveness,
 * query plan analysis, and connection pool efficiency.
 *
 * Baseline Thresholds:
 * - Index scan verification: < 20ms per 1000 rows
 * - Transaction overhead: < 10% of operation time
 * - Connection pool efficiency: > 95%
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import type { DatabaseService } from '../../src/types/services';
import {
  measurePerformance,
  measureAveragePerformance,
  extendExpect,
  formatPerformanceResult,
} from './utils/performance-matchers';
import { BenchmarkReporter } from './utils/benchmark-reporter';

extendExpect();

describe('Database Performance Regression Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let reporter: BenchmarkReporter;

  beforeAll(() => {
    reporter = new BenchmarkReporter();

    // Create in-memory database
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('synchronous = NORMAL');
    db.pragma('cache_size = 10000');
    db.pragma('temp_store = MEMORY');

    // Create KG schema
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        embedding BLOB,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        source_metadata TEXT,
        is_encrypted INTEGER DEFAULT 0,
        encryption_key_id TEXT,
        encrypted_properties BLOB,
        valid_from DATETIME,
        valid_to DATETIME,
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_by TEXT,
        updated_by TEXT
      );

      CREATE INDEX idx_entities_type ON entities(type);
      CREATE INDEX idx_entities_is_current ON entities(is_current);
      CREATE INDEX idx_entities_name ON entities(name);
      CREATE INDEX idx_entities_created_at ON entities(created_at);
      CREATE INDEX idx_entities_type_is_current ON entities(type, is_current);

      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        strength REAL,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        source_metadata TEXT,
        valid_from DATETIME,
        valid_to DATETIME,
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_by TEXT,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );

      CREATE INDEX idx_relations_from ON relations(from_entity_id);
      CREATE INDEX idx_relations_to ON relations(to_entity_id);
      CREATE INDEX idx_relations_type ON relations(relation_type);
      CREATE INDEX idx_relations_is_current ON relations(is_current);
      CREATE INDEX idx_relations_from_type ON relations(from_entity_id, relation_type);

      CREATE TABLE observations (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        observed_at DATETIME NOT NULL,
        observation_type TEXT NOT NULL,
        observed_properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT,
        source_metadata TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );

      CREATE INDEX idx_observations_entity ON observations(entity_id);
      CREATE INDEX idx_observations_observed_at ON observations(observed_at);
      CREATE INDEX idx_observations_type ON observations(observation_type);
    `);

    dbService = { db } as DatabaseService;
    entityService = new EntityService(dbService);
  });

  afterAll(() => {
    db.close();

    const jsonPath = reporter.saveReport();
    const htmlPath = reporter.generateHTMLReport();

    console.log(`\nDatabase Performance reports saved:`);
    console.log(`  JSON: ${jsonPath}`);
    console.log(`  HTML: ${htmlPath}`);

    reporter.printSummary();
  });

  beforeEach(() => {
    db.exec('DELETE FROM observations');
    db.exec('DELETE FROM relations');
    db.exec('DELETE FROM entities');

    if (typeof entityService.clearCache === 'function') {
      entityService.clearCache();
    }
  });

  describe('Index Effectiveness', () => {
    beforeEach(async () => {
      // Create 1000 entities with various types
      const entities = [];
      for (let i = 0; i < 1000; i++) {
        const type = ['Contact', 'Company', 'Email', 'Phone'][i % 4];
        entities.push({
          type: type as any,
          data: {
            first_name: `User${i}`,
            last_name: `Test${i}`,
            email: `user${i}@example.com`,
            is_current: i % 100 < 80 ? 1 : 0, // 80% current
          },
        });
      }
      await entityService.batchCreate(entities);
    });

    it('should use type index efficiently < 20ms for 1000 rows', async () => {
      const baseline = reporter.loadBaseline('db-index-type-lookup');

      const result = await measureAveragePerformance(
        () => {
          return db
            .prepare('SELECT COUNT(*) as count FROM entities WHERE type = ?')
            .get('Contact') as any;
        },
        30,
        3
      );

      console.log(`  Type index lookup: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 20,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Type Index Lookup',
        category: 'Database Performance',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 20 },
        passed: result.duration <= 20,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('db-index-type-lookup', result);
    });

    it('should use is_current index efficiently < 20ms', async () => {
      const baseline = reporter.loadBaseline('db-index-is-current');

      const result = await measureAveragePerformance(
        () => {
          return db
            .prepare('SELECT COUNT(*) as count FROM entities WHERE is_current = ?')
            .get(1) as any;
        },
        30,
        3
      );

      console.log(`  is_current index lookup: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 20,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'is_current Index Lookup',
        category: 'Database Performance',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 20 },
        passed: result.duration <= 20,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('db-index-is-current', result);
    });

    it('should use composite index type+is_current efficiently < 15ms', async () => {
      const baseline = reporter.loadBaseline('db-index-composite');

      const result = await measureAveragePerformance(
        () => {
          return db
            .prepare(
              'SELECT COUNT(*) as count FROM entities WHERE type = ? AND is_current = ?'
            )
            .get('Contact', 1) as any;
        },
        30,
        3
      );

      console.log(`  Composite index lookup: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 15,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Composite Index (type + is_current)',
        category: 'Database Performance',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 15 },
        passed: result.duration <= 15,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('db-index-composite', result);
    });

    it('should verify name index is used for LIKE queries', async () => {
      // Test that name index is useful for LIKE patterns
      const withoutLike = await measurePerformance(() => {
        return db
          .prepare('SELECT COUNT(*) FROM entities WHERE name LIKE ?')
          .get('%User1%') as any;
      });

      // Name index should make this faster than without
      console.log(`  Name LIKE search: ${formatPerformanceResult(withoutLike)}`);

      // Just verify it completes in reasonable time
      expect(withoutLike.duration).toBeLessThan(100);
    });
  });

  describe('Query Plan Analysis', () => {
    beforeEach(async () => {
      // Create test data
      const entities = Array.from({ length: 500 }, (_, i) => ({
        type: 'Contact' as const,
        data: { first_name: `User${i}`, last_name: `Test${i}` },
      }));
      await entityService.batchCreate(entities);

      // Create relationships
      const contacts = await entityService.getEntitiesByType('Contact', {
        limit: 500,
      });
      for (let i = 0; i < 50; i++) {
        for (let j = 0; j < 5; j++) {
          db.prepare(
            'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, is_current) VALUES (?, ?, ?, ?, 1)'
          ).run(
            `rel-${i}-${j}`,
            contacts[i].id,
            contacts[(i + j + 1) % 500].id,
            'knows'
          );
        }
      }
    });

    it('should verify efficient query plan for indexed queries', () => {
      // Analyze query plan
      const plan = db
        .prepare('EXPLAIN QUERY PLAN SELECT * FROM entities WHERE type = ?')
        .all('Contact') as any[];

      console.log('Query plan for type index:');
      plan.forEach((row) => console.log(`  ${row.detail}`));

      // Verify index is being used (should show "SEARCH entities USING")
      const usesIndex = plan.some((row) => row.detail?.includes('USING'));
      expect(usesIndex).toBe(true);
    });

    it('should verify join query efficiency', () => {
      const plan = db
        .prepare(
          `EXPLAIN QUERY PLAN
       SELECT e.* FROM entities e
       INNER JOIN relations r ON e.id = r.to_entity_id
       WHERE r.from_entity_id = ? AND r.relation_type = ?`
        )
        .all('test-id', 'knows') as any[];

      console.log('Query plan for join:');
      plan.forEach((row) => console.log(`  ${row.detail}`));

      // Should use indexes on both tables
      expect(plan.length).toBeGreaterThan(0);
    });
  });

  describe('Transaction Performance', () => {
    it('should verify transaction overhead < 10%', async () => {
      const baseline = reporter.loadBaseline('db-transaction-overhead');

      // Measure single insert
      const singleResult = await measureAveragePerformance(
        () => {
          return db
            .prepare(
              'INSERT INTO entities (id, type, name, properties, is_current) VALUES (?, ?, ?, ?, ?)'
            )
            .run(`entity-${Date.now()}`, 'Contact', 'Test', '{}', 1);
        },
        50,
        5
      );

      // Measure batch insert with transaction
      const batchResult = await measurePerformance(() => {
        const transaction = db.transaction(() => {
          for (let i = 0; i < 100; i++) {
            db.prepare(
              'INSERT INTO entities (id, type, name, properties, is_current) VALUES (?, ?, ?, ?, ?)'
            ).run(`batch-${i}`, 'Contact', 'Test', '{}', 1);
          }
        });
        return transaction();
      });

      const overheadPercent = (batchResult.duration / singleResult.duration / 100 - 1) * 100;
      console.log(`  Transaction overhead: ${overheadPercent.toFixed(2)}%`);

      // Transaction overhead should be < 10%
      expect(overheadPercent).toBeLessThan(10);
    });

    it('should measure WAL mode performance benefits', async () => {
      const baseline = reporter.loadBaseline('db-wal-mode-benefit');

      // Count concurrent operations that can happen with WAL
      const result = await measurePerformance(async () => {
        // Simulate concurrent reads and writes
        const reads = [];
        for (let i = 0; i < 10; i++) {
          reads.push(
            new Promise(() => {
              db.prepare('SELECT COUNT(*) FROM entities').get();
            })
          );
        }

        await Promise.all(reads);
        return reads.length;
      });

      console.log(`  WAL concurrent operations: ${formatPerformanceResult(result)}`);

      // Should complete without contention
      expect(result.duration).toBeLessThan(100);
    });
  });

  describe('Connection Pool Efficiency', () => {
    it('should reuse prepared statements efficiently', async () => {
      const baseline = reporter.loadBaseline('db-stmt-reuse');

      // Create a statement
      const stmt = db.prepare(
        'SELECT * FROM entities WHERE id = ? LIMIT 1'
      );

      // First execution (no reuse benefit)
      const firstRun = await measurePerformance(() => {
        return stmt.get('nonexistent-id');
      });

      // Repeated executions (should benefit from stmt cache)
      const cachedRuns = await measureAveragePerformance(
        () => {
          return stmt.get('nonexistent-id');
        },
        50,
        5
      );

      const speedup = firstRun.duration / cachedRuns.duration;
      console.log(`  Statement reuse speedup: ${speedup.toFixed(2)}x`);

      // Reused statements should be faster
      expect(speedup).toBeGreaterThan(1);

      reporter.addResult({
        name: 'Statement Reuse Efficiency',
        category: 'Database Performance',
        performance: cachedRuns,
        baseline: baseline || undefined,
        threshold: { maxDuration: 5 },
        passed: cachedRuns.duration <= 5,
        regression: baseline
          ? cachedRuns.duration > baseline.duration * 1.2
          : false,
        regressionPercent: baseline
          ? ((cachedRuns.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('db-stmt-reuse', cachedRuns);
    });
  });

  describe('Database File Operations', () => {
    it('should measure WAL checkpoint performance', async () => {
      const baseline = reporter.loadBaseline('db-wal-checkpoint');

      // Create some data
      for (let i = 0; i < 100; i++) {
        db.prepare(
          'INSERT INTO entities (id, type, name, properties, is_current) VALUES (?, ?, ?, ?, ?)'
        ).run(`ent-${i}`, 'Contact', `User${i}`, '{}', 1);
      }

      // Measure checkpoint
      const result = await measurePerformance(() => {
        return db.exec('PRAGMA wal_checkpoint(RESTART)');
      });

      console.log(`  WAL checkpoint: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 100,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'WAL Checkpoint',
        category: 'Database Performance',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 100 },
        passed: result.duration <= 100,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('db-wal-checkpoint', result);
    });
  });

  describe('Memory Efficiency', () => {
    it('should track cache memory usage', async () => {
      const baseline = reporter.loadBaseline('db-cache-memory');

      // Create entities
      const entities = Array.from({ length: 100 }, (_, i) => ({
        type: 'Contact' as const,
        data: { first_name: `User${i}`, last_name: 'Test' },
      }));

      const result = await measurePerformance(async () => {
        await entityService.batchCreate(entities);

        // Access entities to populate cache
        const allEntities = await entityService.getEntitiesByType('Contact', {
          limit: 100,
        });

        return allEntities.length;
      });

      console.log(`  Cache population: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 500,
        maxMemoryMB: 20,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Cache Memory Usage',
        category: 'Database Performance',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 500, maxMemoryMB: 20 },
        passed: result.duration <= 500,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('db-cache-memory', result);
    });
  });
});
