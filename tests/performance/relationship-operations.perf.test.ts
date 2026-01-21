/**
 * Relationship Operations Performance Tests
 *
 * Measures performance of Knowledge Graph relationship operations including
 * creation, traversal, and network queries.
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

describe('Relationship Operations Performance', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let reporter: BenchmarkReporter;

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
    `);

    dbService = { db } as DatabaseService;
    entityService = new EntityService(dbService);
    relationshipService = new RelationshipService(dbService);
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

  describe('Single Relation Creation', () => {
    it('should create relationship < 10ms', async () => {
      // Create entities first
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      const email = await entityService.createEntity({
        type: 'Email',
        data: { address: 'john@example.com' },
      });

      const baseline = reporter.loadBaseline('relation-create');

      const result = await measurePerformance(async () => {
        return await relationshipService.createRelation({
          from: contact.data!.id,
          to: email.data!.id,
          type: 'has_email',
          properties: { is_primary: true },
        });
      });

      console.log(`  Create Relationship: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 10,
        maxMemoryMB: 5,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Create Relationship',
        category: 'Relationship Operations',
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

      reporter.updateBaselineIfBetter('relation-create', result);
      expect(result.result.success).toBe(true);
    });
  });

  describe('Batch Relation Creation', () => {
    it('should batch create 100 relationships < 500ms', async () => {
      // Create 100 contacts and 100 companies
      const contacts = await entityService.batchCreate(
        Array.from({ length: 100 }, (_, i) => ({
          type: 'Contact' as const,
          data: { first_name: `User${i}`, last_name: 'Test' },
        }))
      );

      const companies = await entityService.batchCreate(
        Array.from({ length: 100 }, (_, i) => ({
          type: 'Company' as const,
          data: { name: `Company${i}` },
        }))
      );

      const contactIds = contacts.data!.entities.map((e) => e.id);
      const companyIds = companies.data!.entities.map((e) => e.id);

      const baseline = reporter.loadBaseline('relation-batch-100');

      const result = await measurePerformance(async () => {
        // Create 100 works_at relationships
        const relations = contactIds.map((contactId, i) => ({
          from: contactId,
          to: companyIds[i],
          type: 'works_at' as const,
          properties: { job_title: 'Engineer' },
        }));

        // Batch create using transaction
        return await relationshipService.batchCreate(relations);
      });

      console.log(`  Batch Create 100 Relations: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 500,
        maxMemoryMB: 20,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Batch Create 100 Relationships',
        category: 'Batch Operations',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 500 },
        passed: result.duration <= 500,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('relation-batch-100', result);
      expect(result.result.success).toBe(true);
    });
  });

  describe('Relationship Traversal', () => {
    beforeEach(async () => {
      // Create a network: 10 contacts, each with 1 company, 2 emails, 1 phone
      for (let i = 0; i < 10; i++) {
        const contact = await entityService.createEntity({
          type: 'Contact',
          data: { first_name: `User${i}`, last_name: 'Test' },
        });
        const contactId = contact.data!.id;

        const company = await entityService.createEntity({
          type: 'Company',
          data: { name: `Company${i}` },
        });

        await relationshipService.createRelation({
          from: contactId,
          to: company.data!.id,
          type: 'works_at',
        });

        const email1 = await entityService.createEntity({
          type: 'Email',
          data: { address: `user${i}@work.com` },
        });

        const email2 = await entityService.createEntity({
          type: 'Email',
          data: { address: `user${i}@personal.com` },
        });

        await relationshipService.createRelation({
          from: contactId,
          to: email1.data!.id,
          type: 'has_email',
        });

        await relationshipService.createRelation({
          from: contactId,
          to: email2.data!.id,
          type: 'has_email',
        });

        const phone = await entityService.createEntity({
          type: 'Phone',
          data: { number: `+1234567890${i}` },
        });

        await relationshipService.createRelation({
          from: contactId,
          to: phone.data!.id,
          type: 'has_phone',
        });
      }
    });

    it('should traverse relationships 3 levels deep < 100ms', async () => {
      // Get first contact
      const contacts = await entityService.getEntitiesByType('Contact', { limit: 1 });
      const contactId = contacts.data![0].id;

      const baseline = reporter.loadBaseline('relation-traverse-3-levels');

      const result = await measureAveragePerformance(
        async () => {
          return await relationshipService.traverseNetwork({
            entity_id: contactId,
            depth: 3,
            direction: 'both',
          });
        },
        10,
        2
      );

      console.log(`  Traverse 3 Levels: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 100,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Traverse Relationships 3 Levels',
        category: 'Relationship Traversal',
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

      reporter.updateBaselineIfBetter('relation-traverse-3-levels', result);
    });

    it('should get entity network < 200ms', async () => {
      // Get first contact
      const contacts = await entityService.getEntitiesByType('Contact', { limit: 1 });
      const contactId = contacts.data![0].id;

      const baseline = reporter.loadBaseline('relation-entity-network');

      const result = await measureAveragePerformance(
        async () => {
          return await relationshipService.getEntityNetwork(contactId, {
            depth: 2,
            includeProperties: true,
          });
        },
        10,
        2
      );

      console.log(`  Get Entity Network: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 200,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Get Entity Network',
        category: 'Relationship Traversal',
        performance: result,
        baseline: baseline || undefined,
        threshold: { maxDuration: 200 },
        passed: result.duration <= 200,
        regression: baseline ? result.duration > baseline.duration * 1.2 : false,
        regressionPercent: baseline
          ? ((result.duration / baseline.duration - 1) * 100)
          : undefined,
        timestamp: new Date().toISOString(),
      });

      reporter.updateBaselineIfBetter('relation-entity-network', result);
    });
  });

  describe('Relationship Queries', () => {
    beforeEach(async () => {
      // Create test data: 50 contacts with relationships
      for (let i = 0; i < 50; i++) {
        const contact = await entityService.createEntity({
          type: 'Contact',
          data: { first_name: `User${i}`, last_name: 'Test' },
        });

        const company = await entityService.createEntity({
          type: 'Company',
          data: { name: `Company${i % 10}` }, // 10 companies, multiple contacts each
        });

        await relationshipService.createRelation({
          from: contact.data!.id,
          to: company.data!.id,
          type: 'works_at',
        });
      }
    });

    it('should query relationships by type < 50ms', async () => {
      const baseline = reporter.loadBaseline('relation-query-by-type');

      const result = await measureAveragePerformance(
        async () => {
          return await relationshipService.getRelationsByType('works_at', {
            limit: 20,
          });
        },
        20,
        3
      );

      console.log(`  Query by Type: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 50,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Query Relationships by Type',
        category: 'Relationship Queries',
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

      reporter.updateBaselineIfBetter('relation-query-by-type', result);
    });

    it('should query relationships for entity < 20ms', async () => {
      // Get first contact
      const contacts = await entityService.getEntitiesByType('Contact', { limit: 1 });
      const contactId = contacts.data![0].id;

      const baseline = reporter.loadBaseline('relation-query-for-entity');

      const result = await measureAveragePerformance(
        async () => {
          return await relationshipService.getRelationsForEntity(contactId);
        },
        20,
        3
      );

      console.log(`  Query for Entity: ${formatPerformanceResult(result)}`);

      expect(result).toMeetPerformanceThreshold({
        maxDuration: 20,
      });

      if (baseline) {
        expect(result).toBeWithinBaselineRange(baseline, 20);
      }

      reporter.addResult({
        name: 'Query Relationships for Entity',
        category: 'Relationship Queries',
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

      reporter.updateBaselineIfBetter('relation-query-for-entity', result);
    });
  });
});
