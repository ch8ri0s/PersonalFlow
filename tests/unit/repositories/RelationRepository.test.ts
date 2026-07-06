/**
 * RelationRepository Unit Tests
 * Tests for Knowledge Graph relation repository covering:
 * - Relation CRUD operations
 * - Foreign key validation
 * - Relation search and filtering
 * - Graph traversal (network, recursive CTE)
 * - Soft delete and restore
 * - Relation validation
 * - Error handling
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

describe('RelationRepository', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: RelationRepository;

  beforeEach(() => {
    // Create in-memory database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Create entities table (required for foreign keys)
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

    // Create relations table with KG schema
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

    // Create database service wrapper
    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(fn: () => T): T => {
        // Use SQLite's transaction wrapper
        const transactionFn = db.transaction(fn);
        return transactionFn();
      },
    } as DatabaseService;

    // Create repository instance
    repository = new RelationRepository(dbService);
  });

  afterEach(() => {
    try {
      // Clear all data before closing
      db.prepare('DELETE FROM relations').run();
      db.prepare('DELETE FROM entities').run();
      db.close();
    } catch (error) {
      // Database might already be closed
    }
  });

  // Helper function to create test entities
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

  describe('Relation Creation', () => {
    let contactId: string;
    let emailId: string;

    beforeEach(() => {
      contactId = createEntity('Contact', 'John Doe');
      emailId = createEntity('Email', 'john@example.com');
    });

    it('should create relation with required fields', async () => {
      const createData: RelationCreateData = {
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
        properties: { is_primary: true },
      };

      const relation = await repository.create(createData);

      expect(relation.id).toBeDefined();
      expect(relation.from_entity_id).toBe(contactId);
      expect(relation.to_entity_id).toBe(emailId);
      expect(relation.relation_type).toBe('has_email');
      expect(relation.properties.is_primary).toBe(true);
      expect(relation.confidence).toBe(1.0);
      expect(relation.is_current).toBe(true);
      expect(relation.created_at).toBeInstanceOf(Date);
      expect(relation.updated_at).toBeInstanceOf(Date);
    });

    it('should create relation with optional fields', async () => {
      const createData: RelationCreateData = {
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
        properties: { verified: true },
        confidence: 0.85,
        source: 'import',
        created_by: 'user-123',
        updated_by: 'user-123',
      };

      const relation = await repository.create(createData);

      expect(relation.confidence).toBe(0.85);
      expect(relation.source).toBe('import');
      expect(relation.created_by).toBe('user-123');
    });

    it('should enforce foreign key constraint on from_entity_id', async () => {
      const createData: RelationCreateData = {
        from_entity_id: 'non-existent-id',
        to_entity_id: emailId,
        relation_type: 'has_email',
      };

      await expect(repository.create(createData)).rejects.toThrow(
        /Foreign key constraint violation.*from_entity_id/
      );
    });

    it('should enforce foreign key constraint on to_entity_id', async () => {
      const createData: RelationCreateData = {
        from_entity_id: contactId,
        to_entity_id: 'non-existent-id',
        relation_type: 'has_email',
      };

      await expect(repository.create(createData)).rejects.toThrow(
        /Foreign key constraint violation.*to_entity_id/
      );
    });

    it('should validate relation data before creation', async () => {
      const createData: any = {
        from_entity_id: contactId,
        to_entity_id: emailId,
        // Missing relation_type
      };

      await expect(repository.create(createData)).rejects.toThrow(
        /Relation validation failed/
      );
    });

    it('should create multiple relations in transaction', async () => {
      const companyId = createEntity('Company', 'Acme Corp');
      const phoneId = createEntity('Phone', '+1234567890');

      const createDataArray: RelationCreateData[] = [
        {
          from_entity_id: contactId,
          to_entity_id: emailId,
          relation_type: 'has_email',
        },
        {
          from_entity_id: contactId,
          to_entity_id: phoneId,
          relation_type: 'has_phone',
        },
        {
          from_entity_id: contactId,
          to_entity_id: companyId,
          relation_type: 'works_at',
        },
      ];

      const relations = await repository.createMany(createDataArray);

      expect(relations).toHaveLength(3);
      expect(relations[0].relation_type).toBe('has_email');
      expect(relations[2].relation_type).toBe('works_at');

      const count = await repository.count();
      expect(count).toBe(3);
    });

    it('should handle empty array in createMany', async () => {
      const relations = await repository.createMany([]);
      expect(relations).toHaveLength(0);
    });

    it('should rollback transaction on createMany failure', async () => {
      const createDataArray: RelationCreateData[] = [
        {
          from_entity_id: contactId,
          to_entity_id: emailId,
          relation_type: 'has_email',
        },
        {
          from_entity_id: contactId,
          to_entity_id: 'non-existent-id', // Will fail
          relation_type: 'invalid',
        },
      ];

      await expect(repository.createMany(createDataArray)).rejects.toThrow();

      const count = await repository.count();
      expect(count).toBe(0); // No relations should be created
    });
  });

  describe('Relation Retrieval', () => {
    let contactId: string;
    let emailId: string;
    let testRelation: Relation;

    beforeEach(async () => {
      contactId = createEntity('Contact', 'Test Contact');
      emailId = createEntity('Email', 'test@example.com');

      testRelation = await repository.create({
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
        properties: { is_primary: true, verified: true },
      });
    });

    it('should find relation by ID', async () => {
      const found = await repository.findById(testRelation.id);

      expect(found).toBeDefined();
      expect(found?.id).toBe(testRelation.id);
      expect(found?.from_entity_id).toBe(contactId);
      expect(found?.to_entity_id).toBe(emailId);
      expect(found?.properties.is_primary).toBe(true);
    });

    it('should return null for non-existent ID', async () => {
      const found = await repository.findById('non-existent-id');
      expect(found).toBeNull();
    });

    it('should throw error for invalid ID', async () => {
      await expect(repository.findById('')).rejects.toThrow(
        /Invalid relation ID/
      );
    });

    it('should find multiple relations by IDs', async () => {
      const phoneId = createEntity('Phone', '+1234567890');
      const relation2 = await repository.create({
        from_entity_id: contactId,
        to_entity_id: phoneId,
        relation_type: 'has_phone',
      });

      const found = await repository.findByIds([testRelation.id, relation2.id]);

      expect(found).toHaveLength(2);
      expect(found.map((r) => r.id).sort()).toEqual(
        [testRelation.id, relation2.id].sort()
      );
    });

    it('should return empty array for empty IDs', async () => {
      const found = await repository.findByIds([]);
      expect(found).toHaveLength(0);
    });

    it('should not find soft-deleted relations by default', async () => {
      await repository.softDelete(testRelation.id);

      const found = await repository.findById(testRelation.id);
      expect(found).toBeNull();
    });
  });

  describe('Relation Update', () => {
    let contactId: string;
    let emailId: string;
    let testRelation: Relation;

    beforeEach(async () => {
      contactId = createEntity('Contact', 'Original Contact');
      emailId = createEntity('Email', 'original@example.com');

      testRelation = await repository.create({
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
        properties: { is_primary: false },
        confidence: 1.0,
      });
    });

    it('should update relation properties', async () => {
      const updated = await repository.update(testRelation.id, {
        properties: { is_primary: true, verified: true },
      });

      expect(updated).toBeDefined();
      expect(updated?.properties.is_primary).toBe(true);
      expect(updated?.properties.verified).toBe(true);
    });

    it('should update relation confidence', async () => {
      const updated = await repository.update(testRelation.id, {
        confidence: 0.75,
      });

      expect(updated).toBeDefined();
      expect(updated?.confidence).toBe(0.75);
    });

    it('should update relation type', async () => {
      const updated = await repository.update(testRelation.id, {
        relation_type: 'had_email',
      });

      expect(updated).toBeDefined();
      expect(updated?.relation_type).toBe('had_email');
    });

    it('should handle empty update data', async () => {
      const updated = await repository.update(testRelation.id, {});

      expect(updated).toBeDefined();
      expect(updated?.from_entity_id).toBe(testRelation.from_entity_id);
    });

    it('should return null when updating non-existent relation', async () => {
      const updated = await repository.update('non-existent', {
        properties: { test: true },
      });
      expect(updated).toBeNull();
    });

    it('should throw error for invalid relation ID', async () => {
      await expect(repository.update('', { properties: {} })).rejects.toThrow(
        /Invalid relation ID/
      );
    });

    it('should not update soft-deleted relations', async () => {
      await repository.softDelete(testRelation.id);

      const updated = await repository.update(testRelation.id, {
        properties: { test: true },
      });
      expect(updated).toBeNull();
    });

    it('should reject updates to disallowed fields', async () => {
      await expect(
        repository.update(testRelation.id, { from_entity_id: 'new-id' } as any)
      ).rejects.toThrow(/Invalid field for update/);
    });
  });

  describe('Relation Deletion', () => {
    let contactId: string;
    let emailId: string;
    let testRelation: Relation;

    beforeEach(async () => {
      contactId = createEntity('Contact', 'To Delete');
      emailId = createEntity('Email', 'delete@example.com');

      testRelation = await repository.create({
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
      });
    });

    it('should soft delete relation', async () => {
      const deleted = await repository.softDelete(testRelation.id);
      expect(deleted).toBe(true);

      const found = await repository.findById(testRelation.id);
      expect(found).toBeNull();
    });

    it('should return false when soft deleting non-existent relation', async () => {
      const deleted = await repository.softDelete('non-existent');
      expect(deleted).toBe(false);
    });

    it('should restore soft-deleted relation', async () => {
      await repository.softDelete(testRelation.id);
      const restored = await repository.restore(testRelation.id);

      expect(restored).toBe(true);

      const found = await repository.findById(testRelation.id);
      expect(found).toBeDefined();
      expect(found?.id).toBe(testRelation.id);
    });

    it('should write all tombstone columns on soft delete', async () => {
      await repository.softDelete(testRelation.id);

      const row = db
        .prepare(
          'SELECT is_current, deleted_at, valid_to FROM relations WHERE id = ?'
        )
        .get(testRelation.id) as {
        is_current: number;
        deleted_at: string | null;
        valid_to: string | null;
      };

      expect(row.is_current).toBe(0);
      expect(row.deleted_at).not.toBeNull();
      expect(row.valid_to).not.toBeNull();
    });

    it('should allow re-creating the same relation after soft delete', async () => {
      // Production defines this partial UNIQUE index (migration 20251108);
      // the slot is only freed if soft delete writes deleted_at.
      db.exec(`
        CREATE UNIQUE INDEX idx_relations_unique_active
        ON relations(from_entity_id, to_entity_id, relation_type)
        WHERE deleted_at IS NULL
      `);

      await repository.softDelete(testRelation.id);

      const recreated = await repository.create({
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
      });
      expect(recreated.id).toBeDefined();
    });
  });

  describe('Relation Search', () => {
    let contact1Id: string;
    let contact2Id: string;
    let email1Id: string;
    let email2Id: string;
    let companyId: string;

    beforeEach(async () => {
      contact1Id = createEntity('Contact', 'Alice Smith');
      contact2Id = createEntity('Contact', 'Bob Johnson');
      email1Id = createEntity('Email', 'alice@example.com');
      email2Id = createEntity('Email', 'bob@example.com');
      companyId = createEntity('Company', 'Acme Corp');

      await repository.create({
        from_entity_id: contact1Id,
        to_entity_id: email1Id,
        relation_type: 'has_email',
        confidence: 0.95,
      });

      await repository.create({
        from_entity_id: contact2Id,
        to_entity_id: email2Id,
        relation_type: 'has_email',
        confidence: 0.85,
      });

      await repository.create({
        from_entity_id: contact1Id,
        to_entity_id: companyId,
        relation_type: 'works_at',
        confidence: 1.0,
      });
    });

    it('should search by relation type', async () => {
      const hasEmailRelations = await repository.findByType('has_email');
      expect(hasEmailRelations).toHaveLength(2);
      expect(
        hasEmailRelations.every((r) => r.relation_type === 'has_email')
      ).toBe(true);
    });

    it('should search by multiple relation types', async () => {
      const relations = await repository.findByTypes(['has_email', 'works_at']);
      expect(relations).toHaveLength(3);
    });

    it('should search by from_entity_id', async () => {
      const results = await repository.search({ from_entity_id: contact1Id });
      expect(results).toHaveLength(2);
      expect(results.every((r) => r.from_entity_id === contact1Id)).toBe(true);
    });

    it('should search by to_entity_id', async () => {
      const results = await repository.search({ to_entity_id: email1Id });
      expect(results).toHaveLength(1);
      expect(results[0].to_entity_id).toBe(email1Id);
    });

    it('should search with confidence threshold', async () => {
      const results = await repository.search({ confidence_threshold: 0.9 });
      expect(results).toHaveLength(2);
      expect(results.every((r) => r.confidence >= 0.9)).toBe(true);
    });

    it('should search with type and from_entity', async () => {
      const results = await repository.search({
        from_entity_id: contact1Id,
        relation_type: 'has_email',
      });
      expect(results).toHaveLength(1);
      expect(results[0].relation_type).toBe('has_email');
    });

    it('should search with limit', async () => {
      const results = await repository.search({
        relation_type: 'has_email',
        limit: 1,
      });
      expect(results).toHaveLength(1);
    });

    it('should search with offset', async () => {
      const results = await repository.search({
        relation_type: 'has_email',
        orderBy: 'created_at',
        limit: 1,
        offset: 1,
      });
      expect(results).toHaveLength(1);
    });

    it('should include deleted relations when requested', async () => {
      const relation = await repository.create({
        from_entity_id: contact1Id,
        to_entity_id: email2Id,
        relation_type: 'had_email',
      });
      await repository.softDelete(relation.id);

      const results = await repository.search({ include_deleted: true });
      expect(results.length).toBeGreaterThan(3);
    });
  });

  describe('Graph Network Operations', () => {
    let contactId: string;
    let emailId: string;
    let phoneId: string;
    let companyId: string;
    let addressId: string;

    beforeEach(async () => {
      // Create entity network:
      // Contact -> Email, Phone, Company
      // Company -> Address
      contactId = createEntity('Contact', 'John Doe');
      emailId = createEntity('Email', 'john@example.com');
      phoneId = createEntity('Phone', '+1234567890');
      companyId = createEntity('Company', 'Acme Corp');
      addressId = createEntity('Address', '123 Main St');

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

      await repository.create({
        from_entity_id: contactId,
        to_entity_id: companyId,
        relation_type: 'works_at',
      });

      await repository.create({
        from_entity_id: companyId,
        to_entity_id: addressId,
        relation_type: 'located_at',
      });
    });

    it('should get entity network at depth 1', async () => {
      const network = await repository.getEntityNetwork(contactId, 1);

      expect(network).toHaveLength(3);
      expect(network.every((n) => n.entity_id === contactId)).toBe(true);
      expect(network.map((n) => n.relation_type)).toContain('has_email');
      expect(network.map((n) => n.relation_type)).toContain('works_at');
    });

    it('should get entity network at depth 2', async () => {
      const network = await repository.getEntityNetwork(contactId, 2);

      expect(network.length).toBeGreaterThan(0);
      // Should include multi-hop paths like contact -> company -> address
    });

    it('should filter network by relation types', async () => {
      const network = await repository.getEntityNetwork(contactId, 1, [
        'has_email',
      ]);

      expect(network).toHaveLength(1);
      expect(network[0].relation_type).toBe('has_email');
    });

    it('should throw error for invalid depth', async () => {
      await expect(repository.getEntityNetwork(contactId, 0)).rejects.toThrow(
        /Depth must be between 1 and 10/
      );

      await expect(repository.getEntityNetwork(contactId, 11)).rejects.toThrow(
        /Depth must be between 1 and 10/
      );
    });

    it('should throw error for invalid entity ID', async () => {
      await expect(repository.getEntityNetwork('')).rejects.toThrow(
        /Invalid entity ID/
      );
    });
  });

  describe('Recursive Graph Traversal', () => {
    let node1: string;
    let node2: string;
    let node3: string;
    let node4: string;

    beforeEach(async () => {
      // Create a chain: node1 -> node2 -> node3 -> node4
      node1 = createEntity('Node', 'Node 1');
      node2 = createEntity('Node', 'Node 2');
      node3 = createEntity('Node', 'Node 3');
      node4 = createEntity('Node', 'Node 4');

      await repository.create({
        from_entity_id: node1,
        to_entity_id: node2,
        relation_type: 'connects_to',
      });

      await repository.create({
        from_entity_id: node2,
        to_entity_id: node3,
        relation_type: 'connects_to',
      });

      await repository.create({
        from_entity_id: node3,
        to_entity_id: node4,
        relation_type: 'connects_to',
      });
    });

    it('should traverse from entity at depth 3', async () => {
      const paths = await repository.traverseFromEntity(node1, undefined, 3);

      expect(paths.length).toBeGreaterThan(0);
      expect(paths.some((p) => p.depth === 3)).toBe(true);

      // Verify path includes all nodes
      const depth3Path = paths.find((p) => p.depth === 3);
      expect(depth3Path?.path).toContain(node1);
      expect(depth3Path?.path).toContain(node2);
      expect(depth3Path?.path).toContain(node3);
      expect(depth3Path?.path).toContain(node4);
    });

    it('should filter traversal by relation types', async () => {
      await repository.create({
        from_entity_id: node1,
        to_entity_id: node4,
        relation_type: 'shortcut',
      });

      const paths = await repository.traverseFromEntity(
        node1,
        ['connects_to'],
        3
      );

      expect(
        paths.every((p) => p.relation.relation_type === 'connects_to')
      ).toBe(true);
    });

    it('should detect cycles in graph', async () => {
      // Create a cycle: node4 -> node1
      await repository.create({
        from_entity_id: node4,
        to_entity_id: node1,
        relation_type: 'connects_to',
      });

      const paths = await repository.traverseFromEntity(node1, undefined, 5);

      // Should not infinite loop - cycle detection prevents revisiting nodes
      expect(paths.length).toBeGreaterThan(0);
    });
  });

  describe('Relation Type Management', () => {
    beforeEach(async () => {
      const c1 = createEntity('Contact', 'C1');
      const e1 = createEntity('Email', 'E1');
      const e2 = createEntity('Email', 'E2');
      const p1 = createEntity('Phone', 'P1');
      const comp = createEntity('Company', 'Comp');

      await repository.create({
        from_entity_id: c1,
        to_entity_id: e1,
        relation_type: 'has_email',
      });
      await repository.create({
        from_entity_id: c1,
        to_entity_id: e2,
        relation_type: 'has_email',
      });
      await repository.create({
        from_entity_id: c1,
        to_entity_id: p1,
        relation_type: 'has_phone',
      });
      await repository.create({
        from_entity_id: c1,
        to_entity_id: comp,
        relation_type: 'works_at',
      });
    });

    it('should get all relation types', async () => {
      const types = await repository.getRelationTypes();
      expect(types).toHaveLength(3);
      expect(types).toContain('has_email');
      expect(types).toContain('has_phone');
      expect(types).toContain('works_at');
      expect(types).toEqual(types.sort()); // Should be sorted
    });

    it('should count by type', async () => {
      const emailCount = await repository.countByType('has_email');
      const phoneCount = await repository.countByType('has_phone');

      expect(emailCount).toBe(2);
      expect(phoneCount).toBe(1);
    });

    it('should check if relation exists between entities', async () => {
      const c1 = createEntity('Contact', 'C1');
      const e1 = createEntity('Email', 'E1');

      await repository.create({
        from_entity_id: c1,
        to_entity_id: e1,
        relation_type: 'has_email',
      });

      const exists = await repository.existsBetween(c1, e1);
      expect(exists).toBe(true);

      const notExists = await repository.existsBetween(e1, c1);
      expect(notExists).toBe(false);
    });

    it('should check if specific relation type exists between entities', async () => {
      const c1 = createEntity('Contact', 'C1');
      const e1 = createEntity('Email', 'E1');

      await repository.create({
        from_entity_id: c1,
        to_entity_id: e1,
        relation_type: 'has_email',
      });

      const exists = await repository.existsBetween(c1, e1, 'has_email');
      expect(exists).toBe(true);

      const notExists = await repository.existsBetween(c1, e1, 'has_phone');
      expect(notExists).toBe(false);
    });
  });

  describe('Relation Validation', () => {
    let contactId: string;
    let emailId: string;

    beforeEach(() => {
      contactId = createEntity('Contact', 'Valid Contact');
      emailId = createEntity('Email', 'valid@example.com');
    });

    it('should validate valid relation create data', async () => {
      const createData: RelationCreateData = {
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
        properties: { is_primary: true },
        confidence: 0.9,
      };

      const validation = await repository.validateRelation(createData);
      expect(validation.valid).toBe(true);
      expect(validation.errors).toHaveLength(0);
    });

    it('should reject relation without from_entity_id', async () => {
      const createData: any = {
        to_entity_id: emailId,
        relation_type: 'has_email',
      };

      const validation = await repository.validateRelation(createData);
      expect(validation.valid).toBe(false);
      expect(validation.errors).toContain(
        'from_entity_id is required and must be a string'
      );
    });

    it('should reject relation without to_entity_id', async () => {
      const createData: any = {
        from_entity_id: contactId,
        relation_type: 'has_email',
      };

      const validation = await repository.validateRelation(createData);
      expect(validation.valid).toBe(false);
      expect(validation.errors).toContain(
        'to_entity_id is required and must be a string'
      );
    });

    it('should reject relation without relation_type', async () => {
      const createData: any = {
        from_entity_id: contactId,
        to_entity_id: emailId,
      };

      const validation = await repository.validateRelation(createData);
      expect(validation.valid).toBe(false);
      expect(validation.errors).toContain(
        'Relation type is required and must be a string'
      );
    });

    it('should reject invalid confidence value', async () => {
      const createData: any = {
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
        confidence: 1.5,
      };

      const validation = await repository.validateRelation(createData);
      expect(validation.valid).toBe(false);
      expect(validation.errors).toContain(
        'Confidence must be a number between 0 and 1'
      );
    });

    it('should reject non-object properties', async () => {
      const createData: any = {
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
        properties: 'invalid',
      };

      const validation = await repository.validateRelation(createData);
      expect(validation.valid).toBe(false);
      expect(validation.errors.some((e) => e.includes('object'))).toBe(true);
    });
  });

  describe('Shortest Path Finding', () => {
    it('should find shortest path between two entities in diamond pattern', async () => {
      // Create diamond: A -> B -> D, A -> C -> D
      const nodeA = createEntity('Node', 'A');
      const nodeB = createEntity('Node', 'B');
      const nodeC = createEntity('Node', 'C');
      const nodeD = createEntity('Node', 'D');

      await repository.createMany([
        {
          from_entity_id: nodeA,
          to_entity_id: nodeB,
          relation_type: 'connects_to',
        },
        {
          from_entity_id: nodeA,
          to_entity_id: nodeC,
          relation_type: 'connects_to',
        },
        {
          from_entity_id: nodeB,
          to_entity_id: nodeD,
          relation_type: 'connects_to',
        },
        {
          from_entity_id: nodeC,
          to_entity_id: nodeD,
          relation_type: 'connects_to',
        },
      ]);

      const path = await repository.findShortestPath(nodeA, nodeD, 5);

      expect(path).toBeDefined();
      expect(path).toHaveLength(2); // A -> B -> D or A -> C -> D
      if (path) {
        expect(path[0].from_entity_id).toBe(nodeA);
        expect(path[1].to_entity_id).toBe(nodeD);
      }
    });

    it('should return null when no path exists between entities', async () => {
      const node1 = createEntity('Node', 'Isolated 1');
      const node2 = createEntity('Node', 'Isolated 2');

      const path = await repository.findShortestPath(node1, node2, 5);

      expect(path).toBeNull();
    });

    it('should respect max depth limit in shortest path', async () => {
      // Create chain: A -> B -> C -> D -> E
      const nodes = [
        createEntity('Node', 'A'),
        createEntity('Node', 'B'),
        createEntity('Node', 'C'),
        createEntity('Node', 'D'),
        createEntity('Node', 'E'),
      ];

      await repository.createMany([
        {
          from_entity_id: nodes[0],
          to_entity_id: nodes[1],
          relation_type: 'next',
        },
        {
          from_entity_id: nodes[1],
          to_entity_id: nodes[2],
          relation_type: 'next',
        },
        {
          from_entity_id: nodes[2],
          to_entity_id: nodes[3],
          relation_type: 'next',
        },
        {
          from_entity_id: nodes[3],
          to_entity_id: nodes[4],
          relation_type: 'next',
        },
      ]);

      // Max depth 2 shouldn't reach E from A
      const pathShort = await repository.findShortestPath(
        nodes[0],
        nodes[4],
        2
      );
      expect(pathShort).toBeNull();

      // Max depth 5 should reach E from A
      const pathLong = await repository.findShortestPath(nodes[0], nodes[4], 5);
      expect(pathLong).toBeDefined();
      expect(pathLong).toHaveLength(4);
    });
  });

  describe('batchCountRelatedEntities', () => {
    it('should return empty map for empty array', async () => {
      const result = await repository.batchCountRelatedEntities([], 'Contact');
      expect(result).toEqual(new Map());
    });

    it('should return correct counts for companies with contacts', async () => {
      const company1 = createEntity('Company', 'Acme Corp');
      const company2 = createEntity('Company', 'Globex Inc');
      const contact1 = createEntity('Contact', 'Alice');
      const contact2 = createEntity('Contact', 'Bob');
      const contact3 = createEntity('Contact', 'Charlie');

      // company1 has 2 contacts, company2 has 1
      await repository.createMany([
        {
          from_entity_id: company1,
          to_entity_id: contact1,
          relation_type: 'employs',
        },
        {
          from_entity_id: company1,
          to_entity_id: contact2,
          relation_type: 'employs',
        },
        {
          from_entity_id: contact3,
          to_entity_id: company2,
          relation_type: 'works_at',
        },
      ]);

      const counts = await repository.batchCountRelatedEntities(
        [company1, company2],
        'Contact'
      );

      expect(counts.get(company1)).toBe(2);
      expect(counts.get(company2)).toBe(1);
    });

    it('should not include companies with zero contacts in the map', async () => {
      const company = createEntity('Company', 'Empty Corp');

      const counts = await repository.batchCountRelatedEntities(
        [company],
        'Contact'
      );

      expect(counts.has(company)).toBe(false);
    });

    it('should handle large batches that require chunking', async () => {
      // Create 500+ company IDs to trigger chunking (BATCH_CHUNK_SIZE = 499)
      const companies: string[] = [];
      for (let i = 0; i < 502; i++) {
        companies.push(createEntity('Company', `Company ${i}`));
      }
      const contact = createEntity('Contact', 'Shared Contact');

      // Link first and last company to the contact
      await repository.createMany([
        {
          from_entity_id: companies[0],
          to_entity_id: contact,
          relation_type: 'employs',
        },
        {
          from_entity_id: companies[501],
          to_entity_id: contact,
          relation_type: 'employs',
        },
      ]);

      const counts = await repository.batchCountRelatedEntities(
        companies,
        'Contact'
      );

      expect(counts.get(companies[0])).toBe(1);
      expect(counts.get(companies[501])).toBe(1);
      // Middle companies should not appear
      expect(counts.has(companies[250])).toBe(false);
    });

    it('should only count entities of the specified type', async () => {
      const company = createEntity('Company', 'Acme Corp');
      const contact = createEntity('Contact', 'Alice');
      const email = createEntity('Email', 'alice@acme.com');

      await repository.createMany([
        {
          from_entity_id: company,
          to_entity_id: contact,
          relation_type: 'employs',
        },
        {
          from_entity_id: company,
          to_entity_id: email,
          relation_type: 'has_email',
        },
      ]);

      const contactCounts = await repository.batchCountRelatedEntities(
        [company],
        'Contact'
      );
      const emailCounts = await repository.batchCountRelatedEntities(
        [company],
        'Email'
      );

      expect(contactCounts.get(company)).toBe(1);
      expect(emailCounts.get(company)).toBe(1);
    });
  });

  describe('queryRelations (migrated helper method)', () => {
    let contact1Id: string;
    let contact2Id: string;
    let email1Id: string;
    let email2Id: string;

    beforeEach(async () => {
      contact1Id = createEntity('Contact', 'Alice');
      contact2Id = createEntity('Contact', 'Bob');
      email1Id = createEntity('Email', 'alice@example.com');
      email2Id = createEntity('Email', 'bob@example.com');

      await repository.create({
        from_entity_id: contact1Id,
        to_entity_id: email1Id,
        relation_type: 'has_email',
      });
      await repository.create({
        from_entity_id: contact2Id,
        to_entity_id: email2Id,
        relation_type: 'has_email',
      });
    });

    it('should query all active relations', () => {
      const results = repository.queryRelations({});
      expect(results).toHaveLength(2);
    });

    it('should filter by from_entity_id', () => {
      const results = repository.queryRelations({
        from_entity_id: contact1Id,
      });
      expect(results).toHaveLength(1);
      expect(results[0].from_entity_id).toBe(contact1Id);
    });

    it('should filter by to_entity_id', () => {
      const results = repository.queryRelations({
        to_entity_id: email2Id,
      });
      expect(results).toHaveLength(1);
      expect(results[0].to_entity_id).toBe(email2Id);
    });

    it('should filter by relation_type', () => {
      const results = repository.queryRelations({
        relation_type: 'has_email',
      });
      expect(results).toHaveLength(2);
    });

    it('should respect limit', () => {
      const results = repository.queryRelations({ limit: 1 });
      expect(results).toHaveLength(1);
    });

    it('should exclude soft-deleted relations by default', async () => {
      const all = repository.queryRelations({});
      expect(all).toHaveLength(2);

      await repository.softDelete(all[0].id);

      const afterDelete = repository.queryRelations({});
      expect(afterDelete).toHaveLength(1);
    });

    it('should include soft-deleted when is_current is false', async () => {
      const all = repository.queryRelations({});
      await repository.softDelete(all[0].id);

      const deleted = repository.queryRelations({ is_current: false });
      expect(deleted).toHaveLength(1);
      expect(deleted[0].is_current).toBe(false);
    });

    it('should return full pages when soft-deleted rows interleave (limit applied after is_current)', async () => {
      // The old implementation applied LIMIT in SQL and filtered is_current
      // in JS afterwards, so pages silently shrank when deleted rows landed
      // inside the SQL page.
      const extraEmails: string[] = [];
      for (let i = 0; i < 4; i++) {
        const id = createEntity('Email', `extra${i}@example.com`);
        extraEmails.push(id);
        await repository.create({
          from_entity_id: contact1Id,
          to_entity_id: id,
          relation_type: 'has_extra_email',
        });
      }

      // Soft-delete two of the newest relations (they sort first by
      // created_at DESC, i.e. inside the first SQL page of the old code)
      const newest = repository.queryRelations({
        relation_type: 'has_extra_email',
      });
      await repository.softDelete(newest[0].id);
      await repository.softDelete(newest[1].id);

      const page = repository.queryRelations({
        relation_type: 'has_extra_email',
        limit: 2,
      });
      expect(page).toHaveLength(2);
      expect(page.every((r) => r.is_current)).toBe(true);
    });
  });

  describe('getEntityRelationsByDirection (migrated helper method)', () => {
    let contactId: string;
    let emailId: string;
    let companyId: string;

    beforeEach(async () => {
      contactId = createEntity('Contact', 'Alice');
      emailId = createEntity('Email', 'alice@test.com');
      companyId = createEntity('Company', 'Acme');

      // contact -> email (outgoing from contact)
      await repository.create({
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
      });
      // company -> contact (incoming to contact)
      await repository.create({
        from_entity_id: companyId,
        to_entity_id: contactId,
        relation_type: 'employs',
      });
    });

    it('should get outgoing relations', () => {
      const results = repository.getEntityRelationsByDirection(
        contactId,
        'outgoing'
      );
      expect(results).toHaveLength(1);
      expect(results[0].relation_type).toBe('has_email');
    });

    it('should get incoming relations', () => {
      const results = repository.getEntityRelationsByDirection(
        contactId,
        'incoming'
      );
      expect(results).toHaveLength(1);
      expect(results[0].relation_type).toBe('employs');
    });

    it('should get both directions', () => {
      const results = repository.getEntityRelationsByDirection(
        contactId,
        'both'
      );
      expect(results).toHaveLength(2);
    });

    it('should exclude soft-deleted relations', async () => {
      const all = repository.getEntityRelationsByDirection(contactId, 'both');
      await repository.softDelete(all[0].id);

      const afterDelete = repository.getEntityRelationsByDirection(
        contactId,
        'both'
      );
      expect(afterDelete).toHaveLength(1);
    });
  });

  describe('relationExists (migrated helper method)', () => {
    let contactId: string;
    let emailId: string;

    beforeEach(async () => {
      contactId = createEntity('Contact', 'Alice');
      emailId = createEntity('Email', 'alice@test.com');

      await repository.create({
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
      });
    });

    it('should return true for existing active relation', () => {
      expect(repository.relationExists(contactId, emailId, 'has_email')).toBe(
        true
      );
    });

    it('should return false for non-existent relation', () => {
      expect(repository.relationExists(contactId, emailId, 'has_phone')).toBe(
        false
      );
    });

    it('should return false for soft-deleted relation', async () => {
      const rels = repository.getEntityRelationsByDirection(
        contactId,
        'outgoing'
      );
      await repository.softDelete(rels[0].id);

      expect(repository.relationExists(contactId, emailId, 'has_email')).toBe(
        false
      );
    });
  });

  describe('fetchRelationChunk (migrated helper method)', () => {
    let contact1Id: string;
    let contact2Id: string;
    let email1Id: string;
    let email2Id: string;
    let phoneId: string;

    beforeEach(async () => {
      contact1Id = createEntity('Contact', 'Alice');
      contact2Id = createEntity('Contact', 'Bob');
      email1Id = createEntity('Email', 'alice@test.com');
      email2Id = createEntity('Email', 'bob@test.com');
      phoneId = createEntity('Phone', '+1234567890');

      await repository.create({
        from_entity_id: contact1Id,
        to_entity_id: email1Id,
        relation_type: 'has_email',
      });
      await repository.create({
        from_entity_id: contact1Id,
        to_entity_id: phoneId,
        relation_type: 'has_phone',
      });
      await repository.create({
        from_entity_id: contact2Id,
        to_entity_id: email2Id,
        relation_type: 'has_email',
      });
    });

    it('should group relations by from_entity_id', () => {
      const result = repository.fetchRelationChunk([contact1Id, contact2Id]);
      expect(result[contact1Id]).toHaveLength(2);
      expect(result[contact2Id]).toHaveLength(1);
    });

    it('should filter by relation types', () => {
      const result = repository.fetchRelationChunk(
        [contact1Id, contact2Id],
        ['has_email']
      );
      expect(result[contact1Id]).toHaveLength(1);
      expect(result[contact1Id][0].relation_type).toBe('has_email');
    });

    it('should return empty arrays for entities with no matching relations', () => {
      const noRelationId = createEntity('Contact', 'Nobody');
      const result = repository.fetchRelationChunk([noRelationId]);
      expect(result[noRelationId]).toEqual([]);
    });

    it('should return empty object for empty input', () => {
      const result = repository.fetchRelationChunk([]);
      expect(result).toEqual({});
    });
  });

  describe('getRelationshipStats (migrated helper method)', () => {
    let contactId: string;

    beforeEach(async () => {
      contactId = createEntity('Contact', 'Alice');
      const email1 = createEntity('Email', 'alice@test.com');
      const email2 = createEntity('Email', 'alice@work.com');
      const phone = createEntity('Phone', '+1234567890');
      const company = createEntity('Company', 'Acme');

      // Outgoing: 2 emails + 1 phone = 3
      await repository.create({
        from_entity_id: contactId,
        to_entity_id: email1,
        relation_type: 'has_email',
      });
      await repository.create({
        from_entity_id: contactId,
        to_entity_id: email2,
        relation_type: 'has_email',
      });
      await repository.create({
        from_entity_id: contactId,
        to_entity_id: phone,
        relation_type: 'has_phone',
      });
      // Incoming: 1 employs
      await repository.create({
        from_entity_id: company,
        to_entity_id: contactId,
        relation_type: 'employs',
      });
    });

    it('should return correct totals', () => {
      const stats = repository.getRelationshipStats(contactId);
      expect(stats.total).toBe(4);
      expect(stats.outgoing).toBe(3);
      expect(stats.incoming).toBe(1);
    });

    it('should return correct byType breakdown', () => {
      const stats = repository.getRelationshipStats(contactId);
      expect(stats.byType).toEqual({
        has_email: 2,
        has_phone: 1,
      });
    });

    it('should return zeros for entity with no relations', () => {
      const lonelyId = createEntity('Contact', 'Lonely');
      const stats = repository.getRelationshipStats(lonelyId);
      expect(stats.total).toBe(0);
      expect(stats.outgoing).toBe(0);
      expect(stats.incoming).toBe(0);
      expect(stats.byType).toEqual({});
    });
  });

  describe('Edge Cases', () => {
    it('should handle special characters in relation properties', async () => {
      const contactId = createEntity('Contact', 'Test');
      const emailId = createEntity('Email', 'test@example.com');

      const relation = await repository.create({
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
        properties: {
          note: "O'Brien's email (primary)",
          tags: ['important', 'verified'],
        },
      });

      const found = await repository.findById(relation.id);
      expect(found?.properties.note).toBe("O'Brien's email (primary)");
      expect(found?.properties.tags).toEqual(['important', 'verified']);
    });

    it('should handle complex nested properties', async () => {
      const contactId = createEntity('Contact', 'Test');
      const companyId = createEntity('Company', 'Test Corp');

      const relation = await repository.create({
        from_entity_id: contactId,
        to_entity_id: companyId,
        relation_type: 'works_at',
        properties: {
          position: {
            title: 'Senior Engineer',
            department: 'Engineering',
            metadata: { level: 5, remote: true },
          },
          dates: { start: '2020-01-01', end: null },
        },
      });

      const found = await repository.findById(relation.id);
      expect(found?.properties.position.title).toBe('Senior Engineer');
      expect(found?.properties.position.metadata.level).toBe(5);
      expect(found?.properties.dates.end).toBeNull();
    });

    it('should handle concurrent relation creation', async () => {
      const contactId = createEntity('Contact', 'Test');
      const email1 = createEntity('Email', 'email1@example.com');
      const email2 = createEntity('Email', 'email2@example.com');
      const email3 = createEntity('Email', 'email3@example.com');

      // Simulate concurrent creates
      const relations = await Promise.all([
        repository.create({
          from_entity_id: contactId,
          to_entity_id: email1,
          relation_type: 'has_email',
        }),
        repository.create({
          from_entity_id: contactId,
          to_entity_id: email2,
          relation_type: 'has_email',
        }),
        repository.create({
          from_entity_id: contactId,
          to_entity_id: email3,
          relation_type: 'has_email',
        }),
      ]);

      expect(relations).toHaveLength(3);
      expect(relations.every((r) => r.id !== undefined)).toBe(true);

      const count = await repository.count();
      expect(count).toBe(3);
    });
  });
});
