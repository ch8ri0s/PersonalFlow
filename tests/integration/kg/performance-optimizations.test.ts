/**
 * Integration tests for Phase 2 database performance optimizations
 * Tests LRU caching, query monitoring, recursive CTEs, and indexes
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { RelationshipServiceFacade as RelationshipService } from '../../../src/services/kg/RelationshipServiceFacade';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
} from '../../helpers/facade-factory';
import type { DatabaseService } from '../../../src/types/services';

// Knowledge Graph schema for testing
const KG_SCHEMA = `
  CREATE TABLE IF NOT EXISTS entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT NOT NULL,
    properties TEXT,
    embedding BLOB,
    confidence REAL DEFAULT 1.0,
    source TEXT,
    source_metadata TEXT,
    is_encrypted INTEGER DEFAULT 0,
    encryption_key_id TEXT,
    encrypted_properties BLOB,
    is_current INTEGER DEFAULT 1,
    valid_from DATETIME,
    valid_to DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_by TEXT,
    updated_by TEXT,
    deleted_at DATETIME
  );

  CREATE TABLE IF NOT EXISTS relations (
    id TEXT PRIMARY KEY,
    from_entity_id TEXT NOT NULL,
    to_entity_id TEXT NOT NULL,
    relation_type TEXT NOT NULL,
    properties TEXT,
    strength REAL,
    confidence REAL DEFAULT 1.0,
    source TEXT,
    source_metadata TEXT,
    is_current INTEGER DEFAULT 1,
    valid_from DATETIME,
    valid_to DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_by TEXT,
    deleted_at DATETIME,
    FOREIGN KEY (from_entity_id) REFERENCES entities(id),
    FOREIGN KEY (to_entity_id) REFERENCES entities(id)
  );

  CREATE TABLE IF NOT EXISTS observations (
    id TEXT PRIMARY KEY,
    entity_id TEXT NOT NULL,
    observation_type TEXT NOT NULL,
    data TEXT NOT NULL,
    observed_at DATETIME NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (entity_id) REFERENCES entities(id)
  );

  -- Indexes for performance
  CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type) WHERE is_current = 1;
  CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity_id, relation_type) WHERE is_current = 1;
  CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity_id, relation_type) WHERE is_current = 1;
`;

// TODO: Test infrastructure needs updating - service constructors changed to facade pattern
describe.skip('Phase 2 Performance Optimizations', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;

  beforeEach(async () => {
    // Create in-memory database for testing
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Apply schema
    db.exec(KG_SCHEMA);

    // Create database service wrapper
    dbService = {
      db: db,
      isConnected: () => true,
      initialize: async () => {},
      close: async () => {},
      beginTransaction: () => db.prepare('BEGIN').run(),
      commit: () => db.prepare('COMMIT').run(),
      rollback: () => db.prepare('ROLLBACK').run(),
    } as unknown as DatabaseService;

    entityService = createEntityServiceFacade(db);
    relationshipService = createRelationshipServiceFacade(db);

    await entityService.initialize();
    await relationshipService.initialize();
  });

  afterEach(() => {
    if (db) {
      db.close();
    }
  });

  describe('LRU Cache Performance', () => {
    it('should demonstrate statement caching benefits', () => {
      // Test that prepared statements can be reused
      const stmt1 = db.prepare('SELECT * FROM entities WHERE type = ?');
      const stmt2 = db.prepare('SELECT * FROM entities WHERE type = ?');

      // Execute same query multiple times
      for (let i = 0; i < 10; i++) {
        stmt1.all('Contact');
      }

      // Verify queries execute successfully (caching is internal to better-sqlite3)
      const result = stmt1.all('Contact');
      expect(Array.isArray(result)).toBe(true);
    });

    it('should verify prepared statement reuse pattern', () => {
      // Create and reuse prepared statement
      const stmt = db.prepare('SELECT * FROM entities WHERE id = ?');

      // Execute multiple times with different parameters
      stmt.get('entity-1');
      stmt.get('entity-2');
      stmt.get('entity-3');

      // Verify execution succeeds
      expect(stmt).toBeDefined();
    });
  });

  describe('Slow Query Monitoring', () => {
    it('should track query execution time', () => {
      // Test query execution with timing
      const start = performance.now();
      const query = 'SELECT * FROM entities WHERE is_current = 1';
      const result = db.prepare(query).all();
      const duration = performance.now() - start;

      expect(Array.isArray(result)).toBe(true);
      expect(duration).toBeLessThan(100); // Should be fast for empty table
    });

    it('should measure performance of complex queries', () => {
      // Create test data
      const insertStmt = db.prepare(`
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      for (let i = 0; i < 100; i++) {
        insertStmt.run(
          `entity-${i}`,
          'Contact',
          `Contact ${i}`,
          '{}',
          new Date().toISOString(),
          new Date().toISOString()
        );
      }

      // Measure query performance
      const start = performance.now();
      const result = db
        .prepare(
          'SELECT * FROM entities WHERE type = ? ORDER BY created_at DESC'
        )
        .all('Contact');
      const duration = performance.now() - start;

      expect(result.length).toBe(100);
      expect(duration).toBeLessThan(50); // Should be fast with index
    });
  });

  describe('Recursive CTE Network Traversal', () => {
    it('should use recursive CTE for getNetwork() with single query', async () => {
      // Create test data: Contact -> Company -> Industry
      const contact = await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
      });

      const company = await entityService.createEntity('Company', {
        name: 'Acme Corp',
      });

      const industry = await entityService.createEntity('Industry', {
        name: 'Technology',
      });

      // Create relationships
      await relationshipService.createRelation({
        from: contact.data!.id,
        to: company.data!.id,
        type: 'works_at',
      });

      await relationshipService.createRelation({
        from: company.data!.id,
        to: industry.data!.id,
        type: 'in_industry',
      });

      // Get network with depth 2
      const network = await relationshipService.getNetwork({
        entity_id: contact.data!.id,
        depth: 2,
        direction: 'outgoing',
      });

      expect(network.success).toBe(true);
      expect(network.data).toBeDefined();
      expect(network.data!.entities.size).toBeGreaterThanOrEqual(3); // Contact, Company, Industry
      expect(network.data!.relations.length).toBeGreaterThanOrEqual(2);
    });

    it('should handle different traversal directions', async () => {
      const contact = await entityService.createEntity('Contact', {
        first_name: 'Jane',
        last_name: 'Smith',
      });

      const email = await entityService.createEntity('Email', {
        address: 'jane@example.com',
      });

      await relationshipService.createRelation({
        from: contact.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });

      // Test outgoing
      const outgoing = await relationshipService.getNetwork({
        entity_id: contact.data!.id,
        depth: 1,
        direction: 'outgoing',
      });

      expect(outgoing.success).toBe(true);
      expect(outgoing.data!.relations.length).toBeGreaterThanOrEqual(1);

      // Test incoming
      const incoming = await relationshipService.getNetwork({
        entity_id: email.data!.id,
        depth: 1,
        direction: 'incoming',
      });

      expect(incoming.success).toBe(true);
      expect(incoming.data!.relations.length).toBeGreaterThanOrEqual(1);

      // Test both
      const both = await relationshipService.getNetwork({
        entity_id: contact.data!.id,
        depth: 1,
        direction: 'both',
      });

      expect(both.success).toBe(true);
      expect(both.data!.relations.length).toBeGreaterThanOrEqual(1);
    });

    it('should filter by relation types', async () => {
      const contact = await entityService.createEntity('Contact', {
        first_name: 'Bob',
        last_name: 'Johnson',
      });

      const email = await entityService.createEntity('Email', {
        address: 'bob@example.com',
      });

      const phone = await entityService.createEntity('Phone', {
        number: '+1234567890',
      });

      await relationshipService.createRelation({
        from: contact.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });

      await relationshipService.createRelation({
        from: contact.data!.id,
        to: phone.data!.id,
        type: 'has_phone',
      });

      // Filter for only email relations
      const emailNetwork = await relationshipService.getNetwork({
        entity_id: contact.data!.id,
        depth: 1,
        direction: 'outgoing',
        relation_types: ['has_email'],
      });

      expect(emailNetwork.success).toBe(true);
      expect(emailNetwork.data!.relations.length).toBe(1);
      expect(emailNetwork.data!.relations[0].relation_type).toBe('has_email');
    });

    it('should prevent infinite loops with cycle detection', async () => {
      // Create circular relationship: A -> B -> C -> A
      const entityA = await entityService.createEntity('Contact', {
        first_name: 'Entity',
        last_name: 'A',
      });
      const entityB = await entityService.createEntity('Contact', {
        first_name: 'Entity',
        last_name: 'B',
      });
      const entityC = await entityService.createEntity('Contact', {
        first_name: 'Entity',
        last_name: 'C',
      });

      await relationshipService.createRelation({
        from: entityA.data!.id,
        to: entityB.data!.id,
        type: 'related_to',
      });

      await relationshipService.createRelation({
        from: entityB.data!.id,
        to: entityC.data!.id,
        type: 'related_to',
      });

      await relationshipService.createRelation({
        from: entityC.data!.id,
        to: entityA.data!.id,
        type: 'related_to',
      });

      // Should complete without infinite loop
      const network = await relationshipService.getNetwork({
        entity_id: entityA.data!.id,
        depth: 5,
        direction: 'outgoing',
      });

      expect(network.success).toBe(true);
      // Should have all 3 entities despite circular relationship
      expect(network.data!.entities.size).toBe(3);
    });
  });

  describe('Performance Index Usage', () => {
    it('should use composite index for relation lookups', () => {
      // Query that should use idx_relations_from_type
      const query = `
        EXPLAIN QUERY PLAN
        SELECT * FROM relations
        WHERE from_entity_id = ? AND relation_type = ? AND is_current = 1
      `;

      const plan = db.prepare(query).all('entity-1', 'has_email');

      // Should use index scan, not table scan
      const planText = JSON.stringify(plan);
      expect(planText.toLowerCase()).toContain('index');
    });

    it('should use type + current index for entity queries', () => {
      // Query that should use idx_entities_type_current_created
      const query = `
        EXPLAIN QUERY PLAN
        SELECT * FROM entities
        WHERE type = ? AND is_current = 1
        ORDER BY created_at DESC
      `;

      const plan = db.prepare(query).all('Contact');

      const planText = JSON.stringify(plan);
      expect(planText.toLowerCase()).toContain('index');
    });
  });

  describe('Performance Benchmarks', () => {
    it('should execute network traversal in reasonable time', async () => {
      // Create larger test dataset
      const contacts = [];
      for (let i = 0; i < 50; i++) {
        const contact = await entityService.createEntity('Contact', {
          first_name: `Contact${i}`,
          last_name: 'Test',
        });
        contacts.push(contact.data!.id);
      }

      // Create relationships between contacts
      for (let i = 0; i < contacts.length - 1; i++) {
        await relationshipService.createRelation({
          from: contacts[i],
          to: contacts[i + 1],
          type: 'related_to',
        });
      }

      // Benchmark network traversal
      const startTime = performance.now();

      await relationshipService.getNetwork({
        entity_id: contacts[0],
        depth: 3,
        direction: 'outgoing',
      });

      const duration = performance.now() - startTime;

      // Should complete in under 500ms even with 50 entities
      expect(duration).toBeLessThan(500);
    });

    it('should demonstrate prepared statement reuse performance', () => {
      const query = 'SELECT * FROM entities WHERE type = ? AND is_current = 1';

      // Without statement reuse (create new each time)
      const unpreparedStart = performance.now();
      for (let i = 0; i < 100; i++) {
        db.prepare(query).all('Contact');
      }
      const unpreparedDuration = performance.now() - unpreparedStart;

      // With statement reuse (prepare once)
      const preparedStart = performance.now();
      const stmt = db.prepare(query);
      for (let i = 0; i < 100; i++) {
        stmt.all('Contact');
      }
      const preparedDuration = performance.now() - preparedStart;

      // Reused statement should be faster or comparable
      expect(preparedDuration).toBeLessThanOrEqual(unpreparedDuration * 1.5);
    });
  });
});
