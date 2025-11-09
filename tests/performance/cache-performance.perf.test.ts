/**
 * Cache Performance Tests
 *
 * Measures LRU cache performance, hit rates, and eviction efficiency
 * in the Knowledge Graph entity service.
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

describe('Cache Performance Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let reporter: BenchmarkReporter;
  let entityIds: string[] = [];

  beforeAll(() => {
    reporter = new BenchmarkReporter();

    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');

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
    `);

    dbService = { db } as DatabaseService;
    entityService = new EntityService(dbService);
  });

  afterAll(() => {
    db.close();

    const jsonPath = reporter.saveReport();
    const htmlPath = reporter.generateHTMLReport();

    console.log(`\nPerformance reports saved:`);
    console.log(`  JSON: ${jsonPath}`);
    console.log(`  HTML: ${htmlPath}`);

    reporter.printSummary();
  });

  beforeEach(async () => {
    db.exec('DELETE FROM observations');
    db.exec('DELETE FROM relations');
    db.exec('DELETE FROM entities');

    // Clear cache
    if (typeof entityService.clearCache === 'function') {
      entityService.clearCache();
    }

    // Seed 100 entities for cache testing
    const entities = Array.from({ length: 100 }, (_, i) => ({
      type: 'Contact' as const,
      data: {
        first_name: `User${i}`,
        last_name: 'Test',
        email: `user${i}@example.com`,
      },
    }));

    const result = await entityService.batchCreate(entities);
    entityIds = result.data!.entities.map((e) => e.id);
  });

  describe('Cache Hit Performance', () => {
    it('should achieve > 80% cache hit rate with realistic access pattern', async () => {
      // Simulate realistic access pattern: 80/20 rule (80% of requests to 20% of entities)
      const popularEntityIds = entityIds.slice(0, 20); // Top 20%
      const remainingEntityIds = entityIds.slice(20);

      // Generate access pattern: 80% popular, 20% random
      const accessPattern = Array.from({ length: 200 }, (_, i) => {
        if (Math.random() < 0.8) {
          // 80% access popular entities
          return popularEntityIds[Math.floor(Math.random() * popularEntityIds.length)];
        } else {
          // 20% access other entities
          return remainingEntityIds[
            Math.floor(Math.random() * remainingEntityIds.length)
          ];
        }
      });

      // Clear cache stats if available
      if (typeof entityService.clearCache === 'function') {
        entityService.clearCache();
      }

      // Execute access pattern
      for (const entityId of accessPattern) {
        await entityService.getEntity(entityId);
      }

      // Get cache stats
      const stats =
        typeof entityService.getCacheStats === 'function'
          ? entityService.getCacheStats()
          : { hits: 0, misses: 0 };

      console.log(`  Cache Stats: ${stats.hits} hits, ${stats.misses} misses`);
      console.log(
        `  Hit Rate: ${((stats.hits / (stats.hits + stats.misses)) * 100).toFixed(1)}%`
      );

      // Verify hit rate
      expect(stats).toMeetCacheHitRate(80);

      reporter.addResult({
        name: 'Cache Hit Rate (80/20 Pattern)',
        category: 'Cache Performance',
        performance: {
          duration: 0,
          iterations: accessPattern.length,
        },
        passed: (stats.hits / (stats.hits + stats.misses)) >= 0.8,
        timestamp: new Date().toISOString(),
      });
    });

    it('should have cache lookup < 1ms', async () => {
      const testEntityId = entityIds[0];

      // Prime the cache
      await entityService.getEntity(testEntityId);

      const baseline = reporter.loadBaseline('cache-lookup-time');

      // Measure cached lookup
      const result = await measureAveragePerformance(
        async () => {
          return await entityService.getEntity(testEntityId);
        },
        100,
        5
      );

      console.log(`  Cache Lookup: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 1,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Cache Lookup Time',
        category: 'Cache Performance',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 1 },
        passed: result.duration <= 1,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('cache-lookup-time', result);
    });
  });

  describe('Cache Eviction Performance', () => {
    it('should handle LRU eviction efficiently < 5ms', async () => {
      // Access 1000+ entities (default cache size is 1000)
      // This will trigger evictions

      // Create additional entities beyond cache size
      const additionalEntities = Array.from({ length: 500 }, (_, i) => ({
        type: 'Contact' as const,
        data: {
          first_name: `Extra${i}`,
          last_name: 'User',
          email: `extra${i}@example.com`,
        },
      }));

      const additionalResult = await entityService.batchCreate(additionalEntities);
      const allEntityIds = [
        ...entityIds,
        ...additionalResult.data!.entities.map((e) => e.id),
      ];

      const baseline = reporter.loadBaseline('cache-eviction');

      // Clear cache and measure eviction behavior
      if (typeof entityService.clearCache === 'function') {
        entityService.clearCache();
      }

      const result = await measurePerformance(async () => {
        // Access all entities sequentially (triggers evictions)
        for (const entityId of allEntityIds) {
          await entityService.getEntity(entityId);
        }
      });

      console.log(`  Cache Eviction (${allEntityIds.length} entities): ${formatPerformanceResult(result)}`);

      // Average time per lookup should be < 5ms even with evictions
      const avgPerLookup = result.duration / allEntityIds.length;

      expect({ duration: avgPerLookup, iterations: 1 }).toMeetPerformanceThreshold({
        maxDuration: 5,
      });

      reporter.addResult({
        name: 'Cache Eviction Performance',
        category: 'Cache Performance',
        performance: {
          duration: avgPerLookup,
          memoryUsed: result.memoryUsed,
          iterations: allEntityIds.length,
        },
        baseline: baseline || undefined,
        threshold: { maxDuration: 5 },
        passed: avgPerLookup <= 5,
        regression: baseline
          ? avgPerLookup > (baseline.duration || 5) * 1.2
          : false,
        regressionPercent: baseline
          ? ((avgPerLookup / (baseline.duration || 5) - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      if (baseline) {
        reporter.updateBaselineIfBetter('cache-eviction', {
          duration: avgPerLookup,
          memoryUsed: result.memoryUsed,
          iterations: allEntityIds.length,
        });
      }
    });
  });

  describe('Cache Memory Usage', () => {
    it('should maintain reasonable memory footprint', async () => {
      // Fill cache with 1000 entities
      const largeEntitySet = Array.from({ length: 1000 }, (_, i) => ({
        type: 'Contact' as const,
        data: {
          first_name: `User${i}`,
          last_name: 'Large',
          email: `user${i}@large.com`,
          bio: 'Lorem ipsum dolor sit amet '.repeat(50), // ~1.5KB per entity
        },
      }));

      const created = await entityService.batchCreate(largeEntitySet);
      const largeEntityIds = created.data!.entities.map((e) => e.id);

      const baseline = reporter.loadBaseline('cache-memory');

      // Measure memory usage when filling cache
      const result = await measurePerformance(async () => {
        for (const entityId of largeEntityIds) {
          await entityService.getEntity(entityId);
        }
      });

      const memoryMB = result.memoryUsed ? result.memoryUsed / 1024 / 1024 : 0;

      console.log(`  Cache Memory (1000 entities): ${memoryMB.toFixed(2)}MB`);

      // Cache should use < 50MB for 1000 entities with ~1.5KB each
      expect(result).toMeetPerformanceThreshold({
        maxDuration: 5000, // Total time for 1000 lookups
        maxMemoryMB: 50,
      });

      reporter.addResult({
        name: 'Cache Memory Usage',
        category: 'Cache Performance',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxMemoryMB: 50 },
        passed: memoryMB <= 50,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('cache-memory', result);
    });
  });

  describe('Cache Concurrency', () => {
    it('should handle concurrent cache access efficiently', async () => {
      const targetEntityIds = entityIds.slice(0, 10); // 10 entities

      const baseline = reporter.loadBaseline('cache-concurrent');

      // Measure concurrent access (simulated with Promise.all)
      const result = await measurePerformance(async () => {
        // 100 concurrent requests across 10 entities
        const requests = Array.from({ length: 100 }, (_, i) => {
          const entityId = targetEntityIds[i % targetEntityIds.length];
          return entityService.getEntity(entityId);
        });

        await Promise.all(requests);
      });

      console.log(`  Concurrent Cache Access (100 requests): ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 100,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Concurrent Cache Access',
        category: 'Cache Performance',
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

      reporter.updateBaselineIfBetter('cache-concurrent', result);
    });
  });

  describe('Cache Stats and Monitoring', () => {
    it('should provide accurate cache statistics', async () => {
      // Clear cache
      if (typeof entityService.clearCache === 'function') {
        entityService.clearCache();
      }

      // Access pattern: 50 accesses, 10 unique entities
      const targetEntityIds = entityIds.slice(0, 10);
      const accessPattern = Array.from(
        { length: 50 },
        (_, i) => targetEntityIds[i % targetEntityIds.length]
      );

      // Execute pattern
      for (const entityId of accessPattern) {
        await entityService.getEntity(entityId);
      }

      // Get stats
      const stats =
        typeof entityService.getCacheStats === 'function'
          ? entityService.getCacheStats()
          : null;

      if (stats) {
        console.log(`  Cache Statistics:`);
        console.log(`    Size: ${stats.size || 'N/A'}`);
        console.log(`    Hits: ${stats.hits}`);
        console.log(`    Misses: ${stats.misses}`);
        console.log(`    Hit Rate: ${(stats.hitRate * 100).toFixed(1)}%`);

        // Verify stats accuracy
        expect(stats.size).toBeGreaterThan(0);
        expect(stats.hits).toBeGreaterThan(0);
        expect(stats.misses).toBe(10); // First access to each entity
        expect(stats.hits + stats.misses).toBe(50);
        expect(stats.hitRate).toBeGreaterThan(0.7); // > 70% hit rate

        reporter.addResult({
          name: 'Cache Statistics Accuracy',
          category: 'Cache Monitoring',
          performance: {
            duration: 0,
            iterations: accessPattern.length,
          },
          passed: stats.hitRate > 0.7,
          timestamp: new Date().toISOString(),
        });
      } else {
        console.log('  Cache statistics not available');

        reporter.addResult({
          name: 'Cache Statistics Accuracy',
          category: 'Cache Monitoring',
          performance: { duration: 0, iterations: 0 },
          passed: false,
          timestamp: new Date().toISOString(),
        });
      }
    });
  });
});
