/**
 * SearchServiceFacade Integration Tests
 *
 * Validates facade-level integration between specialized search services:
 * - FullTextSearchService (SQLite FTS5 full-text search)
 * - SemanticSearchService (vector embeddings and semantic similarity)
 * - DuplicateSearchService (fuzzy matching and duplicate detection)
 * - NetworkSearchService (graph-based entity network retrieval)
 * - EntitySearchService (property-based queries and entity-specific searches)
 *
 * @module tests/integration/kg/SearchServiceFacade
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import { SearchServiceFacade } from '../../../src/services/kg/SearchServiceFacade';
import { toDuplicateSearchProperties } from '../../../src/electron/handlers/migrated/contactDuplicateCheckInput';
import { FullTextSearchService } from '../../../src/services/kg/search/FullTextSearchService';
import {
  createTestDatabase,
  teardownTestDatabase,
  TestDatabase,
} from '../../helpers/test-database';
import {
  createSearchServiceFacade,
  createDatabaseWrapper,
} from '../../helpers/facade-factory';
import { EntityFactory } from '../../helpers/entity-factory';
import { RelationshipFactory } from '../../helpers/relationship-factory';
import type { Entity, SearchResult, EntityNetwork } from '../../../src/types';

describe('SearchServiceFacade Integration Tests', () => {
  let facade: SearchServiceFacade;
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase({ mode: 'memory' });
    // Initialize using facade factory (creates all specialized sub-services)
    facade = createSearchServiceFacade(db.instance);
    await facade.initialize();
  });

  afterEach(async () => {
    await teardownTestDatabase(db);
  });

  describe('Universal Search (EntitySearchService)', () => {
    beforeEach(async () => {
      // Create diverse test entities
      const contactStmt = db.instance.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, 1, 1.0)
      `);
      contactStmt.run(
        'contact-1',
        'Contact',
        'John Doe',
        JSON.stringify({
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@acme.com',
        })
      );
      contactStmt.run(
        'contact-2',
        'Contact',
        'Jane Smith',
        JSON.stringify({
          first_name: 'Jane',
          last_name: 'Smith',
          company: 'Acme Corp',
        })
      );

      const companyStmt = db.instance.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, 1, 1.0)
      `);
      companyStmt.run(
        'company-1',
        'Company',
        'Acme Corp',
        JSON.stringify({ domain: 'acme.com', industry: 'Technology' })
      );
    });

    it('should search across all entity types', async () => {
      const result = await facade.search({
        query: 'Acme',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBeGreaterThanOrEqual(2);

      // Should find both Contact (Jane with company: 'Acme Corp') and Company (Acme Corp)
      const entityTypes = result.data!.map((r: SearchResult) => r.entity.type);
      expect(entityTypes).toContain('Contact');
      expect(entityTypes).toContain('Company');
    });

    it('should filter search by entity type', async () => {
      const result = await facade.search({
        query: 'Acme',
        entity_types: ['Company'],
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBeGreaterThanOrEqual(1);
      expect(
        result.data!.every((r: SearchResult) => r.entity.type === 'Company')
      ).toBe(true);
    });

    it('should include score with results', async () => {
      const result = await facade.search({
        query: 'John',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBeGreaterThan(0);
      expect(result.data![0].score).toBeDefined();
      expect(typeof result.data![0].score).toBe('number');
    });

    it('should include relations when requested', async () => {
      // Create a relation first
      const relationStmt = db.instance.prepare(`
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, ?, 1, 1.0)
      `);
      relationStmt.run(
        'rel-1',
        'contact-2',
        'company-1',
        'works_at',
        JSON.stringify({ is_current: true })
      );

      const result = await facade.search({
        query: 'Jane',
        include_relations: true,
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      const janeResult = result.data!.find(
        (r: SearchResult) => r.entity.name === 'Jane Smith'
      );
      expect(janeResult).toBeDefined();
      expect(janeResult!.relations).toBeDefined();
      expect(janeResult!.relations!.length).toBeGreaterThan(0);
    });

    it('should respect confidence threshold', async () => {
      // Add low-confidence entity
      const lowConfStmt = db.instance.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, 1, ?)
      `);
      lowConfStmt.run(
        'contact-low',
        'Contact',
        'Low Confidence',
        JSON.stringify({ first_name: 'Low', last_name: 'Confidence' }),
        0.3
      );

      const result = await facade.search({
        query: 'Confidence',
        confidence_threshold: 0.5,
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      // Low confidence entity should not be included
      expect(
        result.data!.every((r: SearchResult) => r.entity.confidence! >= 0.5)
      ).toBe(true);
    });

    it('should return empty results for non-existent query', async () => {
      const result = await facade.search({
        query: 'NonExistentXYZ123',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(0);
    });
  });

  describe('Property-Based Search (EntitySearchService)', () => {
    beforeEach(async () => {
      const emailStmt = db.instance.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, 1, 1.0)
      `);
      emailStmt.run(
        'email-1',
        'Email',
        'john@example.com',
        JSON.stringify({ address: 'john@example.com', is_verified: true })
      );

      const phoneStmt = db.instance.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, 1, 1.0)
      `);
      phoneStmt.run(
        'phone-1',
        'Phone',
        '+1-555-0100',
        JSON.stringify({ number: '+1-555-0100', type: 'mobile' })
      );

      const companyStmt = db.instance.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, 1, 1.0)
      `);
      companyStmt.run(
        'company-domain',
        'Company',
        'Example Inc',
        JSON.stringify({ domain: 'example.com', industry: 'Technology' })
      );
    });

    it('should find entities by exact property value', async () => {
      const result = await facade.findByProperty(
        'Email',
        'address',
        'john@example.com'
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(1);
      expect(result.data![0].type).toBe('Email');
      expect(result.data![0].properties.address).toBe('john@example.com');
    });

    it('should find entities by nested property path', async () => {
      const result = await facade.findByProperty('Email', 'is_verified', true);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(1);
      expect(result.data![0].properties.is_verified).toBe(true);
    });

    it('should reject invalid property paths', async () => {
      const result = await facade.findByProperty(
        'Email',
        'invalid;DROP TABLE',
        'value'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid property path');
    });

    it('should find Email entities by email address', async () => {
      const result = await facade.findByEmail('john@example.com');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(1);
      expect(result.data![0].type).toBe('Email');
    });

    it('should find Phone entities by phone number', async () => {
      const result = await facade.findByPhone('+1-555-0100');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBeGreaterThanOrEqual(1);
    });

    it.skip('should normalize phone numbers for search', async () => {
      // Skipped: phone number normalization not implemented in current findByPhone
      // Search with different formatting
      const result = await facade.findByPhone('15550100');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      // Should find the same phone entity
      expect(result.data!.length).toBeGreaterThanOrEqual(1);
    });

    it('should find companies by domain', async () => {
      const result = await facade.findCompanyByDomain('example.com');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(1);
      expect(result.data![0].type).toBe('Company');
      expect(result.data![0].properties.domain).toBe('example.com');
    });

    it('should skip free email providers when finding companies', async () => {
      const result = await facade.findCompanyByDomain('gmail.com');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(0);
    });

    it('should search entities by name', async () => {
      const result = await facade.searchByName('Example', 'Company');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBeGreaterThanOrEqual(1);
      expect(result.data!.every((e: Entity) => e.type === 'Company')).toBe(
        true
      );
    });
  });

  describe('Entity Query Interface (EntitySearchService)', () => {
    beforeEach(async () => {
      const stmt = db.instance.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, confidence, source, created_at)
        VALUES (?, ?, ?, ?, 1, ?, ?, ?)
      `);

      stmt.run(
        'contact-query-1',
        'Contact',
        'Alice Test',
        JSON.stringify({ first_name: 'Alice', last_name: 'Test' }),
        1.0,
        'manual',
        new Date('2024-01-01').toISOString()
      );
      stmt.run(
        'contact-query-2',
        'Contact',
        'Bob Test',
        JSON.stringify({ first_name: 'Bob', last_name: 'Test' }),
        0.8,
        'import',
        new Date('2024-01-02').toISOString()
      );
      stmt.run(
        'company-query-1',
        'Company',
        'Test Corp',
        JSON.stringify({ industry: 'Technology' }),
        1.0,
        'manual',
        new Date('2024-01-03').toISOString()
      );
    });

    it('should search entities with type filter', async () => {
      const result = await facade.searchEntities({
        type: 'Contact',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(2);
      expect(result.data!.every((e: Entity) => e.type === 'Contact')).toBe(
        true
      );
    });

    it('should search entities with name filter', async () => {
      const result = await facade.searchEntities({
        name_contains: 'Alice',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(1);
      expect(result.data![0].name).toBe('Alice Test');
    });

    it('should search entities with confidence threshold', async () => {
      const result = await facade.searchEntities({
        type: 'Contact',
        confidence_min: 0.9,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(1);
      expect(result.data![0].name).toBe('Alice Test');
    });

    it('should search entities with source filter', async () => {
      const result = await facade.searchEntities({
        source: 'manual',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(2);
      expect(result.data!.every((e: Entity) => e.source === 'manual')).toBe(
        true
      );
    });

    it('should search entities with ordering', async () => {
      const result = await facade.searchEntities({
        type: 'Contact',
        order_by: 'name',
        order_direction: 'ASC',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(2);
      expect(result.data![0].name).toBe('Alice Test');
      expect(result.data![1].name).toBe('Bob Test');
    });

    it('should search entities with pagination', async () => {
      const result = await facade.searchEntities({
        type: 'Contact',
        limit: 1,
        offset: 1,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(1);
    });
  });

  describe('Duplicate Detection (DuplicateSearchService)', () => {
    beforeEach(async () => {
      // Create contacts with similar data
      const contactStmt = db.instance.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, 1, 1.0)
      `);
      contactStmt.run(
        'dup-contact-1',
        'Contact',
        'John Smith',
        JSON.stringify({ first_name: 'John', last_name: 'Smith' })
      );
      contactStmt.run(
        'dup-contact-2',
        'Contact',
        'Jon Smyth',
        JSON.stringify({ first_name: 'Jon', last_name: 'Smyth' })
      );

      // Create email entities
      const emailStmt = db.instance.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, 1, 1.0)
      `);
      emailStmt.run(
        'dup-email-1',
        'Email',
        'duplicate@example.com',
        JSON.stringify({ address: 'duplicate@example.com' })
      );

      // Create has_email relation
      const relationStmt = db.instance.prepare(`
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, ?, 1, 1.0)
      `);
      relationStmt.run(
        'dup-rel-1',
        'dup-contact-1',
        'dup-email-1',
        'has_email',
        JSON.stringify({ is_primary: true })
      );
    });

    it('should find duplicate contacts by exact email match', async () => {
      const result = await facade.findDuplicates({
        entity_type: 'Contact',
        properties: {
          emails: [{ address: 'duplicate@example.com' }],
        },
        similarity_threshold: 0.7,
        max_results: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBeGreaterThanOrEqual(1);
      expect(result.data![0].entity.type).toBe('Contact');
      expect(result.data![0].similarity).toBe(1.0);
      expect(result.data![0].highlights).toContain('email');
    });

    // contact:checkDuplicates (Bulk Add / contact form pre-save check): the
    // handler maps the schema's [{ value }] onto the stored shape. Passed
    // through unmapped, the email/phone lookup found nothing.
    it('finds the existing contact from a contact:checkDuplicates email and phone', async () => {
      db.instance
        .prepare(
          `INSERT INTO entities (id, type, name, properties, is_current, confidence)
           VALUES ('dup-phone-1', 'Phone', '+41791234567', ?, 1, 1.0)`
        )
        .run(JSON.stringify({ number: '+41791234567' }));
      db.instance
        .prepare(
          `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, confidence)
           VALUES ('dup-rel-phone-1', 'dup-contact-2', 'dup-phone-1', 'has_phone', '{}', 1, 1.0)`
        )
        .run();
      const input = {
        first_name: 'Someone',
        last_name: 'Else',
        job_title: '',
        company: '',
      };

      const byEmail = await facade.findDuplicates({
        entity_type: 'Contact',
        properties: toDuplicateSearchProperties({
          ...input,
          emails: [{ value: 'duplicate@example.com' }],
          phones: [],
        }),
        similarity_threshold: 0.7,
        max_results: 10,
      });
      expect(byEmail.data?.map((r) => r.entity.id)).toContain('dup-contact-1');

      const byPhone = await facade.findDuplicates({
        entity_type: 'Contact',
        properties: toDuplicateSearchProperties({
          ...input,
          emails: [],
          phones: [{ value: '+41791234567' }],
        }),
        similarity_threshold: 0.7,
        max_results: 10,
      });
      expect(byPhone.data?.map((r) => r.entity.id)).toContain('dup-contact-2');

      // The pre-fix pass-through ({ value }) matches neither.
      const unmapped = await facade.findDuplicates({
        entity_type: 'Contact',
        properties: {
          ...input,
          emails: [{ value: 'duplicate@example.com' }],
          phones: [{ value: '+41791234567' }],
        },
        similarity_threshold: 0.7,
        max_results: 10,
      });
      expect(unmapped.data ?? []).toEqual([]);
    });

    it('should find duplicate contacts by name similarity', async () => {
      const result = await facade.findDuplicateContacts(
        {
          first_name: 'John',
          last_name: 'Smith',
        },
        0.7,
        10
      );

      expect(result.length).toBeGreaterThanOrEqual(1);
      // Should find exact match
      const exactMatch = result.find(
        (r: SearchResult) => r.entity.id === 'dup-contact-1'
      );
      expect(exactMatch).toBeDefined();
      expect(exactMatch!.similarity).toBeGreaterThanOrEqual(0.7);
    });

    it('should respect similarity threshold', async () => {
      const result = await facade.findDuplicates({
        entity_type: 'Contact',
        properties: {
          first_name: 'John',
          last_name: 'Smith',
        },
        similarity_threshold: 0.95,
        max_results: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      // Only very similar entities should be returned
      expect(
        result.data!.every((r: SearchResult) => r.similarity! >= 0.95)
      ).toBe(true);
    });

    it('should respect max results limit', async () => {
      const result = await facade.findDuplicates({
        entity_type: 'Contact',
        properties: {
          first_name: 'John',
          last_name: 'Smith',
        },
        similarity_threshold: 0.5,
        max_results: 1,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBeLessThanOrEqual(1);
    });

    it('should return empty array for non-Contact entity types', async () => {
      const result = await facade.findDuplicates({
        entity_type: 'Company',
        properties: {
          name: 'Test Corp',
        },
        similarity_threshold: 0.7,
        max_results: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      // No duplicate detection for non-Contact types without vector service
      expect(result.data!.length).toBe(0);
    });
  });

  describe('Network Search (NetworkSearchService)', () => {
    beforeEach(async () => {
      // Create a network: Contact → Email, Contact → Company
      const entityStmt = db.instance.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, 1, 1.0)
      `);
      entityStmt.run(
        'net-contact-1',
        'Contact',
        'Network Contact',
        JSON.stringify({})
      );
      entityStmt.run(
        'net-email-1',
        'Email',
        'network@example.com',
        JSON.stringify({})
      );
      entityStmt.run(
        'net-company-1',
        'Company',
        'Network Corp',
        JSON.stringify({})
      );
      entityStmt.run(
        'net-contact-2',
        'Contact',
        'Connected Contact',
        JSON.stringify({})
      );

      const relationStmt = db.instance.prepare(`
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, ?, 1, 1.0)
      `);
      relationStmt.run(
        'net-rel-1',
        'net-contact-1',
        'net-email-1',
        'has_email',
        JSON.stringify({})
      );
      relationStmt.run(
        'net-rel-2',
        'net-contact-1',
        'net-company-1',
        'works_at',
        JSON.stringify({})
      );
      relationStmt.run(
        'net-rel-3',
        'net-company-1',
        'net-contact-2',
        'employs',
        JSON.stringify({})
      );
    });

    it('should get entity network with depth 1', async () => {
      const result = await facade.getEntityNetwork('net-contact-1', 1);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      const network = result.data as EntityNetwork;
      expect(network.central_entity.id).toBe('net-contact-1');
      expect(network.connected_entities.length).toBe(2); // Email and Company
      expect(network.relations.length).toBe(2);
      expect(network.depth).toBe(1);
    });

    it('should get entity network with depth 2', async () => {
      const result = await facade.getEntityNetwork('net-contact-1', 2);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      const network = result.data as EntityNetwork;
      expect(network.central_entity.id).toBe('net-contact-1');
      // At depth 2, the network includes all entities reachable within 2 hops
      // and all relations between them (both directions)
      expect(network.connected_entities.length).toBeGreaterThanOrEqual(3); // Email, Company, Connected Contact
      expect(network.relations.length).toBeGreaterThanOrEqual(3);
    });

    it('should filter network by relation types', async () => {
      const result = await facade.getEntityNetwork('net-contact-1', 2, [
        'has_email',
      ]);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      const network = result.data as EntityNetwork;
      expect(
        network.relations.every((r) => r.relation_type === 'has_email')
      ).toBe(true);
      expect(network.connected_entities.length).toBe(1); // Only Email
    });

    it('should throw error for non-existent entity', async () => {
      const result = await facade.getEntityNetwork('non-existent-id', 1);

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('should handle entities with no connections', async () => {
      // Create isolated entity
      const isolatedStmt = db.instance.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, 1, 1.0)
      `);
      isolatedStmt.run(
        'isolated',
        'Contact',
        'Isolated Contact',
        JSON.stringify({})
      );

      const result = await facade.getEntityNetwork('isolated', 1);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      const network = result.data as EntityNetwork;
      expect(network.central_entity.id).toBe('isolated');
      expect(network.connected_entities.length).toBe(0);
      expect(network.relations.length).toBe(0);
    });
  });

  describe('Full-Text Search (FullTextSearchService)', () => {
    it('should return empty results when FTS not available', async () => {
      // FTS table may not be initialized in test environment
      const result = await facade.fullTextSearch('test query');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      // Should return empty array gracefully
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should filter by entity types', async () => {
      const result = await facade.fullTextSearch('test', ['Contact']);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should clear statement cache', () => {
      expect(() => facade.clearStatementCache()).not.toThrow();
    });

    // Seed entities directly via the raw better-sqlite3 instance so the
    // FTS sync triggers (created by execDDL) populate entities_fts.
    const seedContact = (id: string, name: string): void => {
      db.instance
        .prepare(
          `INSERT INTO entities (id, type, name, properties, is_current, confidence)
           VALUES (?, 'Contact', ?, '{}', 1, 1.0)`
        )
        .run(id, name);
    };

    it('initializes entities_fts virtual table and triggers', () => {
      // facade.initialize() (beforeEach) ran initializeFTS() → execDDL() for the
      // virtual table + three sync triggers. Assert they all exist.
      const ftsTable = db.instance
        .prepare(
          `SELECT name FROM sqlite_master WHERE type='table' AND name='entities_fts'`
        )
        .get() as { name: string } | undefined;
      expect(ftsTable).toBeDefined();
      expect(ftsTable!.name).toBe('entities_fts');

      const triggers = db.instance
        .prepare(
          `SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'entities_fts_%' ORDER BY name`
        )
        .all() as Array<{ name: string }>;
      const triggerNames = triggers.map((t) => t.name);
      expect(triggerNames).toContain('entities_fts_insert');
      expect(triggerNames).toContain('entities_fts_delete');
      expect(triggerNames).toContain('entities_fts_update');
    });

    it('returns FTS hits after entities are inserted', async () => {
      seedContact('fts-1', 'John Appleseed');
      seedContact('fts-2', 'Jane Bramble');

      // Exercises the rerouted ftsExists `await this.db.get(...)` check plus the
      // cached MATCH read path.
      const result = await facade.fullTextSearch('John');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBeGreaterThanOrEqual(1);
      const ids = result.data!.map((r) => r.entity.id);
      expect(ids).toContain('fts-1');
      expect(ids).not.toContain('fts-2');
      // FTS path attaches a rank-derived score.
      expect(result.data![0]).toHaveProperty('score');
    });

    it('matches a word that is still being typed', async () => {
      seedContact('fts-prefix-1', 'Olivia Schaerer');
      seedContact('fts-prefix-2', 'Jane Bramble');

      const result = await facade.fullTextSearch('Sch');

      expect(result.success).toBe(true);
      const ids = result.data!.map((r) => r.entity.id);
      expect(ids).toContain('fts-prefix-1');
      expect(ids).not.toContain('fts-prefix-2');
    });

    it('narrows on every typed word and never matches mid-word', async () => {
      seedContact('fts-prefix-3', 'Olivia Schaerer');
      seedContact('fts-prefix-4', 'Oliver Schmidt');

      const both = await facade.fullTextSearch('Oli Sch');
      expect(both.data!.map((r) => r.entity.id).sort()).toEqual([
        'fts-prefix-3',
        'fts-prefix-4',
      ]);

      const one = await facade.fullTextSearch('Olivia Sch');
      expect(one.data!.map((r) => r.entity.id)).toEqual(['fts-prefix-3']);

      const midWord = await facade.fullTextSearch('chaer');
      expect(midWord.data).toEqual([]);
    });

    it('treats operators and wildcards the user typed as plain text', async () => {
      seedContact('fts-prefix-5', 'Olivia Schaerer');

      for (const query of ['Sch*', 'Olivia OR', '"Sch', 'Sch-']) {
        const result = await facade.fullTextSearch(query);
        expect(result.success).toBe(true);
      }
      const starred = await facade.fullTextSearch('Sch*');
      expect(starred.data!.map((r) => r.entity.id)).toContain('fts-prefix-5');
    });

    it('rebuild repopulates FTS index consistently', async () => {
      seedContact('fts-rebuild-1', 'Rebuildable Contact');

      // Re-init a fresh service against the same db to drive initializeFTS()'s
      // rebuild branch (`await this.db.run("...VALUES('rebuild')")`) a second
      // time over an already-populated index.
      const wrapper = createDatabaseWrapper(db.instance);
      const fts = new FullTextSearchService(wrapper);
      await fts.initialize();

      const result = await fts.fullTextSearch('Rebuildable');
      expect(result.success).toBe(true);
      expect(result.data!.map((r) => r.entity.id)).toContain('fts-rebuild-1');
    });

    it('repopulate fallback honors is_current soft-delete', async () => {
      // One current and one soft-deleted entity.
      seedContact('fts-current', 'Currentville Person');
      db.instance
        .prepare(
          `INSERT INTO entities (id, type, name, properties, is_current, confidence)
           VALUES (?, 'Contact', ?, '{}', 0, 1.0)`
        )
        .run('fts-deleted', 'Deletedville Person');

      // Force the repopulate branch through IDatabaseAccess.run: clear the
      // external-content index, then run the same UNFILTERED INSERT…SELECT
      // that initializeFTS() routes through this.db.run — the index mirrors
      // the entities table (soft-deleted rows included); fullTextSearch
      // filters is_current = 1 at query time.
      // (External-content FTS5 tables are reset via the 'delete-all' command;
      // a bare DELETE corrupts the shadow tables.)
      const wrapper = createDatabaseWrapper(db.instance);
      await wrapper.run(
        `INSERT INTO entities_fts(entities_fts) VALUES('delete-all')`
      );
      await wrapper.run(
        `INSERT INTO entities_fts(rowid, id, name, properties)
         SELECT rowid, id, name, properties FROM entities`
      );

      const fts = new FullTextSearchService(wrapper);
      const currentResult = await fts.fullTextSearch('Currentville');
      expect(currentResult.success).toBe(true);
      expect(currentResult.data!.map((r) => r.entity.id)).toContain(
        'fts-current'
      );

      const deletedResult = await fts.fullTextSearch('Deletedville');
      expect(deletedResult.success).toBe(true);
      expect(deletedResult.data!.map((r) => r.entity.id)).not.toContain(
        'fts-deleted'
      );
    });

    it('falls back to delete-all + INSERT…SELECT repopulate when rebuild fails', async () => {
      // Seed one current and one soft-deleted entity on a fresh db. The
      // repopulate mirrors the whole entities table into the index; the
      // soft-deleted entity must still be excluded from search results by
      // the query-time is_current = 1 filter.
      const freshDb = await createTestDatabase({ mode: 'memory' });
      try {
        freshDb.instance
          .prepare(
            `INSERT INTO entities (id, type, name, properties, is_current, confidence)
             VALUES (?, 'Contact', ?, '{}', ?, 1.0)`
          )
          .run('repop-current', 'Repopulate Currentmark', 1);
        freshDb.instance
          .prepare(
            `INSERT INTO entities (id, type, name, properties, is_current, confidence)
             VALUES (?, 'Contact', ?, '{}', ?, 1.0)`
          )
          .run('repop-deleted', 'Repopulate Deletedmark', 0);

        // Wrapper that fails the rebuild command, forcing initializeFTS() into
        // the repopulate catch branch (the 'delete-all' clear + unfiltered
        // INSERT…SELECT on IDatabaseAccess.run).
        const wrapper = createDatabaseWrapper(freshDb.instance);
        const realRun = wrapper.run;
        wrapper.run = async (sql: string, params?: any[]) => {
          if (sql.includes("VALUES('rebuild')")) {
            throw new Error('forced rebuild failure');
          }
          return realRun(sql, params);
        };

        const fts = new FullTextSearchService(wrapper);
        await fts.initialize();

        const currentResult = await fts.fullTextSearch('Currentmark');
        expect(currentResult.success).toBe(true);
        expect(currentResult.data!.map((r) => r.entity.id)).toContain(
          'repop-current'
        );

        const deletedResult = await fts.fullTextSearch('Deletedmark');
        expect(deletedResult.success).toBe(true);
        expect(deletedResult.data!.map((r) => r.entity.id)).not.toContain(
          'repop-deleted'
        );
      } finally {
        await teardownTestDatabase(freshDb);
      }
    });
  });

  describe('Company Dashboard (EntitySearchService)', () => {
    beforeEach(async () => {
      const companyStmt = db.instance.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, 1, 1.0)
      `);
      companyStmt.run(
        'dash-company-1',
        'Company',
        'Alpha Corp',
        JSON.stringify({ domain: 'alpha.com', industry: 'Technology' })
      );
      companyStmt.run(
        'dash-company-2',
        'Company',
        'Beta Inc',
        JSON.stringify({ domain: 'beta.com', industry: 'Finance' })
      );
      companyStmt.run(
        'dash-company-3',
        'Company',
        'Gamma LLC',
        JSON.stringify({ domain: 'gamma.com', industry: 'Technology' })
      );

      const contactStmt = db.instance.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, 1, 1.0)
      `);
      contactStmt.run(
        'dash-contact-1',
        'Contact',
        'John Alpha',
        JSON.stringify({})
      );
      contactStmt.run(
        'dash-contact-2',
        'Contact',
        'Jane Alpha',
        JSON.stringify({})
      );
      contactStmt.run(
        'dash-contact-3',
        'Contact',
        'Bob Beta',
        JSON.stringify({})
      );

      const relationStmt = db.instance.prepare(`
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, ?, 1, 1.0)
      `);
      relationStmt.run(
        'dash-rel-1',
        'dash-contact-1',
        'dash-company-1',
        'works_at',
        JSON.stringify({})
      );
      relationStmt.run(
        'dash-rel-2',
        'dash-contact-2',
        'dash-company-1',
        'works_at',
        JSON.stringify({})
      );
      relationStmt.run(
        'dash-rel-3',
        'dash-contact-3',
        'dash-company-2',
        'works_at',
        JSON.stringify({})
      );
    });

    it('should get company dashboard with aggregated contact counts', async () => {
      const result = await facade.getCompanyDashboard();

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(3);

      // Alpha Corp should have 2 contacts
      const alphaCorp = result.data!.find((c) => c.name === 'Alpha Corp');
      expect(alphaCorp).toBeDefined();
      expect(alphaCorp!.contact_count).toBe(2);

      // Beta Inc should have 1 contact
      const betaInc = result.data!.find((c) => c.name === 'Beta Inc');
      expect(betaInc).toBeDefined();
      expect(betaInc!.contact_count).toBe(1);

      // Gamma LLC should have 0 contacts
      const gammaLLC = result.data!.find((c) => c.name === 'Gamma LLC');
      expect(gammaLLC).toBeDefined();
      expect(gammaLLC!.contact_count).toBe(0);
    });

    it('should filter dashboard by search term', async () => {
      const result = await facade.getCompanyDashboard({ search: 'Alpha' });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(1);
      expect(result.data![0].name).toBe('Alpha Corp');
    });

    it('should filter dashboard by industry', async () => {
      const result = await facade.getCompanyDashboard({
        industry: 'Technology',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(2);
      expect(result.data!.every((c) => c.industry === 'Technology')).toBe(true);
    });

    it('should order dashboard by name', async () => {
      const result = await facade.getCompanyDashboard({
        orderBy: 'name',
        orderDirection: 'ASC',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data![0].name).toBe('Alpha Corp');
      expect(result.data![1].name).toBe('Beta Inc');
      expect(result.data![2].name).toBe('Gamma LLC');
    });

    it('should order dashboard by contact count', async () => {
      const result = await facade.getCompanyDashboard({
        orderBy: 'contact_count',
        orderDirection: 'DESC',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data![0].name).toBe('Alpha Corp');
      expect(result.data![0].contact_count).toBe(2);
    });

    it('should paginate dashboard results', async () => {
      const page1 = await facade.getCompanyDashboard({
        limit: 2,
        offset: 0,
      });

      expect(page1.success).toBe(true);
      expect(page1.data!.length).toBe(2);

      const page2 = await facade.getCompanyDashboard({
        limit: 2,
        offset: 2,
      });

      expect(page2.success).toBe(true);
      expect(page2.data!.length).toBe(1);
    });
  });

  describe('Semantic Search Utilities', () => {
    it('should create search text from Contact properties', () => {
      const searchText = facade.createSearchTextFromProperties('Contact', {
        first_name: 'John',
        last_name: 'Doe',
        job_title: 'Engineer',
        company: 'Acme Corp',
        bio: 'Software engineer with 10 years experience',
      });

      expect(searchText).toContain('John');
      expect(searchText).toContain('Doe');
      expect(searchText).toContain('Engineer');
      expect(searchText).toContain('Acme Corp');
      expect(searchText).toContain('Software engineer');
    });

    it('should create search text from Company properties', () => {
      const searchText = facade.createSearchTextFromProperties('Company', {
        name: 'Acme Corp',
        description: 'Leading technology company',
        industry: 'Technology',
        location: 'San Francisco',
      });

      expect(searchText).toContain('Acme Corp');
      expect(searchText).toContain('Leading technology');
      expect(searchText).toContain('Technology');
      expect(searchText).toContain('San Francisco');
    });

    it('should handle missing properties gracefully', () => {
      const searchText = facade.createSearchTextFromProperties('Contact', {
        first_name: 'John',
      });

      expect(searchText).toBe('John');
    });

    it('should identify matching fields between entities', () => {
      const matches = facade.identifyMatchingFields(
        {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        {
          first_name: 'John',
          last_name: 'Smith',
          email: 'john@example.com',
        }
      );

      expect(matches).toContain('first_name');
      expect(matches).toContain('email');
      expect(matches).not.toContain('last_name');
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty search query', async () => {
      const result = await facade.search({
        query: '',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should handle special characters in search query', async () => {
      const result = await facade.search({
        query: "'; DROP TABLE entities; --",
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      // Should not throw SQL injection error
    });

    it('should handle very long search query', async () => {
      const longQuery = 'a'.repeat(1000);
      const result = await facade.search({
        query: longQuery,
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should handle search with zero limit', async () => {
      const result = await facade.search({
        query: 'test',
        limit: 0,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(0);
    });

    it('should handle search with large offset', async () => {
      const result = await facade.search({
        query: 'test',
        limit: 10,
        offset: 1000000,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(0);
    });

    it('should handle entity query with empty type array', async () => {
      const result = await facade.searchEntities({
        type: [],
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should handle finding duplicates with empty properties', async () => {
      const result = await facade.findDuplicates({
        entity_type: 'Contact',
        properties: {},
        similarity_threshold: 0.7,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });
  });

  describe('Service Delegation', () => {
    it('should delegate to FullTextSearchService', async () => {
      const result = await facade.fullTextSearch('test');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should delegate to SemanticSearchService for text creation', () => {
      const searchText = facade.createSearchTextFromProperties('Contact', {
        first_name: 'Test',
      });

      expect(typeof searchText).toBe('string');
    });

    it('should delegate to DuplicateSearchService', async () => {
      const result = await facade.findDuplicates({
        entity_type: 'Contact',
        properties: { first_name: 'Test' },
        similarity_threshold: 0.7,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should delegate to NetworkSearchService', async () => {
      // Create test entity first
      const entityStmt = db.instance.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, confidence)
        VALUES (?, ?, ?, ?, 1, 1.0)
      `);
      entityStmt.run(
        'delegate-test',
        'Contact',
        'Delegate Test',
        JSON.stringify({})
      );

      const result = await facade.getEntityNetwork('delegate-test', 1);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should delegate to EntitySearchService for universal search', async () => {
      const result = await facade.search({
        query: 'test',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should delegate to EntitySearchService for property search', async () => {
      const result = await facade.findByProperty(
        'Contact',
        'first_name',
        'Test'
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should delegate to EntitySearchService for entity query', async () => {
      const result = await facade.searchEntities({
        type: 'Contact',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should delegate to EntitySearchService for company dashboard', async () => {
      const result = await facade.getCompanyDashboard();

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should clear statement caches across services', () => {
      expect(() => facade.clearStatementCache()).not.toThrow();
    });
  });

  describe('Semantic Search (without vector services)', () => {
    it('should return empty results when vector services unavailable', async () => {
      const result = await facade.semanticSearch({
        query: 'software engineer',
        use_embeddings: true,
        similarity_threshold: 0.7,
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      // Should return empty array when vector services not available
      expect(result.data!.length).toBe(0);
    });

    it('should gracefully handle vector search requests without services', async () => {
      const results = await facade.vectorSemanticSearch({
        query: 'test query',
        use_embeddings: true,
        similarity_threshold: 0.8,
        limit: 5,
      });

      expect(Array.isArray(results)).toBe(true);
      expect(results.length).toBe(0);
    });

    it('should handle vector duplicate detection without services', async () => {
      const results = await facade.findVectorDuplicates(
        'Contact',
        { first_name: 'John' },
        0.7,
        10
      );

      expect(Array.isArray(results)).toBe(true);
      expect(results.length).toBe(0);
    });
  });
});
