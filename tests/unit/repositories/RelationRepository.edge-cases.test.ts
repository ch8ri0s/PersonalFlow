/**
 * RelationRepository Edge Cases and Additional Method Tests
 * Tests for missing method coverage, edge cases, and error handling:
 * - findFromEntity and findToEntity direct tests
 * - findDeleted with and without entity filter
 * - deleteAllForEntity method
 * - countByEntity method
 * - bidirectional search edge cases
 * - Graph traversal edge cases
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 for repository tests - we need the real implementation
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { RelationRepository } from '../../../src/repositories/RelationRepository';
import type { DatabaseService } from '../../../src/types/services';
import type {
  Relation,
  RelationCreateData,
} from '../../../src/repositories/interfaces/IRelationRepository';

describe('RelationRepository Additional Method Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: RelationRepository;

  // Helper to create test entities
  const createEntity = (type: string, name: string): string => {
    const id = `entity-${Date.now()}-${Math.random().toString(36).substring(7)}`;
    db.prepare(
      `
      INSERT INTO entities (id, type, name, properties, created_at, updated_at)
      VALUES (?, ?, ?, '{}', datetime('now'), datetime('now'))
    `
    ).run(id, type, name);
    return id;
  };

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Create entities table
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT ''
      );

      CREATE INDEX idx_entities_type ON entities(type);
      CREATE INDEX idx_entities_is_current ON entities(is_current);
    `);

    // Create relations table
    db.exec(`
      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        is_current INTEGER DEFAULT 1,
        valid_to DATETIME,
        deleted_at DATETIME,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT '',
        FOREIGN KEY (from_entity_id) REFERENCES entities(id),
        FOREIGN KEY (to_entity_id) REFERENCES entities(id)
      );

      CREATE INDEX idx_relations_from_entity ON relations(from_entity_id);
      CREATE INDEX idx_relations_to_entity ON relations(to_entity_id);
      CREATE INDEX idx_relations_type ON relations(relation_type);
      CREATE INDEX idx_relations_is_current ON relations(is_current);
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(fn: () => T): T => {
        const transactionFn = db.transaction(fn);
        return transactionFn();
      },
    } as DatabaseService;

    repository = new RelationRepository(dbService);
  });

  afterEach(() => {
    try {
      db.prepare('DELETE FROM relations').run();
      db.prepare('DELETE FROM entities').run();
      db.close();
    } catch (error) {
      // Database might already be closed
    }
  });

  describe('findFromEntity', () => {
    let contactId: string;
    let email1Id: string;
    let email2Id: string;
    let phoneId: string;

    beforeEach(async () => {
      contactId = createEntity('Contact', 'John Doe');
      email1Id = createEntity('Email', 'john@example.com');
      email2Id = createEntity('Email', 'john.doe@work.com');
      phoneId = createEntity('Phone', '+1234567890');

      await repository.create({
        from_entity_id: contactId,
        to_entity_id: email1Id,
        relation_type: 'has_email',
      });
      await repository.create({
        from_entity_id: contactId,
        to_entity_id: email2Id,
        relation_type: 'has_email',
      });
      await repository.create({
        from_entity_id: contactId,
        to_entity_id: phoneId,
        relation_type: 'has_phone',
      });
    });

    it('should find all relations from an entity', async () => {
      const relations = await repository.findFromEntity(contactId);
      expect(relations).toHaveLength(3);
      expect(relations.every((r) => r.from_entity_id === contactId)).toBe(true);
    });

    it('should filter by relation type', async () => {
      const relations = await repository.findFromEntity(contactId, {
        relation_type: 'has_email',
      });
      expect(relations).toHaveLength(2);
      expect(relations.every((r) => r.relation_type === 'has_email')).toBe(
        true
      );
    });

    it('should return empty array for entity with no outgoing relations', async () => {
      const relations = await repository.findFromEntity(email1Id);
      expect(relations).toHaveLength(0);
    });

    it('should return empty array for non-existent entity', async () => {
      const relations = await repository.findFromEntity('non-existent');
      expect(relations).toHaveLength(0);
    });

    it('should respect limit option', async () => {
      const relations = await repository.findFromEntity(contactId, {
        limit: 2,
      });
      expect(relations).toHaveLength(2);
    });
  });

  describe('findToEntity', () => {
    let contact1Id: string;
    let contact2Id: string;
    let companyId: string;

    beforeEach(async () => {
      contact1Id = createEntity('Contact', 'Alice');
      contact2Id = createEntity('Contact', 'Bob');
      companyId = createEntity('Company', 'Acme Corp');

      await repository.create({
        from_entity_id: contact1Id,
        to_entity_id: companyId,
        relation_type: 'works_at',
      });
      await repository.create({
        from_entity_id: contact2Id,
        to_entity_id: companyId,
        relation_type: 'works_at',
      });
    });

    it('should find all relations to an entity', async () => {
      const relations = await repository.findToEntity(companyId);
      expect(relations).toHaveLength(2);
      expect(relations.every((r) => r.to_entity_id === companyId)).toBe(true);
    });

    it('should filter by relation type', async () => {
      const relations = await repository.findToEntity(companyId, {
        relation_type: 'works_at',
      });
      expect(relations).toHaveLength(2);
    });

    it('should return empty array for entity with no incoming relations', async () => {
      const relations = await repository.findToEntity(contact1Id);
      expect(relations).toHaveLength(0);
    });
  });

  describe('findByEntityId (bidirectional)', () => {
    let contactId: string;
    let emailId: string;
    let companyId: string;

    beforeEach(async () => {
      contactId = createEntity('Contact', 'Test Contact');
      emailId = createEntity('Email', 'test@example.com');
      companyId = createEntity('Company', 'Test Company');

      // Contact -> Email (outgoing)
      await repository.create({
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
      });

      // Company -> Contact (incoming)
      await repository.create({
        from_entity_id: companyId,
        to_entity_id: contactId,
        relation_type: 'employs',
      });
    });

    it('should find both incoming and outgoing relations', async () => {
      const relations = await repository.findByEntityId(contactId);
      expect(relations).toHaveLength(2);
    });

    it('should include relations where entity is source', async () => {
      const relations = await repository.findByEntityId(contactId);
      const outgoing = relations.filter((r) => r.from_entity_id === contactId);
      expect(outgoing).toHaveLength(1);
    });

    it('should include relations where entity is target', async () => {
      const relations = await repository.findByEntityId(contactId);
      const incoming = relations.filter((r) => r.to_entity_id === contactId);
      expect(incoming).toHaveLength(1);
    });

    it('should return empty array for isolated entity', async () => {
      const isolatedId = createEntity('Contact', 'Isolated');
      const relations = await repository.findByEntityId(isolatedId);
      expect(relations).toHaveLength(0);
    });
  });

  describe('findBetweenEntities', () => {
    let entity1Id: string;
    let entity2Id: string;
    let entity3Id: string;

    beforeEach(async () => {
      entity1Id = createEntity('Contact', 'Entity 1');
      entity2Id = createEntity('Contact', 'Entity 2');
      entity3Id = createEntity('Contact', 'Entity 3');

      await repository.create({
        from_entity_id: entity1Id,
        to_entity_id: entity2Id,
        relation_type: 'knows',
      });
      await repository.create({
        from_entity_id: entity2Id,
        to_entity_id: entity1Id,
        relation_type: 'knows',
      });
    });

    it('should find relations in both directions (bidirectional=true)', async () => {
      const relations = await repository.findBetweenEntities(
        entity1Id,
        entity2Id,
        true
      );
      expect(relations).toHaveLength(2);
    });

    it('should find only directional relations (bidirectional=false)', async () => {
      const relations = await repository.findBetweenEntities(
        entity1Id,
        entity2Id,
        false
      );
      expect(relations).toHaveLength(1);
      expect(relations[0].from_entity_id).toBe(entity1Id);
    });

    it('should return empty array when no relations exist', async () => {
      const relations = await repository.findBetweenEntities(
        entity1Id,
        entity3Id,
        true
      );
      expect(relations).toHaveLength(0);
    });
  });

  describe('findDeleted', () => {
    let contactId: string;
    let email1Id: string;
    let email2Id: string;
    let relation1: Relation;
    let relation2: Relation;

    beforeEach(async () => {
      contactId = createEntity('Contact', 'Test Contact');
      email1Id = createEntity('Email', 'email1@example.com');
      email2Id = createEntity('Email', 'email2@example.com');

      relation1 = await repository.create({
        from_entity_id: contactId,
        to_entity_id: email1Id,
        relation_type: 'has_email',
      });
      relation2 = await repository.create({
        from_entity_id: contactId,
        to_entity_id: email2Id,
        relation_type: 'has_email',
      });

      // Soft delete one relation
      await repository.softDelete(relation1.id);
    });

    it('should find all deleted relations', async () => {
      const deleted = await repository.findDeleted();
      expect(deleted).toHaveLength(1);
      expect(deleted[0].id).toBe(relation1.id);
    });

    it('should filter deleted relations by entity ID', async () => {
      const deleted = await repository.findDeleted(contactId);
      expect(deleted).toHaveLength(1);
    });

    it('should return empty array when no deleted relations exist', async () => {
      // Restore the deleted relation
      await repository.restore(relation1.id);
      const deleted = await repository.findDeleted();
      expect(deleted).toHaveLength(0);
    });

    it('should return empty when filtering by entity with no deleted relations', async () => {
      const deleted = await repository.findDeleted(email2Id);
      expect(deleted).toHaveLength(0);
    });
  });

  describe('deleteAllForEntity', () => {
    let contactId: string;
    let email1Id: string;
    let email2Id: string;
    let phoneId: string;
    let otherContactId: string;

    beforeEach(async () => {
      contactId = createEntity('Contact', 'Main Contact');
      otherContactId = createEntity('Contact', 'Other Contact');
      email1Id = createEntity('Email', 'email1@example.com');
      email2Id = createEntity('Email', 'email2@example.com');
      phoneId = createEntity('Phone', '+1234567890');

      // Relations from main contact
      await repository.create({
        from_entity_id: contactId,
        to_entity_id: email1Id,
        relation_type: 'has_email',
      });
      await repository.create({
        from_entity_id: contactId,
        to_entity_id: email2Id,
        relation_type: 'has_email',
      });
      await repository.create({
        from_entity_id: contactId,
        to_entity_id: phoneId,
        relation_type: 'has_phone',
      });

      // Relation to main contact
      await repository.create({
        from_entity_id: otherContactId,
        to_entity_id: contactId,
        relation_type: 'knows',
      });
    });

    it('should delete all relations for an entity', async () => {
      const deletedCount = await repository.deleteAllForEntity(contactId);
      expect(deletedCount).toBe(4); // 3 outgoing + 1 incoming

      const remainingForEntity = await repository.findByEntityId(contactId);
      expect(remainingForEntity).toHaveLength(0);
    });

    it('should return 0 when entity has no relations', async () => {
      // Create a truly isolated entity with no relations
      const isolatedId = createEntity('Contact', 'Isolated Entity');
      const deletedCount = await repository.deleteAllForEntity(isolatedId);
      expect(deletedCount).toBe(0);
    });

    it('should not affect other independent relations', async () => {
      // Create a separate entity pair with its own relation
      const anotherContact = createEntity('Contact', 'Another Contact');
      const anotherEmail = createEntity('Email', 'another@example.com');
      await repository.create({
        from_entity_id: anotherContact,
        to_entity_id: anotherEmail,
        relation_type: 'has_email',
      });

      // Delete all relations for the main contact
      await repository.deleteAllForEntity(contactId);

      // The separate relation should still exist
      const remainingRelations =
        await repository.findFromEntity(anotherContact);
      expect(remainingRelations).toHaveLength(1);
    });
  });

  describe('countByEntity', () => {
    let contactId: string;
    let emailId: string;
    let phoneId: string;

    beforeEach(async () => {
      contactId = createEntity('Contact', 'Test Contact');
      emailId = createEntity('Email', 'test@example.com');
      phoneId = createEntity('Phone', '+1234567890');

      await repository.create({
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
      });
      await repository.create({
        from_entity_id: contactId,
        to_entity_id: phoneId,
        relation_type: 'has_phone',
      });
    });

    it('should count relations for entity with relations', async () => {
      const count = await repository.countByEntity(contactId);
      expect(count).toBe(2);
    });

    it('should return 0 for entity without relations', async () => {
      // Create a truly isolated entity with no relations
      const isolatedId = createEntity('Contact', 'Isolated Entity');
      const count = await repository.countByEntity(isolatedId);
      expect(count).toBe(0);
    });

    it('should return 0 for non-existent entity', async () => {
      const count = await repository.countByEntity('non-existent');
      expect(count).toBe(0);
    });

    it('should count both incoming and outgoing relations', async () => {
      const otherContactId = createEntity('Contact', 'Other');
      await repository.create({
        from_entity_id: otherContactId,
        to_entity_id: contactId,
        relation_type: 'knows',
      });

      const count = await repository.countByEntity(contactId);
      expect(count).toBe(3); // 2 outgoing + 1 incoming
    });
  });
});

describe('RelationRepository Graph Traversal Edge Cases', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: RelationRepository;

  const createEntity = (type: string, name: string): string => {
    const id = `entity-${Date.now()}-${Math.random().toString(36).substring(7)}`;
    db.prepare(
      `
      INSERT INTO entities (id, type, name, properties, created_at, updated_at)
      VALUES (?, ?, ?, '{}', datetime('now'), datetime('now'))
    `
    ).run(id, type, name);
    return id;
  };

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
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
        valid_to DATETIME,
        deleted_at DATETIME,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT '',
        FOREIGN KEY (from_entity_id) REFERENCES entities(id),
        FOREIGN KEY (to_entity_id) REFERENCES entities(id)
      );
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(fn: () => T): T => {
        const transactionFn = db.transaction(fn);
        return transactionFn();
      },
    } as DatabaseService;

    repository = new RelationRepository(dbService);
  });

  afterEach(() => {
    try {
      db.close();
    } catch (error) {
      // Database might already be closed
    }
  });

  describe('getEntityNetwork Edge Cases', () => {
    it('should handle entity with no relations', async () => {
      const isolatedId = createEntity('Contact', 'Isolated');
      const network = await repository.getEntityNetwork(isolatedId, 1);
      expect(network).toHaveLength(0);
    });

    it('should handle self-referencing relation', async () => {
      const entityId = createEntity('Node', 'Self Referencing');
      await repository.create({
        from_entity_id: entityId,
        to_entity_id: entityId,
        relation_type: 'self_reference',
      });

      const network = await repository.getEntityNetwork(entityId, 1);
      expect(network).toHaveLength(1);
      expect(network[0].related_entity_id).toBe(entityId);
    });

    it('should handle multiple relations between same entities', async () => {
      const entity1 = createEntity('Contact', 'Entity 1');
      const entity2 = createEntity('Contact', 'Entity 2');

      await repository.create({
        from_entity_id: entity1,
        to_entity_id: entity2,
        relation_type: 'knows',
      });
      await repository.create({
        from_entity_id: entity1,
        to_entity_id: entity2,
        relation_type: 'works_with',
      });

      const network = await repository.getEntityNetwork(entity1, 1);
      expect(network).toHaveLength(2);
    });

    it('should filter network by multiple relation types', async () => {
      const contactId = createEntity('Contact', 'Main');
      const email1Id = createEntity('Email', 'email1@example.com');
      const email2Id = createEntity('Email', 'email2@example.com');
      const phoneId = createEntity('Phone', '+123');

      await repository.create({
        from_entity_id: contactId,
        to_entity_id: email1Id,
        relation_type: 'has_email',
      });
      await repository.create({
        from_entity_id: contactId,
        to_entity_id: email2Id,
        relation_type: 'has_email',
      });
      await repository.create({
        from_entity_id: contactId,
        to_entity_id: phoneId,
        relation_type: 'has_phone',
      });

      const emailNetwork = await repository.getEntityNetwork(contactId, 1, [
        'has_email',
      ]);
      expect(emailNetwork).toHaveLength(2);
      expect(emailNetwork.every((n) => n.relation_type === 'has_email')).toBe(
        true
      );
    });
  });

  describe('traverseFromEntity Edge Cases', () => {
    it('should handle entity with no outgoing relations', async () => {
      const leafId = createEntity('Node', 'Leaf');
      const paths = await repository.traverseFromEntity(leafId, undefined, 3);
      expect(paths).toHaveLength(0);
    });

    it('should handle depth of 1', async () => {
      const node1 = createEntity('Node', 'Node 1');
      const node2 = createEntity('Node', 'Node 2');
      const node3 = createEntity('Node', 'Node 3');

      await repository.create({
        from_entity_id: node1,
        to_entity_id: node2,
        relation_type: 'next',
      });
      await repository.create({
        from_entity_id: node2,
        to_entity_id: node3,
        relation_type: 'next',
      });

      const paths = await repository.traverseFromEntity(node1, undefined, 1);
      expect(paths.every((p) => p.depth <= 1)).toBe(true);
    });

    it('should handle graph with multiple paths to same node', async () => {
      // Diamond pattern: A -> B -> D, A -> C -> D
      const nodeA = createEntity('Node', 'A');
      const nodeB = createEntity('Node', 'B');
      const nodeC = createEntity('Node', 'C');
      const nodeD = createEntity('Node', 'D');

      await repository.createMany([
        { from_entity_id: nodeA, to_entity_id: nodeB, relation_type: 'next' },
        { from_entity_id: nodeA, to_entity_id: nodeC, relation_type: 'next' },
        { from_entity_id: nodeB, to_entity_id: nodeD, relation_type: 'next' },
        { from_entity_id: nodeC, to_entity_id: nodeD, relation_type: 'next' },
      ]);

      const paths = await repository.traverseFromEntity(nodeA, undefined, 3);
      expect(paths.length).toBeGreaterThan(0);

      // Should find multiple paths to D
      const pathsToD = paths.filter(
        (p) => p.path.includes(nodeD) || p.relation.to_entity_id === nodeD
      );
      expect(pathsToD.length).toBeGreaterThanOrEqual(2);
    });

    it('should filter traversal by multiple relation types', async () => {
      const node1 = createEntity('Node', 'Node 1');
      const node2 = createEntity('Node', 'Node 2');
      const node3 = createEntity('Node', 'Node 3');

      await repository.create({
        from_entity_id: node1,
        to_entity_id: node2,
        relation_type: 'type_a',
      });
      await repository.create({
        from_entity_id: node1,
        to_entity_id: node3,
        relation_type: 'type_b',
      });

      const pathsA = await repository.traverseFromEntity(node1, ['type_a'], 2);
      expect(pathsA).toHaveLength(1);
      expect(pathsA[0].relation.relation_type).toBe('type_a');

      const pathsB = await repository.traverseFromEntity(node1, ['type_b'], 2);
      expect(pathsB).toHaveLength(1);
      expect(pathsB[0].relation.relation_type).toBe('type_b');
    });
  });

  describe('findShortestPath Edge Cases', () => {
    it('should return null when source equals target', async () => {
      const nodeId = createEntity('Node', 'Same');
      const path = await repository.findShortestPath(nodeId, nodeId, 5);
      // Path from node to itself - may return null or empty depending on implementation
      expect(path === null || path.length === 0).toBe(true);
    });

    it('should handle disconnected graphs', async () => {
      const node1 = createEntity('Node', 'Node 1');
      const node2 = createEntity('Node', 'Node 2');
      const node3 = createEntity('Node', 'Node 3');
      const node4 = createEntity('Node', 'Node 4');

      // Component 1: node1 -> node2
      await repository.create({
        from_entity_id: node1,
        to_entity_id: node2,
        relation_type: 'next',
      });

      // Component 2: node3 -> node4 (disconnected)
      await repository.create({
        from_entity_id: node3,
        to_entity_id: node4,
        relation_type: 'next',
      });

      const path = await repository.findShortestPath(node1, node4, 10);
      expect(path).toBeNull();
    });

    it('should find direct path (length 1)', async () => {
      const node1 = createEntity('Node', 'Node 1');
      const node2 = createEntity('Node', 'Node 2');

      await repository.create({
        from_entity_id: node1,
        to_entity_id: node2,
        relation_type: 'direct',
      });

      const path = await repository.findShortestPath(node1, node2, 5);
      expect(path).toHaveLength(1);
      expect(path?.[0].from_entity_id).toBe(node1);
      expect(path?.[0].to_entity_id).toBe(node2);
    });
  });

  describe('Relation Type Management Edge Cases', () => {
    it('should return empty array when no relation types exist', async () => {
      const types = await repository.getRelationTypes();
      expect(types).toHaveLength(0);
    });

    it('should return sorted relation types', async () => {
      const entity1 = createEntity('Node', 'Node 1');
      const entity2 = createEntity('Node', 'Node 2');

      await repository.create({
        from_entity_id: entity1,
        to_entity_id: entity2,
        relation_type: 'zebra',
      });
      await repository.create({
        from_entity_id: entity1,
        to_entity_id: entity2,
        relation_type: 'apple',
      });
      await repository.create({
        from_entity_id: entity1,
        to_entity_id: entity2,
        relation_type: 'mango',
      });

      const types = await repository.getRelationTypes();
      expect(types).toEqual(['apple', 'mango', 'zebra']);
    });

    it('should not include duplicate relation types', async () => {
      const entity1 = createEntity('Node', 'Node 1');
      const entity2 = createEntity('Node', 'Node 2');
      const entity3 = createEntity('Node', 'Node 3');

      await repository.create({
        from_entity_id: entity1,
        to_entity_id: entity2,
        relation_type: 'same_type',
      });
      await repository.create({
        from_entity_id: entity1,
        to_entity_id: entity3,
        relation_type: 'same_type',
      });

      const types = await repository.getRelationTypes();
      expect(types).toHaveLength(1);
      expect(types[0]).toBe('same_type');
    });
  });

  describe('existsBetween Edge Cases', () => {
    let entity1: string;
    let entity2: string;
    let entity3: string;

    beforeEach(async () => {
      entity1 = createEntity('Node', 'Entity 1');
      entity2 = createEntity('Node', 'Entity 2');
      entity3 = createEntity('Node', 'Entity 3');

      await repository.create({
        from_entity_id: entity1,
        to_entity_id: entity2,
        relation_type: 'type_a',
      });
    });

    it('should return true when relation exists (any type)', async () => {
      const exists = await repository.existsBetween(entity1, entity2);
      expect(exists).toBe(true);
    });

    it('should return true when specific relation type exists', async () => {
      const exists = await repository.existsBetween(entity1, entity2, 'type_a');
      expect(exists).toBe(true);
    });

    it('should return false when specific relation type does not exist', async () => {
      const exists = await repository.existsBetween(entity1, entity2, 'type_b');
      expect(exists).toBe(false);
    });

    it('should return false when no relation exists', async () => {
      const exists = await repository.existsBetween(entity1, entity3);
      expect(exists).toBe(false);
    });

    it('should check direction (not bidirectional by default)', async () => {
      // entity1 -> entity2 exists, but entity2 -> entity1 does not
      const exists = await repository.existsBetween(entity2, entity1);
      expect(exists).toBe(false);
    });

    it('should return false for soft-deleted relations', async () => {
      const relation = await repository.create({
        from_entity_id: entity1,
        to_entity_id: entity3,
        relation_type: 'will_delete',
      });

      await repository.softDelete(relation.id);

      const exists = await repository.existsBetween(entity1, entity3);
      expect(exists).toBe(false);
    });
  });
});

describe('RelationRepository Validation Edge Cases', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: RelationRepository;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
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
        valid_to DATETIME,
        deleted_at DATETIME,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT ''
      );
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(fn: () => T): T => {
        const transactionFn = db.transaction(fn);
        return transactionFn();
      },
    } as DatabaseService;

    repository = new RelationRepository(dbService);
  });

  afterEach(() => {
    try {
      db.close();
    } catch (error) {
      // Database might already be closed
    }
  });

  describe('validateRelation', () => {
    it('should accept valid relation data', async () => {
      const validation = await repository.validateRelation({
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        relation_type: 'has_email',
        properties: { is_primary: true },
        confidence: 0.9,
      });

      expect(validation.valid).toBe(true);
      expect(validation.errors).toHaveLength(0);
    });

    it('should reject empty from_entity_id', async () => {
      const validation = await repository.validateRelation({
        from_entity_id: '',
        to_entity_id: 'entity-2',
        relation_type: 'has_email',
      });

      expect(validation.valid).toBe(false);
      expect(validation.errors).toContain(
        'from_entity_id is required and must be a string'
      );
    });

    it('should reject empty to_entity_id', async () => {
      const validation = await repository.validateRelation({
        from_entity_id: 'entity-1',
        to_entity_id: '',
        relation_type: 'has_email',
      });

      expect(validation.valid).toBe(false);
      expect(validation.errors).toContain(
        'to_entity_id is required and must be a string'
      );
    });

    it('should reject empty relation_type', async () => {
      const validation = await repository.validateRelation({
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        relation_type: '',
      });

      expect(validation.valid).toBe(false);
      expect(validation.errors).toContain(
        'Relation type is required and must be a string'
      );
    });

    it('should reject confidence below 0', async () => {
      const validation = await repository.validateRelation({
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        relation_type: 'has_email',
        confidence: -0.5,
      });

      expect(validation.valid).toBe(false);
      expect(validation.errors).toContain(
        'Confidence must be a number between 0 and 1'
      );
    });

    it('should reject confidence above 1', async () => {
      const validation = await repository.validateRelation({
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        relation_type: 'has_email',
        confidence: 1.5,
      });

      expect(validation.valid).toBe(false);
      expect(validation.errors).toContain(
        'Confidence must be a number between 0 and 1'
      );
    });

    it('should accept confidence at boundary values (0 and 1)', async () => {
      const validationZero = await repository.validateRelation({
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        relation_type: 'has_email',
        confidence: 0,
      });

      const validationOne = await repository.validateRelation({
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        relation_type: 'has_email',
        confidence: 1,
      });

      expect(validationZero.valid).toBe(true);
      expect(validationOne.valid).toBe(true);
    });

    it('should reject non-object properties', async () => {
      const validation = await repository.validateRelation({
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        relation_type: 'has_email',
        properties: 'invalid' as any,
      });

      expect(validation.valid).toBe(false);
      expect(validation.errors.some((e) => e.includes('object'))).toBe(true);
    });

    it('should collect multiple validation errors', async () => {
      const validation = await repository.validateRelation({
        from_entity_id: '',
        to_entity_id: '',
        relation_type: '',
        confidence: 2,
      });

      expect(validation.valid).toBe(false);
      expect(validation.errors.length).toBeGreaterThanOrEqual(3);
    });
  });
});
