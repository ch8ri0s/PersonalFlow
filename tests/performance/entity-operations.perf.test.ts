/**
 * Entity Operations Performance Tests
 *
 * Measures and validates performance of Knowledge Graph entity operations
 * with baseline tracking and regression detection.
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

// Extend Vitest expect with custom matchers
extendExpect();

describe('Entity Operations Performance', () => {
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

    // Mock database service
    dbService = { db } as DatabaseService;

    // Initialize entity service
    entityService = new EntityService(dbService);
  });

  afterAll(() => {
    db.close();

    // Generate and save reports
    const jsonPath = reporter.saveReport();
    const htmlPath = reporter.generateHTMLReport();

    console.log(`\nPerformance reports saved:`);
    console.log(`  JSON: ${jsonPath}`);
    console.log(`  HTML: ${htmlPath}`);

    reporter.printSummary();
  });

  beforeEach(() => {
    // Clear tables between tests
    db.exec('DELETE FROM observations');
    db.exec('DELETE FROM relations');
    db.exec('DELETE FROM entities');

    // Clear cache
    if (typeof entityService.clearCache === 'function') {
      entityService.clearCache();
    }
  });

  describe('Single Entity Creation', () => {
    it('should create Contact entity < 10ms', async () => {
      const baseline = reporter.loadBaseline('entity-create-contact');

      const result = await measurePerformance(async () => {
        return await entityService.createEntity({
          type: 'Contact',
          data: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          },
        });
      });

      console.log(`  Create Contact: ${formatPerformanceResult(result)}`);

      // Check threshold
      expect(result).toMeetPerformanceThreshold({
        maxDuration: 10,
        maxMemoryMB: 5,
      });

      // Check baseline if exists
      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Create Contact Entity',
        category: 'Entity Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 10, maxMemoryMB: 5 },
        passed: result.duration <= 10,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      // Update baseline if significantly better
      reporter.updateBaselineIfBetter('entity-create-contact', result);

      expect(result.result.success).toBe(true);
    });

    it('should create Company entity < 10ms', async () => {
      const baseline = reporter.loadBaseline('entity-create-company');

      const result = await measurePerformance(async () => {
        return await entityService.createEntity({
          type: 'Company',
          data: {
            name: 'Acme Corp',
            domain: 'acme.com',
            industry: 'Technology',
          },
        });
      });

      console.log(`  Create Company: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 10,
        maxMemoryMB: 5,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Create Company Entity',
        category: 'Entity Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 10 },
        passed: result.duration <= 10,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('entity-create-company', result);
    });
  });

  describe('Batch Entity Creation', () => {
    it('should batch create 100 contacts < 500ms', async () => {
      const baseline = reporter.loadBaseline('entity-batch-100');

      const contacts = Array.from({ length: 100 }, (_, i) => ({
        type: 'Contact' as const,
        data: {
          first_name: `User${i}`,
          last_name: `Test${i}`,
          email: `user${i}@example.com`,
        },
      }));

      const result = await measurePerformance(async () => {
        return await entityService.batchCreate(contacts);
      });

      console.log(`  Batch Create 100: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 500,
        maxMemoryMB: 20,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Batch Create 100 Contacts',
        category: 'Batch Operations',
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

      reporter.updateBaselineIfBetter('entity-batch-100', result);

      expect(result.result.success).toBe(true);
      expect(result.result.data?.successful).toBe(100);
    });

    it('should batch create 1000 contacts < 3s', async () => {
      const baseline = reporter.loadBaseline('entity-batch-1000');

      const contacts = Array.from({ length: 1000 }, (_, i) => ({
        type: 'Contact' as const,
        data: {
          first_name: `User${i}`,
          last_name: `Test${i}`,
          email: `user${i}@example.com`,
        },
      }));

      const result = await measurePerformance(async () => {
        return await entityService.batchCreate(contacts);
      });

      console.log(`  Batch Create 1000: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 3000,
        maxMemoryMB: 50,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Batch Create 1000 Contacts',
        category: 'Batch Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 3000, maxMemoryMB: 50 },
        passed: result.duration <= 3000,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('entity-batch-1000', result);

      expect(result.result.success).toBe(true);
      expect(result.result.data?.successful).toBe(1000);
    });
  });

  describe('Entity Retrieval', () => {
    it('should get entity with cache hit < 1ms', async () => {
      // Create entity first
      const created = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Cache', last_name: 'Test' },
      });
      const entityId = created.data!.id;

      // First call to populate cache
      await entityService.getEntity(entityId);

      const baseline = reporter.loadBaseline('entity-get-cached');

      // Measure cached retrieval
      const result = await measureAveragePerformance(
        async () => {
          return await entityService.getEntity(entityId);
        },
        50,
        5
      );

      console.log(`  Get Cached Entity: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 1,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Get Entity (Cached)',
        category: 'Entity Retrieval',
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

      reporter.updateBaselineIfBetter('entity-get-cached', result);
    });

    it('should get entity without cache < 5ms', async () => {
      // Create entity
      const created = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'NoCache', last_name: 'Test' },
      });
      const entityId = created.data!.id;

      const baseline = reporter.loadBaseline('entity-get-uncached');

      // Measure uncached retrieval (clear cache each time)
      const result = await measureAveragePerformance(
        async () => {
          if (typeof entityService.clearCache === 'function') {
            entityService.clearCache();
          }
          return await entityService.getEntity(entityId);
        },
        20,
        2
      );

      console.log(`  Get Uncached Entity: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 5,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Get Entity (Uncached)',
        category: 'Entity Retrieval',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 5 },
        passed: result.duration <= 5,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('entity-get-uncached', result);
    });
  });

  describe('Entity Search', () => {
    beforeEach(async () => {
      // Seed 100 contacts for search tests
      const contacts = Array.from({ length: 100 }, (_, i) => ({
        type: 'Contact' as const,
        data: {
          first_name: i < 10 ? 'John' : `User${i}`,
          last_name: i < 10 ? `Doe${i}` : `Test${i}`,
          email: `user${i}@example.com`,
        },
      }));

      await entityService.batchCreate(contacts);
    });

    it('should search entities by name < 50ms', async () => {
      const baseline = reporter.loadBaseline('entity-search-name');

      const result = await measureAveragePerformance(
        async () => {
          return await entityService.getEntitiesByType('Contact', {
            nameFilter: 'John',
            limit: 20,
          });
        },
        20,
        3
      );

      console.log(`  Search by Name: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 50,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Search Entities by Name',
        category: 'Entity Search',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 50 },
        passed: result.duration <= 50,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('entity-search-name', result);
    });
  });

  describe('Entity Updates', () => {
    it('should update entity < 10ms', async () => {
      // Create entity first
      const created = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Update', last_name: 'Test' },
      });
      const entityId = created.data!.id;

      const baseline = reporter.loadBaseline('entity-update');

      const result = await measurePerformance(async () => {
        return await entityService.updateEntity({
          id: entityId,
          data: { job_title: 'Engineer' },
        });
      });

      console.log(`  Update Entity: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 10,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Update Entity',
        category: 'Entity Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 10 },
        passed: result.duration <= 10,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('entity-update', result);
    });
  });
});
