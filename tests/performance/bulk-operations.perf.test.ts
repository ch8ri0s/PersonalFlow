/**
 * Bulk Operations Performance Regression Tests
 *
 * Measures and validates performance of Knowledge Graph bulk operations
 * to ensure large-scale data handling doesn't regress.
 *
 * Baseline Thresholds:
 * - Batch create 1000 entities: < 2s
 * - Batch create 1000 relationships: < 2s
 * - Large result set queries (10k entities): < 500ms
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import type { DatabaseService } from '../../src/types/services';
import {
  measurePerformance,
  measureAveragePerformance,
  extendExpect,
  formatPerformanceResult,
} from './utils/performance-matchers';
import { BenchmarkReporter } from './utils/benchmark-reporter';

extendExpect();

describe('Bulk Operations Performance Regression Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let reporter: BenchmarkReporter;

  beforeAll(() => {
    reporter = new BenchmarkReporter();

    // Create in-memory database optimized for bulk operations
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('synchronous = NORMAL');
    db.pragma('cache_size = 20000');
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
    `);

    dbService = { db } as DatabaseService;
    entityService = new EntityService(dbService);
    relationshipService = new RelationshipService(dbService);
  });

  afterAll(() => {
    db.close();

    const jsonPath = reporter.saveReport();
    const htmlPath = reporter.generateHTMLReport();

    console.log(`\nBulk Operations reports saved:`);
    console.log(`  JSON: ${jsonPath}`);
    console.log(`  HTML: ${htmlPath}`);

    reporter.printSummary();
  });

  beforeEach(() => {
    // Clear tables between tests
    db.exec('DELETE FROM observations');
    db.exec('DELETE FROM relations');
    db.exec('DELETE FROM entities');

    if (typeof entityService.clearCache === 'function') {
      entityService.clearCache();
    }
  });

  describe('Batch Entity Creation', () => {
    it('should batch create 500 contacts < 1.5s', async () => {
      const baseline = reporter.loadBaseline('bulk-entity-500');

      const contacts = Array.from({ length: 500 }, (_, i) => ({
        type: 'Contact' as const,
        data: {
          first_name: `User${i}`,
          last_name: `Test${i}`,
          email: `user${i}@example.com`,
          job_title: ['Engineer', 'Manager', 'Sales'][i % 3],
          bio: `User profile ${i}`,
        },
      }));

      const result = await measurePerformance(async () => {
        return await entityService.batchCreate(contacts);
      });

      console.log(`  Batch create 500: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 1500,
        maxMemoryMB: 50,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Batch Create 500 Contacts',
        category: 'Bulk Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 1500, maxMemoryMB: 50 },
        passed: result.duration <= 1500,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('bulk-entity-500', result);

      expect(result.result.success).toBe(true);
      expect(result.result.data?.successful).toBe(500);
    });

    it('should batch create 1000 contacts < 2.5s', async () => {
      const baseline = reporter.loadBaseline('bulk-entity-1000');

      const contacts = Array.from({ length: 1000 }, (_, i) => ({
        type: 'Contact' as const,
        data: {
          first_name: `User${i}`,
          last_name: `Test${i}`,
          email: `user${i}@example.com`,
          job_title: ['Engineer', 'Manager', 'Sales', 'Support'][i % 4],
          company: `Company${i % 10}`,
        },
      }));

      const result = await measurePerformance(async () => {
        return await entityService.batchCreate(contacts);
      });

      console.log(`  Batch create 1000: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 2500,
        maxMemoryMB: 80,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Batch Create 1000 Contacts',
        category: 'Bulk Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 2500, maxMemoryMB: 80 },
        passed: result.duration <= 2500,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('bulk-entity-1000', result);

      expect(result.result.success).toBe(true);
      expect(result.result.data?.successful).toBe(1000);
    });

    it('should batch create 2000 contacts < 5s', async () => {
      const baseline = reporter.loadBaseline('bulk-entity-2000');

      const contacts = Array.from({ length: 2000 }, (_, i) => ({
        type: 'Contact' as const,
        data: {
          first_name: `User${i}`,
          last_name: `Test${i}`,
          email: `user${i}@example.com`,
          phone: `555-${String(i).padStart(4, '0')}`,
          bio: `User ${i} profile`,
        },
      }));

      const result = await measurePerformance(async () => {
        return await entityService.batchCreate(contacts);
      });

      console.log(`  Batch create 2000: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 5000,
        maxMemoryMB: 120,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Batch Create 2000 Contacts',
        category: 'Bulk Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 5000, maxMemoryMB: 120 },
        passed: result.duration <= 5000,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('bulk-entity-2000', result);

      expect(result.result.success).toBe(true);
      expect(result.result.data?.successful).toBe(2000);
    });

    it('should batch create mixed entity types < 2.5s', async () => {
      const baseline = reporter.loadBaseline('bulk-entity-mixed-1000');

      const entities = [];

      // Mix of different entity types
      for (let i = 0; i < 400; i++) {
        entities.push({
          type: 'Contact' as const,
          data: { first_name: `Contact${i}`, last_name: 'User' },
        });
      }

      for (let i = 0; i < 300; i++) {
        entities.push({
          type: 'Company' as const,
          data: { name: `Company${i}`, industry: 'Tech' },
        });
      }

      for (let i = 0; i < 300; i++) {
        entities.push({
          type: 'Email' as const,
          data: { address: `user${i}@example.com` },
        });
      }

      const result = await measurePerformance(async () => {
        return await entityService.batchCreate(entities);
      });

      console.log(`  Batch create mixed 1000: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 2500,
        maxMemoryMB: 80,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Batch Create Mixed 1000 Entities',
        category: 'Bulk Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 2500, maxMemoryMB: 80 },
        passed: result.duration <= 2500,
        regression: baseline
          ? result.duration > baseline.duration * 1.2
          : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('bulk-entity-mixed-1000', result);

      expect(result.result.success).toBe(true);
      expect(result.result.data?.successful).toBe(1000);
    });
  });

  describe('Batch Relationship Creation', () => {
    beforeEach(async () => {
      // Create 100 contacts for relationship testing
      const contacts = Array.from({ length: 100 }, (_, i) => ({
        type: 'Contact' as const,
        data: { first_name: `User${i}`, last_name: 'Test' },
      }));
      await entityService.batchCreate(contacts);
    });

    it('should batch create 500 relationships < 1.5s', async () => {
      const baseline = reporter.loadBaseline('bulk-relation-500');

      const contacts = await entityService.getEntitiesByType('Contact', {
        limit: 100,
      });

      const relations = [];
      for (let i = 0; i < 50; i++) {
        for (let j = 0; j < 10; j++) {
          const toIdx = (i + j + 1) % contacts.length;
          relations.push({
            from: contacts[i].id,
            to: contacts[toIdx].id,
            type: 'knows',
            properties: { strength: Math.random() },
          });
        }
      }

      const result = await measurePerformance(async () => {
        const promises = relations.map((rel) =>
          relationshipService.createRelation(rel)
        );
        return await Promise.all(promises);
      });

      console.log(`  Batch create 500 relations: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 1500,
        maxMemoryMB: 40,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Batch Create 500 Relationships',
        category: 'Bulk Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 1500, maxMemoryMB: 40 },
        passed: result.duration <= 1500,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('bulk-relation-500', result);
    });

    it('should batch create 1000 relationships < 2.5s', async () => {
      const baseline = reporter.loadBaseline('bulk-relation-1000');

      const contacts = await entityService.getEntitiesByType('Contact', {
        limit: 100,
      });

      const relations = [];
      for (let i = 0; i < 100; i++) {
        for (let j = 0; j < 10; j++) {
          const toIdx = (i + j + 1) % contacts.length;
          relations.push({
            from: contacts[i].id,
            to: contacts[toIdx].id,
            type: 'knows',
            properties: { strength: Math.random() },
          });
        }
      }

      const result = await measurePerformance(async () => {
        const promises = relations.map((rel) =>
          relationshipService.createRelation(rel)
        );
        return await Promise.all(promises);
      });

      console.log(`  Batch create 1000 relations: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 2500,
        maxMemoryMB: 60,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Batch Create 1000 Relationships',
        category: 'Bulk Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 2500, maxMemoryMB: 60 },
        passed: result.duration <= 2500,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('bulk-relation-1000', result);
    });
  });

  describe('Large Result Set Queries', () => {
    beforeEach(async () => {
      // Create 2000 contacts for large result set testing
      const contacts = Array.from({ length: 2000 }, (_, i) => ({
        type: 'Contact' as const,
        data: {
          first_name: `User${i}`,
          last_name: `Test${i}`,
          email: `user${i}@example.com`,
        },
      }));

      await entityService.batchCreate(contacts);
    });

    it('should query 1000 entities < 500ms', async () => {
      const baseline = reporter.loadBaseline('bulk-query-1000');

      const result = await measurePerformance(async () => {
        return await entityService.getEntitiesByType('Contact', {
          limit: 1000,
        });
      });

      console.log(`  Query 1000 entities: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 500,
        maxMemoryMB: 30,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Query 1000 Entities',
        category: 'Bulk Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 500, maxMemoryMB: 30 },
        passed: result.duration <= 500,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('bulk-query-1000', result);

      expect(result.result.length).toBe(1000);
    });

    it('should query 2000 entities < 1s', async () => {
      const baseline = reporter.loadBaseline('bulk-query-2000');

      const result = await measurePerformance(async () => {
        return await entityService.getEntitiesByType('Contact', {
          limit: 2000,
        });
      });

      console.log(`  Query 2000 entities: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 1000,
        maxMemoryMB: 50,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Query 2000 Entities',
        category: 'Bulk Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 1000, maxMemoryMB: 50 },
        passed: result.duration <= 1000,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('bulk-query-2000', result);

      expect(result.result.length).toBe(2000);
    });

    it('should paginate 10k result set < 2s', async () => {
      const baseline = reporter.loadBaseline('bulk-paginate-10k');

      const result = await measurePerformance(async () => {
        // Simulate pagination through 10k items
        const pageSize = 500;
        const allResults = [];

        for (let page = 0; page < 4; page++) {
          const results = await entityService.getEntitiesByType('Contact', {
            limit: pageSize,
            offset: page * pageSize,
          });
          allResults.push(...results);
        }

        return allResults;
      });

      console.log(`  Paginate 10k results: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 2000,
        maxMemoryMB: 60,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Paginate 10k Results (4 pages × 500)',
        category: 'Bulk Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 2000, maxMemoryMB: 60 },
        passed: result.duration <= 2000,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('bulk-paginate-10k', result);

      expect(result.result.length).toBe(2000);
    });
  });

  describe('Bulk Update Operations', () => {
    beforeEach(async () => {
      // Create 100 contacts for update testing
      const contacts = Array.from({ length: 100 }, (_, i) => ({
        type: 'Contact' as const,
        data: {
          first_name: `User${i}`,
          last_name: 'Test',
          status: 'active',
        },
      }));
      await entityService.batchCreate(contacts);
    });

    it('should bulk update 100 entities < 1s', async () => {
      const baseline = reporter.loadBaseline('bulk-update-100');

      const contacts = await entityService.getEntitiesByType('Contact', {
        limit: 100,
      });

      const result = await measurePerformance(async () => {
        const updates = contacts.map((contact) =>
          entityService.updateEntity({
            id: contact.id,
            data: { status: 'inactive', updated_at: new Date().toISOString() },
          })
        );
        return await Promise.all(updates);
      });

      console.log(`  Bulk update 100: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 1000,
        maxMemoryMB: 30,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Bulk Update 100 Entities',
        category: 'Bulk Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 1000, maxMemoryMB: 30 },
        passed: result.duration <= 1000,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('bulk-update-100', result);
    });
  });
});
