/**
 * Query Performance Regression Tests
 *
 * Measures and validates performance of Knowledge Graph query operations
 * with baseline tracking for regression detection.
 *
 * Baseline Thresholds:
 * - Entity retrieval by ID: < 5ms
 * - Search by name/email: < 50ms
 * - Relationship traversal: < 20ms
 * - Complex graph queries: < 100ms
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../src/services/kg/SearchServiceFacade';
import type { DatabaseService } from '../../src/types/services';
import {
  measurePerformance,
  measureAveragePerformance,
  measurePercentilePerformance,
  extendExpect,
  formatPerformanceResult,
} from './utils/performance-matchers';
import { BenchmarkReporter } from './utils/benchmark-reporter';

extendExpect();

describe('Query Performance Regression Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let reporter: BenchmarkReporter;

  beforeAll(() => {
    reporter = new BenchmarkReporter();

    // Create in-memory database with performance optimizations
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('synchronous = NORMAL');
    db.pragma('cache_size = 10000');

    // Create KG schema with indexes for query performance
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
    searchService = new SearchService(dbService);
  });

  afterAll(() => {
    db.close();

    const jsonPath = reporter.saveReport();
    const htmlPath = reporter.generateHTMLReport();

    console.log(`\nQuery Performance reports saved:`);
    console.log(`  JSON: ${jsonPath}`);
    console.log(`  HTML: ${htmlPath}`);

    reporter.printSummary();
  });

  beforeEach(() => {
    // Clear tables between tests
    db.exec('DELETE FROM observations');
    db.exec('DELETE FROM relations');
    db.exec('DELETE FROM entities');

    // Clear service caches
    if (typeof entityService.clearCache === 'function') {
      entityService.clearCache();
    }
  });

  describe('Entity Retrieval Performance', () => {
    it('should retrieve entity by ID < 5ms (cached)', async () => {
      // Create test entity
      const created = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Query', last_name: 'Test' },
      });
      const entityId = created.data!.id;

      // Warm up cache
      await entityService.getEntity(entityId);

      const baseline = reporter.loadBaseline('query-entity-by-id-cached');

      const result = await measureAveragePerformance(
        async () => {
          return await entityService.getEntity(entityId);
        },
        50,
        2
      );

      console.log(`  Entity retrieval (cached): ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 5,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Entity Retrieval by ID (Cached)',
        category: 'Query Performance',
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

      reporter.updateBaselineIfBetter('query-entity-by-id-cached', result);
    });

    it('should retrieve entity by ID < 5ms (uncached)', async () => {
      const created = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'NoCache', last_name: 'Test' },
      });
      const entityId = created.data!.id;

      const baseline = reporter.loadBaseline('query-entity-by-id-uncached');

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

      console.log(`  Entity retrieval (uncached): ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 5,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Entity Retrieval by ID (Uncached)',
        category: 'Query Performance',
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

      reporter.updateBaselineIfBetter('query-entity-by-id-uncached', result);
    });
  });

  describe('Search Performance', () => {
    beforeEach(async () => {
      // Seed 500 contacts for search testing
      const contacts = Array.from({ length: 500 }, (_, i) => ({
        type: 'Contact' as const,
        data: {
          first_name: i < 50 ? 'John' : `User${i}`,
          last_name: i < 50 ? `Doe${i}` : `Test${i}`,
          email: `user${i}@example.com`,
          job_title: ['Engineer', 'Manager', 'Sales'][i % 3],
        },
      }));

      await entityService.batchCreate(contacts);
    });

    it('should search by name < 50ms', async () => {
      const baseline = reporter.loadBaseline('query-search-by-name');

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

      console.log(`  Search by name: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 50,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Search by Name',
        category: 'Query Performance',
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

      reporter.updateBaselineIfBetter('query-search-by-name', result);
    });

    it('should search by email < 50ms', async () => {
      const baseline = reporter.loadBaseline('query-search-by-email');

      const result = await measureAveragePerformance(
        async () => {
          return await searchService.searchByEmail('user1@example.com');
        },
        20,
        3
      );

      console.log(`  Search by email: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 50,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Search by Email',
        category: 'Query Performance',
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

      reporter.updateBaselineIfBetter('query-search-by-email', result);
    });

    it('should filter by property < 50ms', async () => {
      const baseline = reporter.loadBaseline('query-filter-by-property');

      const result = await measureAveragePerformance(
        async () => {
          const allContacts = await entityService.getEntitiesByType('Contact', {
            limit: 500,
          });
          return allContacts.filter(
            (c) => c.properties?.job_title === 'Engineer'
          );
        },
        15,
        2
      );

      console.log(`  Filter by property: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 50,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Filter by Property',
        category: 'Query Performance',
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

      reporter.updateBaselineIfBetter('query-filter-by-property', result);
    });
  });

  describe('Relationship Traversal Performance', () => {
    beforeEach(async () => {
      // Create contact with multiple relationships
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Root', last_name: 'Entity' },
      });
      const contactId = contact.data!.id;

      // Create 50 related entities (emails, phones, companies)
      const relatedIds: string[] = [];

      // Create emails
      for (let i = 0; i < 20; i++) {
        const email = await entityService.createEntity({
          type: 'Email',
          data: { address: `email${i}@example.com` },
        });
        relatedIds.push(email.data!.id);

        await relationshipService.createRelation({
          from: contactId,
          to: email.data!.id,
          type: 'has_email',
          properties: { is_primary: i === 0 },
        });
      }

      // Create phones
      for (let i = 0; i < 15; i++) {
        const phone = await entityService.createEntity({
          type: 'Phone',
          data: { number: `555-000${i}` },
        });
        relatedIds.push(phone.data!.id);

        await relationshipService.createRelation({
          from: contactId,
          to: phone.data!.id,
          type: 'has_phone',
        });
      }

      // Create companies
      for (let i = 0; i < 10; i++) {
        const company = await entityService.createEntity({
          type: 'Company',
          data: { name: `Company${i}` },
        });
        relatedIds.push(company.data!.id);

        await relationshipService.createRelation({
          from: contactId,
          to: company.data!.id,
          type: 'works_at',
          properties: { job_title: 'Engineer' },
        });
      }

      // Create 2nd level relationships (contacts to contacts)
      for (let i = 0; i < 15; i++) {
        const relatedContact = await entityService.createEntity({
          type: 'Contact',
          data: { first_name: `Related${i}`, last_name: 'Contact' },
        });

        await relationshipService.createRelation({
          from: contactId,
          to: relatedContact.data!.id,
          type: 'knows',
        });
      }
    });

    it('should traverse single level relationships < 20ms', async () => {
      const contact = await entityService.getEntitiesByType('Contact', {
        nameFilter: 'Root',
      });
      const contactId = contact[0].id;

      const baseline = reporter.loadBaseline('query-traverse-1-level');

      const result = await measureAveragePerformance(
        async () => {
          return await relationshipService.getRelations({
            from: contactId,
          });
        },
        20,
        3
      );

      console.log(`  Traverse 1 level: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 20,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Traverse 1 Level Relationships',
        category: 'Relationship Performance',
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

      reporter.updateBaselineIfBetter('query-traverse-1-level', result);
    });

    it('should query by relationship type < 20ms', async () => {
      const baseline = reporter.loadBaseline('query-relations-by-type');

      const result = await measureAveragePerformance(
        async () => {
          return db.prepare(
            'SELECT * FROM relations WHERE relation_type = ? LIMIT 100'
          ).all('has_email');
        },
        30,
        3
      );

      console.log(`  Query relations by type: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 20,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Query Relations by Type',
        category: 'Relationship Performance',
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

      reporter.updateBaselineIfBetter('query-relations-by-type', result);
    });
  });

  describe('Complex Graph Queries', () => {
    beforeEach(async () => {
      // Create a network of entities
      // 5 companies, each with 10 contacts, each contact has 2 emails/phones

      for (let c = 0; c < 5; c++) {
        const company = await entityService.createEntity({
          type: 'Company',
          data: { name: `Company${c}` },
        });
        const companyId = company.data!.id;

        for (let i = 0; i < 10; i++) {
          const contact = await entityService.createEntity({
            type: 'Contact',
            data: {
              first_name: `Contact${c}_${i}`,
              last_name: 'Employee',
            },
          });
          const contactId = contact.data!.id;

          // Link contact to company
          await relationshipService.createRelation({
            from: contactId,
            to: companyId,
            type: 'works_at',
          });

          // Create emails and phones
          for (let j = 0; j < 2; j++) {
            const email = await entityService.createEntity({
              type: 'Email',
              data: { address: `emp${c}_${i}_${j}@company.com` },
            });

            await relationshipService.createRelation({
              from: contactId,
              to: email.data!.id,
              type: 'has_email',
            });
          }
        }
      }
    });

    it('should query entities with relationships < 100ms', async () => {
      const baseline = reporter.loadBaseline('query-complex-graph');

      const result = await measurePerformance(async () => {
        // Get all companies with their contacts
        const companies = await entityService.getEntitiesByType('Company');

        for (const company of companies) {
          // Get contacts working at company
          const workAtRelations = db
            .prepare('SELECT from_entity_id FROM relations WHERE to_entity_id = ? AND relation_type = ?')
            .all(company.id, 'works_at');

          // Get contact details
          for (const rel of workAtRelations.slice(0, 5)) {
            await entityService.getEntity((rel as any).from_entity_id);
          }
        }

        return { count: companies.length };
      });

      console.log(`  Complex graph query: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 100,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Complex Graph Query',
        category: 'Query Performance',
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

      reporter.updateBaselineIfBetter('query-complex-graph', result);
    });

    it('should analyze entity network < 100ms', async () => {
      const baseline = reporter.loadBaseline('query-entity-network');

      const companies = await entityService.getEntitiesByType('Company');
      const companyId = companies[0].id;

      const result = await measurePerformance(async () => {
        // Get all contacts at company
        const contactRelations = db
          .prepare('SELECT from_entity_id FROM relations WHERE to_entity_id = ? AND relation_type = ?')
          .all(companyId, 'works_at') as any[];

        const networkData = {
          company: companyId,
          contacts: contactRelations.length,
          contactDetails: [] as any[],
        };

        // Get details for each contact
        for (const rel of contactRelations.slice(0, 5)) {
          const contact = await entityService.getEntity(rel.from_entity_id);
          const emails = db
            .prepare('SELECT to_entity_id FROM relations WHERE from_entity_id = ? AND relation_type = ?')
            .all(rel.from_entity_id, 'has_email') as any[];

          networkData.contactDetails.push({
            contact: contact?.id,
            emailCount: emails.length,
          });
        }

        return networkData;
      });

      console.log(`  Entity network analysis: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 100,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Entity Network Analysis',
        category: 'Query Performance',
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

      reporter.updateBaselineIfBetter('query-entity-network', result);
    });
  });

  describe('Percentile Performance Analysis', () => {
    it('should track percentile performance for entity retrieval', async () => {
      const created = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Percentile', last_name: 'Test' },
      });
      const entityId = created.data!.id;

      const result = await measurePercentilePerformance(
        async () => {
          return await entityService.getEntity(entityId);
        },
        100,
        5
      );

      console.log(`  Entity retrieval percentiles:`);
      console.log(`    P50: ${result.p50.toFixed(2)}ms`);
      console.log(`    P95: ${result.p95.toFixed(2)}ms`);
      console.log(`    P99: ${result.p99.toFixed(2)}ms`);
      console.log(`    Max: ${result.max.toFixed(2)}ms`);

      // P99 should be within acceptable threshold
      expect(result.p99).toBeLessThan(10);
      expect(result.max).toBeLessThan(15);
    });
  });
});
