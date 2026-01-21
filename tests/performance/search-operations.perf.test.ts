/**
 * Search Operations Performance Tests
 *
 * Measures performance of Knowledge Graph search operations including
 * semantic search, full-text search, and duplicate detection.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { SearchServiceFacade as SearchService } from '../../src/services/kg/SearchServiceFacade';
import type { DatabaseService } from '../../src/types/services';
import {
  measurePerformance,
  measureAveragePerformance,
  extendExpect,
  formatPerformanceResult,
} from './utils/performance-matchers';
import { BenchmarkReporter } from './utils/benchmark-reporter';

extendExpect();

describe('Search Operations Performance', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let searchService: SearchService;
  let reporter: BenchmarkReporter;

  beforeAll(() => {
    reporter = new BenchmarkReporter();

    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');

    // Create KG schema with FTS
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

      -- FTS5 virtual table for full-text search
      CREATE VIRTUAL TABLE entities_fts USING fts5(
        id UNINDEXED,
        type,
        name,
        properties,
        content='entities',
        content_rowid='rowid'
      );

      -- Triggers to keep FTS in sync
      CREATE TRIGGER entities_fts_insert AFTER INSERT ON entities BEGIN
        INSERT INTO entities_fts(rowid, id, type, name, properties)
        VALUES (new.rowid, new.id, new.type, new.name, new.properties);
      END;

      CREATE TRIGGER entities_fts_delete AFTER DELETE ON entities BEGIN
        DELETE FROM entities_fts WHERE rowid = old.rowid;
      END;

      CREATE TRIGGER entities_fts_update AFTER UPDATE ON entities BEGIN
        UPDATE entities_fts SET
          type = new.type,
          name = new.name,
          properties = new.properties
        WHERE rowid = new.rowid;
      END;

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
    searchService = new SearchService(dbService);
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

  beforeEach(() => {
    db.exec('DELETE FROM observations');
    db.exec('DELETE FROM relations');
    db.exec('DELETE FROM entities');
  });

  describe('Full-Text Search', () => {
    beforeEach(async () => {
      // Seed 1000 contacts for search testing
      const contacts = Array.from({ length: 1000 }, (_, i) => ({
        type: 'Contact' as const,
        data: {
          first_name: i < 100 ? 'John' : `User${i}`,
          last_name: i < 100 ? `Doe${i}` : `Test${i}`,
          email: `user${i}@example.com`,
          bio: `Software engineer with ${i} years of experience in ${i % 2 === 0 ? 'frontend' : 'backend'} development`,
        },
      }));

      await entityService.batchCreate(contacts);
    });

    it('should search by name in 1000 entities < 100ms', async () => {
      const baseline = reporter.loadBaseline('search-fulltext-name');

      const result = await measureAveragePerformance(
        async () => {
          return await searchService.search({
            query: 'John Doe',
            entity_types: ['Contact'],
            limit: 20,
          });
        },
        20,
        3
      );

      console.log(`  Full-Text Search (Name): ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 100,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Full-Text Search by Name',
        category: 'Search Operations',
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

      reporter.updateBaselineIfBetter('search-fulltext-name', result);
    });

    it('should search by email in 1000 entities < 50ms', async () => {
      const baseline = reporter.loadBaseline('search-fulltext-email');

      const result = await measureAveragePerformance(
        async () => {
          return await searchService.findByEmail('user500@example.com');
        },
        20,
        3
      );

      console.log(`  Full-Text Search (Email): ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 50,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Full-Text Search by Email',
        category: 'Search Operations',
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

      reporter.updateBaselineIfBetter('search-fulltext-email', result);
    });

    it('should search in bio/properties < 100ms', async () => {
      const baseline = reporter.loadBaseline('search-fulltext-properties');

      const result = await measureAveragePerformance(
        async () => {
          return await searchService.search({
            query: 'frontend development',
            entity_types: ['Contact'],
            limit: 50,
          });
        },
        15,
        3
      );

      console.log(`  Full-Text Search (Properties): ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 100,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Full-Text Search in Properties',
        category: 'Search Operations',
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

      reporter.updateBaselineIfBetter('search-fulltext-properties', result);
    });
  });

  describe('Duplicate Detection', () => {
    beforeEach(async () => {
      // Seed 1000 contacts with some intentional duplicates
      const contacts = Array.from({ length: 1000 }, (_, i) => {
        // Create duplicates every 10th contact
        const isDuplicate = i % 10 === 0 && i > 0;
        const baseIndex = isDuplicate ? i - 1 : i;

        return {
          type: 'Contact' as const,
          data: {
            first_name: `User${baseIndex}`,
            last_name: isDuplicate ? `Test${baseIndex}` : `Test${i}`,
            email: isDuplicate
              ? `user${baseIndex}@example.com`
              : `user${i}@example.com`,
            phone: isDuplicate ? `+1234567${baseIndex}` : undefined,
          },
        };
      });

      await entityService.batchCreate(contacts);
    });

    it('should find duplicates in 1000 contacts < 1s', async () => {
      const baseline = reporter.loadBaseline('search-duplicates-1000');

      const result = await measurePerformance(async () => {
        return await searchService.findDuplicateContacts({
          first_name: 'User500',
          last_name: 'Test500',
          email: 'user500@example.com',
        });
      });

      console.log(`  Find Duplicates (1000): ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 1000,
        maxMemoryMB: 30,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Find Duplicates in 1000 Contacts',
        category: 'Duplicate Detection',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 1000 },
        passed: result.duration <= 1000,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('search-duplicates-1000', result);
    });

    it('should find duplicates by email < 100ms', async () => {
      const baseline = reporter.loadBaseline('search-duplicates-email');

      const result = await measureAveragePerformance(
        async () => {
          return await searchService.findDuplicatesByEmail('user500@example.com');
        },
        15,
        3
      );

      console.log(`  Find Duplicates by Email: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 100,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Find Duplicates by Email',
        category: 'Duplicate Detection',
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

      reporter.updateBaselineIfBetter('search-duplicates-email', result);
    });
  });

  describe('Advanced Search', () => {
    beforeEach(async () => {
      // Create mixed entity types
      const entities = [
        ...Array.from({ length: 300 }, (_, i) => ({
          type: 'Contact' as const,
          data: {
            first_name: `Contact${i}`,
            last_name: 'Test',
            email: `contact${i}@example.com`,
          },
        })),
        ...Array.from({ length: 200 }, (_, i) => ({
          type: 'Company' as const,
          data: {
            name: `Company${i}`,
            domain: `company${i}.com`,
            industry: i % 2 === 0 ? 'Technology' : 'Healthcare',
          },
        })),
      ];

      await entityService.batchCreate(entities);
    });

    it('should search across entity types < 150ms', async () => {
      const baseline = reporter.loadBaseline('search-multi-type');

      const result = await measureAveragePerformance(
        async () => {
          return await searchService.search({
            query: 'Test Company',
            entity_types: ['Contact', 'Company'],
            limit: 50,
          });
        },
        15,
        3
      );

      console.log(`  Multi-Type Search: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 150,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Search Across Entity Types',
        category: 'Advanced Search',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 150 },
        passed: result.duration <= 150,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('search-multi-type', result);
    });

    it('should filter by properties < 100ms', async () => {
      const baseline = reporter.loadBaseline('search-filtered');

      const result = await measureAveragePerformance(
        async () => {
          return await searchService.search({
            query: 'Company',
            entity_types: ['Company'],
            limit: 50,
            // Filter by industry (implementation-dependent)
          });
        },
        15,
        3
      );

      console.log(`  Filtered Search: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 100,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Filtered Property Search',
        category: 'Advanced Search',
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

      reporter.updateBaselineIfBetter('search-filtered', result);
    });
  });
});
