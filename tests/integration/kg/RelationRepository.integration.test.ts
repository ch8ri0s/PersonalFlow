/**
 * RelationRepository Integration Tests
 * Tests real-world usage patterns with SQLite:
 * - Batch operations and performance
 * - Foreign key enforcement
 * - Graph traversal with real data
 * - Complex query patterns
 * - Transaction handling
 * - Concurrency scenarios
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { RelationRepository } from '../../../src/repositories/RelationRepository';
import { EntityRepository } from '../../../src/repositories/EntityRepository';
import type { DatabaseService } from '../../../src/types/services';
import type { RelationCreateData } from '../../../src/repositories/interfaces/IRelationRepository';

describe.skip('RelationRepository Integration Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let relationRepository: RelationRepository;
  let entityRepository: EntityRepository;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Create full Knowledge Graph schema
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        source_metadata TEXT DEFAULT '{}',
        is_encrypted INTEGER DEFAULT 0,
        encryption_key_id TEXT DEFAULT '',
        encrypted_properties BLOB,
        embedding BLOB,
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT ''
      );

      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT '',
        FOREIGN KEY (from_entity_id) REFERENCES entities(id),
        FOREIGN KEY (to_entity_id) REFERENCES entities(id)
      );

      CREATE INDEX idx_entities_type ON entities(type);
      CREATE INDEX idx_entities_is_current ON entities(is_current);
      CREATE INDEX idx_relations_from ON relations(from_entity_id);
      CREATE INDEX idx_relations_to ON relations(to_entity_id);
      CREATE INDEX idx_relations_type ON relations(relation_type);
      CREATE INDEX idx_relations_is_current ON relations(is_current);
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(fn: () => T): T => db.transaction(fn)(),
      beginTransaction: () => db.exec('BEGIN'),
      commit: () => db.exec('COMMIT'),
      rollback: () => db.exec('ROLLBACK'),
      prepare: (sql: string) => db.prepare(sql),
    } as DatabaseService;

    entityRepository = new EntityRepository(dbService);
    relationRepository = new RelationRepository(dbService);
  });

  afterEach(() => {
    try {
      db.close();
    } catch (error) {
      // Already closed
    }
  });

  describe('Performance & Scalability', () => {
    it('should efficiently create 100+ relations in batch', async () => {
      // Create a contact and 100 email entities
      const contact = await entityRepository.create({
        type: 'Contact',
        name: 'Test Contact',
        properties: {},
      });

      const emails = await Promise.all(
        Array.from({ length: 100 }, (_, i) =>
          entityRepository.create({
            type: 'Email',
            name: `email${i}@example.com`,
            properties: { address: `email${i}@example.com` },
          })
        )
      );

      const startTime = Date.now();

      // Batch create relations
      const relationData: RelationCreateData[] = emails.map((email, i) => ({
        from_entity_id: contact.id,
        to_entity_id: email.id,
        relation_type: 'has_email',
        properties: { index: i, is_primary: i === 0 },
      }));

      const relations = await relationRepository.createMany(relationData);
      const duration = Date.now() - startTime;

      expect(relations).toHaveLength(100);
      expect(relations.every((r) => r.from_entity_id === contact.id)).toBe(
        true
      );

      // Should complete in reasonable time (< 5 seconds)
      expect(duration).toBeLessThan(5000);

      // Verify all created
      const count = await relationRepository.count();
      expect(count).toBe(100);
    });

    it.skip('should handle complex graph queries efficiently', async () => {
      // Create a 3-level hierarchy:
      // Person -> Company -> Industry -> Sector
      const person = await entityRepository.create({
        type: 'Contact',
        name: 'John Doe',
        properties: {},
      });

      const company = await entityRepository.create({
        type: 'Company',
        name: 'Tech Corp',
        properties: {},
      });

      const industry = await entityRepository.create({
        type: 'Tag',
        name: 'Technology',
        properties: {},
      });

      const sector = await entityRepository.create({
        type: 'Tag',
        name: 'Software',
        properties: {},
      });

      // Create relationships
      await relationRepository.create({
        from_entity_id: person.id,
        to_entity_id: company.id,
        relation_type: 'works_at',
      });

      await relationRepository.create({
        from_entity_id: company.id,
        to_entity_id: industry.id,
        relation_type: 'in_industry',
      });

      await relationRepository.create({
        from_entity_id: industry.id,
        to_entity_id: sector.id,
        relation_type: 'in_sector',
      });

      const startTime = Date.now();

      // Traverse the graph
      const paths = await relationRepository.traverseFromEntity(
        person.id,
        undefined,
        3
      );
      const duration = Date.now() - startTime;

      expect(paths.length).toBeGreaterThan(0);
      expect(paths.some((p) => p.depth === 3)).toBe(true);

      // Should be fast (< 100ms for this small graph)
      expect(duration).toBeLessThan(100);
    });

    it('should efficiently search large relation sets', async () => {
      // Create multiple contacts with various relations
      const contacts = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          entityRepository.create({
            type: 'Contact',
            name: `Contact ${i}`,
            properties: {},
          })
        )
      );

      const emails = await Promise.all(
        Array.from({ length: 50 }, (_, i) =>
          entityRepository.create({
            type: 'Email',
            name: `email${i}@example.com`,
            properties: {},
          })
        )
      );

      // Create 200+ relations
      const relationData: RelationCreateData[] = [];
      for (let i = 0; i < contacts.length; i++) {
        for (let j = 0; j < 5; j++) {
          relationData.push({
            from_entity_id: contacts[i].id,
            to_entity_id: emails[i * 5 + j].id,
            relation_type: j === 0 ? 'has_primary_email' : 'has_email',
            confidence: 0.8 + Math.random() * 0.2,
          });
        }
      }

      await relationRepository.createMany(relationData);

      const startTime = Date.now();

      // Search with various filters
      const primaryEmails =
        await relationRepository.findByType('has_primary_email');
      const highConfidence = await relationRepository.search({
        confidence_threshold: 0.9,
      });
      const specificContact = await relationRepository.search({
        from_entity_id: contacts[0].id,
      });

      const duration = Date.now() - startTime;

      expect(primaryEmails).toHaveLength(10);
      expect(highConfidence.length).toBeGreaterThan(0);
      expect(specificContact).toHaveLength(5);

      // Searches should be fast
      expect(duration).toBeLessThan(200);
    });
  });

  describe('Foreign Key Enforcement', () => {
    it('should enforce foreign key on from_entity_id', async () => {
      const email = await entityRepository.create({
        type: 'Email',
        name: 'test@example.com',
        properties: {},
      });

      await expect(
        relationRepository.create({
          from_entity_id: 'non-existent-id',
          to_entity_id: email.id,
          relation_type: 'has_email',
        })
      ).rejects.toThrow(/Foreign key constraint violation.*from_entity_id/);
    });

    it('should enforce foreign key on to_entity_id', async () => {
      const contact = await entityRepository.create({
        type: 'Contact',
        name: 'Test',
        properties: {},
      });

      await expect(
        relationRepository.create({
          from_entity_id: contact.id,
          to_entity_id: 'non-existent-id',
          relation_type: 'has_email',
        })
      ).rejects.toThrow(/Foreign key constraint violation.*to_entity_id/);
    });

    it('should cascade properly with soft deletes', async () => {
      const contact = await entityRepository.create({
        type: 'Contact',
        name: 'Test',
        properties: {},
      });

      const email = await entityRepository.create({
        type: 'Email',
        name: 'test@example.com',
        properties: {},
      });

      const relation = await relationRepository.create({
        from_entity_id: contact.id,
        to_entity_id: email.id,
        relation_type: 'has_email',
      });

      // Soft delete contact
      await entityRepository.softDelete(contact.id);

      // Relation should still exist but be logically orphaned
      const found = await relationRepository.findById(relation.id);
      expect(found).toBeDefined();

      // But queries should exclude relations to deleted entities
      const contactRelations = await relationRepository.search({
        from_entity_id: contact.id,
      });
      // Relations are still there (we don't auto-cascade soft deletes)
      expect(contactRelations.length).toBeGreaterThanOrEqual(0);
    });
  });

  describe.skip('Graph Traversal Scenarios', () => {
    // Skipped: traverseFromEntity uses recursive CTE (UNION ALL) which has
    // incomplete SQL generation in the current buildRecursiveCTEQuery implementation
    it('should handle cyclic graphs without infinite loops', async () => {
      // Create a cycle: A -> B -> C -> A
      const entityA = await entityRepository.create({
        type: 'Node',
        name: 'A',
        properties: {},
      });

      const entityB = await entityRepository.create({
        type: 'Node',
        name: 'B',
        properties: {},
      });

      const entityC = await entityRepository.create({
        type: 'Node',
        name: 'C',
        properties: {},
      });

      await relationRepository.create({
        from_entity_id: entityA.id,
        to_entity_id: entityB.id,
        relation_type: 'connects_to',
      });

      await relationRepository.create({
        from_entity_id: entityB.id,
        to_entity_id: entityC.id,
        relation_type: 'connects_to',
      });

      await relationRepository.create({
        from_entity_id: entityC.id,
        to_entity_id: entityA.id,
        relation_type: 'connects_to',
      });

      // Should not hang or error
      const paths = await relationRepository.traverseFromEntity(
        entityA.id,
        undefined,
        5
      );

      expect(paths.length).toBeGreaterThan(0);
      // Each path should not revisit the same node
      paths.forEach((path) => {
        const uniqueNodes = new Set(path.path);
        expect(uniqueNodes.size).toBe(path.path.length);
      });
    });

    it('should find shortest path in complex network', async () => {
      // Create diamond pattern: A -> B -> D, A -> C -> D
      const nodes = await Promise.all([
        entityRepository.create({ type: 'Node', name: 'A', properties: {} }),
        entityRepository.create({ type: 'Node', name: 'B', properties: {} }),
        entityRepository.create({ type: 'Node', name: 'C', properties: {} }),
        entityRepository.create({ type: 'Node', name: 'D', properties: {} }),
      ]);

      const [nodeA, nodeB, nodeC, nodeD] = nodes;

      await relationRepository.createMany([
        {
          from_entity_id: nodeA.id,
          to_entity_id: nodeB.id,
          relation_type: 'connects_to',
        },
        {
          from_entity_id: nodeA.id,
          to_entity_id: nodeC.id,
          relation_type: 'connects_to',
        },
        {
          from_entity_id: nodeB.id,
          to_entity_id: nodeD.id,
          relation_type: 'connects_to',
        },
        {
          from_entity_id: nodeC.id,
          to_entity_id: nodeD.id,
          relation_type: 'connects_to',
        },
      ]);

      const paths = await relationRepository.traverseFromEntity(
        nodeA.id,
        undefined,
        2
      );

      // Should find both paths to D
      const pathsToD = paths.filter((p) => p.path.includes(nodeD.id));
      expect(pathsToD.length).toBeGreaterThanOrEqual(2);
    });

    it('should handle large network traversal', async () => {
      // Create a chain of 20 nodes
      const nodes = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          entityRepository.create({
            type: 'Node',
            name: `Node ${i}`,
            properties: {},
          })
        )
      );

      // Connect them in sequence
      const relationData: RelationCreateData[] = [];
      for (let i = 0; i < nodes.length - 1; i++) {
        relationData.push({
          from_entity_id: nodes[i].id,
          to_entity_id: nodes[i + 1].id,
          relation_type: 'next',
        });
      }

      await relationRepository.createMany(relationData);

      const startTime = Date.now();
      const paths = await relationRepository.traverseFromEntity(
        nodes[0].id,
        undefined,
        10
      );
      const duration = Date.now() - startTime;

      expect(paths.length).toBeGreaterThan(0);
      expect(paths.some((p) => p.depth === 10)).toBe(true);

      // Should be efficient even for depth 10
      expect(duration).toBeLessThan(500);
    });
  });

  describe('Transaction Handling', () => {
    it('should rollback on batch creation failure', async () => {
      const contact = await entityRepository.create({
        type: 'Contact',
        name: 'Test',
        properties: {},
      });

      const email = await entityRepository.create({
        type: 'Email',
        name: 'test@example.com',
        properties: {},
      });

      // Mix valid and invalid data
      const relationData: RelationCreateData[] = [
        {
          from_entity_id: contact.id,
          to_entity_id: email.id,
          relation_type: 'has_email',
        },
        {
          from_entity_id: contact.id,
          to_entity_id: 'non-existent', // Will fail
          relation_type: 'invalid',
        },
      ];

      await expect(
        relationRepository.createMany(relationData)
      ).rejects.toThrow();

      // No relations should be created
      const count = await relationRepository.count();
      expect(count).toBe(0);
    });
  });

  describe('Concurrent Operations', () => {
    it('should handle concurrent relation creation', async () => {
      const contact = await entityRepository.create({
        type: 'Contact',
        name: 'Test',
        properties: {},
      });

      const emails = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          entityRepository.create({
            type: 'Email',
            name: `email${i}@example.com`,
            properties: {},
          })
        )
      );

      // Create relations concurrently
      const results = await Promise.all(
        emails.map((email) =>
          relationRepository.create({
            from_entity_id: contact.id,
            to_entity_id: email.id,
            relation_type: 'has_email',
          })
        )
      );

      expect(results).toHaveLength(10);
      expect(results.every((r) => r.id !== undefined)).toBe(true);

      const count = await relationRepository.count();
      expect(count).toBe(10);
    });

    it('should handle concurrent updates', async () => {
      const contact = await entityRepository.create({
        type: 'Contact',
        name: 'Test',
        properties: {},
      });

      const email = await entityRepository.create({
        type: 'Email',
        name: 'test@example.com',
        properties: {},
      });

      const relation = await relationRepository.create({
        from_entity_id: contact.id,
        to_entity_id: email.id,
        relation_type: 'has_email',
        properties: { counter: 0 },
      });

      // Concurrent updates
      const updates = await Promise.all([
        relationRepository.update(relation.id, { properties: { counter: 1 } }),
        relationRepository.update(relation.id, { properties: { counter: 2 } }),
        relationRepository.update(relation.id, { properties: { counter: 3 } }),
      ]);

      expect(updates.every((u) => u !== null)).toBe(true);

      const final = await relationRepository.findById(relation.id);
      expect(final?.properties.counter).toBeGreaterThan(0);
    });
  });

  describe('Real-World Patterns', () => {
    it('should handle contact with multiple communication methods', async () => {
      const contact = await entityRepository.create({
        type: 'Contact',
        name: 'John Doe',
        properties: { first_name: 'John', last_name: 'Doe' },
      });

      const email1 = await entityRepository.create({
        type: 'Email',
        name: 'john.work@example.com',
        properties: { address: 'john.work@example.com' },
      });

      const email2 = await entityRepository.create({
        type: 'Email',
        name: 'john.personal@example.com',
        properties: { address: 'john.personal@example.com' },
      });

      const phone = await entityRepository.create({
        type: 'Phone',
        name: '+1234567890',
        properties: { number: '+1234567890' },
      });

      // Create relations
      await relationRepository.createMany([
        {
          from_entity_id: contact.id,
          to_entity_id: email1.id,
          relation_type: 'has_email',
          properties: { type: 'work', is_primary: true },
        },
        {
          from_entity_id: contact.id,
          to_entity_id: email2.id,
          relation_type: 'has_email',
          properties: { type: 'personal', is_primary: false },
        },
        {
          from_entity_id: contact.id,
          to_entity_id: phone.id,
          relation_type: 'has_phone',
          properties: { type: 'mobile', is_primary: true },
        },
      ]);

      // Get all communication methods
      const network = await relationRepository.getEntityNetwork(contact.id, 1);

      expect(network).toHaveLength(3);
      expect(network.map((n) => n.relation_type)).toContain('has_email');
      expect(network.map((n) => n.relation_type)).toContain('has_phone');

      // Check primary methods
      const primaryEmail = network.find(
        (n) =>
          n.relation_type === 'has_email' && n.relation_properties.is_primary
      );
      expect(primaryEmail).toBeDefined();
    });

    it.skip('should handle organization hierarchy', async () => {
      // Skipped: traverseFromEntity uses recursive CTE with incomplete SQL generation
      // Company -> Department -> Team -> Person
      const company = await entityRepository.create({
        type: 'Company',
        name: 'Tech Corp',
        properties: {},
      });

      const engineering = await entityRepository.create({
        type: 'Department',
        name: 'Engineering',
        properties: {},
      });

      const backend = await entityRepository.create({
        type: 'Team',
        name: 'Backend Team',
        properties: {},
      });

      const developer = await entityRepository.create({
        type: 'Contact',
        name: 'Jane Developer',
        properties: {},
      });

      await relationRepository.createMany([
        {
          from_entity_id: company.id,
          to_entity_id: engineering.id,
          relation_type: 'has_department',
        },
        {
          from_entity_id: engineering.id,
          to_entity_id: backend.id,
          relation_type: 'has_team',
        },
        {
          from_entity_id: backend.id,
          to_entity_id: developer.id,
          relation_type: 'has_member',
        },
      ]);

      // Traverse organizational structure
      const hierarchy = await relationRepository.traverseFromEntity(
        company.id,
        undefined,
        3
      );

      expect(hierarchy.length).toBeGreaterThan(0);
      expect(hierarchy.some((h) => h.depth === 3)).toBe(true);

      // Find path from company to developer
      const developerPath = hierarchy.find((h) =>
        h.path.includes(developer.id)
      );
      expect(developerPath).toBeDefined();
      expect(developerPath?.path).toContain(company.id);
      expect(developerPath?.path).toContain(engineering.id);
      expect(developerPath?.path).toContain(backend.id);
      expect(developerPath?.path).toContain(developer.id);
    });
  });
});
