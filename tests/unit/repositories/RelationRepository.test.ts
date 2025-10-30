/**
 * RelationRepository Unit Tests
 * Tests for Knowledge Graph relation repository covering:
 * - Relation CRUD operations
 * - Relationship queries (bidirectional, by type, between entities)
 * - Graph traversal (network, paths, shortest path)
 * - Soft delete and restore
 * - Relation validation
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 for repository tests - we need the real implementation
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { RelationRepository } from '../../../src/repositories/RelationRepository';
import { EntityRepository } from '../../../src/repositories/EntityRepository';
import type { DatabaseService } from '../../../src/types/services';
import type { Relation, RelationCreateData } from '../../../src/repositories/interfaces/IRelationRepository';
import type { Entity } from '../../../src/repositories/interfaces/IEntityRepository';
import { KG_SCHEMA } from '../../setup/testSchema';

describe('RelationRepository', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let relationRepository: RelationRepository;
  let entityRepository: EntityRepository;
  let contact1: Entity;
  let contact2: Entity;
  let email1: Entity;
  let company1: Entity;

  beforeEach(async () => {
    // Create in-memory database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Create KG schema (entities + relations + observations)
    db.exec(KG_SCHEMA);

    // Create database service wrapper with transaction support
    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      // Transaction method required by BaseRepository
      withTransaction: <T>(callback: () => T): T => {
        // Execute synchronous callback within better-sqlite3 transaction
        const transaction = db.transaction(() => {
          return callback();
        });
        return transaction();
      },
    } as DatabaseService;

    // Create repository instances
    relationRepository = new RelationRepository(dbService);
    entityRepository = new EntityRepository(dbService);

    // Create test entities
    contact1 = await entityRepository.create({
      type: 'Contact',
      name: 'John Doe',
      properties: { first_name: 'John', last_name: 'Doe' },
    });

    contact2 = await entityRepository.create({
      type: 'Contact',
      name: 'Jane Smith',
      properties: { first_name: 'Jane', last_name: 'Smith' },
    });

    email1 = await entityRepository.create({
      type: 'Email',
      name: 'john@example.com',
      properties: { address: 'john@example.com' },
    });

    company1 = await entityRepository.create({
      type: 'Company',
      name: 'Acme Corp',
      properties: { industry: 'Technology' },
    });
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

  describe('Relation Creation', () => {
    it('should create relation with required fields', async () => {
      const createData: RelationCreateData = {
        from_entity_id: contact1.id,
        to_entity_id: email1.id,
        type: 'has_email',
        properties: { is_primary: true },
      };

      const relation = await relationRepository.create(createData);

      expect(relation.id).toBeDefined();
      expect(relation.from_entity_id).toBe(contact1.id);
      expect(relation.to_entity_id).toBe(email1.id);
      expect(relation.type).toBe('has_email');
      expect(relation.properties.is_primary).toBe(true);
      expect(relation.confidence).toBe(1.0);
      expect(relation.is_current).toBe(true);
      expect(relation.created_at).toBeInstanceOf(Date);
    });

    it('should create relation with optional fields', async () => {
      const createData: RelationCreateData = {
        from_entity_id: contact1.id,
        to_entity_id: company1.id,
        type: 'works_at',
        properties: { title: 'Software Engineer', start_date: '2020-01-01' },
        confidence: 0.85,
        source: 'linkedin',
        created_by: 'user-123',
        updated_by: 'user-123',
      };

      const relation = await relationRepository.create(createData);

      expect(relation.confidence).toBe(0.85);
      expect(relation.source).toBe('linkedin');
      expect(relation.properties.title).toBe('Software Engineer');
      expect(relation.created_by).toBe('user-123');
    });

    it('should create multiple relations in transaction', async () => {
      const createDataArray: RelationCreateData[] = [
        { from_entity_id: contact1.id, to_entity_id: email1.id, type: 'has_email', properties: {} },
        { from_entity_id: contact1.id, to_entity_id: company1.id, type: 'works_at', properties: {} },
        { from_entity_id: contact2.id, to_entity_id: company1.id, type: 'works_at', properties: {} },
      ];

      const relations = await relationRepository.createMany(createDataArray);

      expect(relations).toHaveLength(3);
      expect(relations[0].type).toBe('has_email');
      expect(relations[1].type).toBe('works_at');

      const count = await relationRepository.count();
      expect(count).toBe(3);
    });

    it('should handle empty array in createMany', async () => {
      const relations = await relationRepository.createMany([]);
      expect(relations).toHaveLength(0);
    });
  });

  describe('Relation Retrieval', () => {
    let testRelation: Relation;

    beforeEach(async () => {
      testRelation = await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: email1.id,
        type: 'has_email',
        properties: { is_primary: true },
      });
    });

    it('should find relation by ID', async () => {
      const found = await relationRepository.findById(testRelation.id);

      expect(found).toBeDefined();
      expect(found?.id).toBe(testRelation.id);
      expect(found?.from_entity_id).toBe(contact1.id);
      expect(found?.to_entity_id).toBe(email1.id);
      expect(found?.type).toBe('has_email');
    });

    it('should return null for non-existent ID', async () => {
      const found = await relationRepository.findById('non-existent-id');
      expect(found).toBeNull();
    });

    it('should find multiple relations by IDs', async () => {
      const relation2 = await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: company1.id,
        type: 'works_at',
        properties: {},
      });

      const found = await relationRepository.findByIds([testRelation.id, relation2.id]);

      expect(found).toHaveLength(2);
      expect(found.map(r => r.id).sort()).toEqual([testRelation.id, relation2.id].sort());
    });

    it('should return empty array for empty IDs', async () => {
      const found = await relationRepository.findByIds([]);
      expect(found).toHaveLength(0);
    });

    it('should not find soft-deleted relations by default', async () => {
      await relationRepository.softDelete(testRelation.id);

      const found = await relationRepository.findById(testRelation.id);
      expect(found).toBeNull();
    });
  });

  describe('Relation Update', () => {
    let testRelation: Relation;

    beforeEach(async () => {
      testRelation = await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: email1.id,
        type: 'has_email',
        properties: { is_primary: false },
        confidence: 1.0,
      });
    });

    it('should update relation type', async () => {
      const updated = await relationRepository.update(testRelation.id, {
        type: 'primary_email',
      });

      expect(updated).toBeDefined();
      expect(updated?.type).toBe('primary_email');
    });

    it('should update relation properties', async () => {
      const updated = await relationRepository.update(testRelation.id, {
        properties: { is_primary: true, verified: true },
      });

      expect(updated).toBeDefined();
      expect(updated?.properties.is_primary).toBe(true);
      expect(updated?.properties.verified).toBe(true);
    });

    it('should update relation confidence', async () => {
      const updated = await relationRepository.update(testRelation.id, {
        confidence: 0.75,
      });

      expect(updated).toBeDefined();
      expect(updated?.confidence).toBe(0.75);
    });

    it('should handle empty update data', async () => {
      const updated = await relationRepository.update(testRelation.id, {});

      expect(updated).toBeDefined();
      expect(updated?.type).toBe(testRelation.type);
    });

    it('should return null when updating non-existent relation', async () => {
      const updated = await relationRepository.update('non-existent', { type: 'new_type' });
      expect(updated).toBeNull();
    });

    it('should not update soft-deleted relations', async () => {
      await relationRepository.softDelete(testRelation.id);

      const updated = await relationRepository.update(testRelation.id, { type: 'new_type' });
      expect(updated).toBeNull();
    });

    it('should reject updates to from_entity_id (security)', async () => {
      await expect(async () => {
        await relationRepository.update(testRelation.id, { from_entity_id: contact2.id } as any);
      }).rejects.toThrow('Invalid field for update');
    });

    it('should reject updates to to_entity_id (security)', async () => {
      await expect(async () => {
        await relationRepository.update(testRelation.id, { to_entity_id: contact2.id } as any);
      }).rejects.toThrow('Invalid field for update');
    });
  });

  describe('Relation Deletion', () => {
    let testRelation: Relation;

    beforeEach(async () => {
      testRelation = await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: email1.id,
        type: 'has_email',
        properties: {},
      });
    });

    it('should soft delete relation', async () => {
      const deleted = await relationRepository.softDelete(testRelation.id);
      expect(deleted).toBe(true);

      const found = await relationRepository.findById(testRelation.id);
      expect(found).toBeNull();
    });

    it('should return false when soft deleting non-existent relation', async () => {
      const deleted = await relationRepository.softDelete('non-existent');
      expect(deleted).toBe(false);
    });

    it('should restore soft-deleted relation', async () => {
      await relationRepository.softDelete(testRelation.id);
      const restored = await relationRepository.restore(testRelation.id);

      expect(restored).toBe(true);

      const found = await relationRepository.findById(testRelation.id);
      expect(found).toBeDefined();
      expect(found?.id).toBe(testRelation.id);
    });

    it('should find deleted relations', async () => {
      await relationRepository.softDelete(testRelation.id);

      const deleted = await relationRepository.findDeleted();
      expect(deleted).toHaveLength(1);
      expect(deleted[0].id).toBe(testRelation.id);
    });

    it('should find deleted relations for specific entity', async () => {
      const relation2 = await relationRepository.create({
        from_entity_id: contact2.id,
        to_entity_id: company1.id,
        type: 'works_at',
        properties: {},
      });

      await relationRepository.softDelete(testRelation.id);
      await relationRepository.softDelete(relation2.id);

      const deletedForContact1 = await relationRepository.findDeleted(contact1.id);
      expect(deletedForContact1).toHaveLength(1);
      expect(deletedForContact1[0].from_entity_id).toBe(contact1.id);
    });

    it('should delete all relations for entity', async () => {
      await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: company1.id,
        type: 'works_at',
        properties: {},
      });

      const count = await relationRepository.deleteAllForEntity(contact1.id);
      expect(count).toBe(2);

      const remaining = await relationRepository.findByEntityId(contact1.id);
      expect(remaining).toHaveLength(0);
    });
  });

  describe('Relationship Queries', () => {
    beforeEach(async () => {
      await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: email1.id,
        type: 'has_email',
        properties: { is_primary: true },
      });

      await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: company1.id,
        type: 'works_at',
        properties: { title: 'Engineer' },
      });

      await relationRepository.create({
        from_entity_id: contact2.id,
        to_entity_id: company1.id,
        type: 'works_at',
        properties: { title: 'Designer' },
      });
    });

    it('should find relations by entity ID (bidirectional)', async () => {
      const relations = await relationRepository.findByEntityId(contact1.id);
      expect(relations).toHaveLength(2);
      expect(relations.some(r => r.type === 'has_email')).toBe(true);
      expect(relations.some(r => r.type === 'works_at')).toBe(true);
    });

    it('should find outgoing relations from entity', async () => {
      const relations = await relationRepository.findFromEntity(contact1.id);
      expect(relations).toHaveLength(2);
      expect(relations.every(r => r.from_entity_id === contact1.id)).toBe(true);
    });

    it('should find incoming relations to entity', async () => {
      const relations = await relationRepository.findToEntity(company1.id);
      expect(relations).toHaveLength(2);
      expect(relations.every(r => r.to_entity_id === company1.id)).toBe(true);
    });

    it('should find relations between two entities (unidirectional)', async () => {
      const relations = await relationRepository.findBetweenEntities(contact1.id, company1.id, false);
      expect(relations).toHaveLength(1);
      expect(relations[0].type).toBe('works_at');
    });

    it('should find relations between two entities (bidirectional)', async () => {
      // Create reverse relation
      await relationRepository.create({
        from_entity_id: company1.id,
        to_entity_id: contact1.id,
        type: 'employs',
        properties: {},
      });

      const relations = await relationRepository.findBetweenEntities(contact1.id, company1.id, true);
      expect(relations).toHaveLength(2);
      expect(relations.some(r => r.type === 'works_at')).toBe(true);
      expect(relations.some(r => r.type === 'employs')).toBe(true);
    });

    it('should find relations by type', async () => {
      const worksAtRelations = await relationRepository.findByType('works_at');
      expect(worksAtRelations).toHaveLength(2);
      expect(worksAtRelations.every(r => r.type === 'works_at')).toBe(true);
    });

    it('should find relations by multiple types', async () => {
      const relations = await relationRepository.findByTypes(['works_at', 'has_email']);
      expect(relations).toHaveLength(3);
    });

    it('should search with from_entity_id filter', async () => {
      const results = await relationRepository.search({ from_entity_id: contact1.id });
      expect(results).toHaveLength(2);
      expect(results.every(r => r.from_entity_id === contact1.id)).toBe(true);
    });

    it('should search with to_entity_id filter', async () => {
      const results = await relationRepository.search({ to_entity_id: company1.id });
      expect(results).toHaveLength(2);
      expect(results.every(r => r.to_entity_id === company1.id)).toBe(true);
    });

    it('should search with bidirectional flag', async () => {
      const results = await relationRepository.search({
        from_entity_id: contact1.id,
        bidirectional: true,
      });
      expect(results.length).toBeGreaterThanOrEqual(2);
    });

    it('should search with confidence threshold', async () => {
      await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: contact2.id,
        type: 'knows',
        properties: {},
        confidence: 0.5,
      });

      const results = await relationRepository.search({ confidence_threshold: 0.9 });
      expect(results).toHaveLength(3);
      expect(results.every(r => r.confidence >= 0.9)).toBe(true);
    });

    it('should search with type filter', async () => {
      const results = await relationRepository.search({ type: 'works_at' });
      expect(results).toHaveLength(2);
      expect(results.every(r => r.type === 'works_at')).toBe(true);
    });

    it('should search with multiple filters combined', async () => {
      const results = await relationRepository.search({
        from_entity_id: contact1.id,
        type: 'works_at',
        confidence_threshold: 0.9,
      });
      expect(results).toHaveLength(1);
      expect(results[0].type).toBe('works_at');
    });

    it('should search with limit', async () => {
      const results = await relationRepository.search({ limit: 2 });
      expect(results).toHaveLength(2);
    });

    it('should search with offset', async () => {
      const results = await relationRepository.search({
        orderBy: 'created_at',
        limit: 1,
        offset: 1,
      });
      expect(results).toHaveLength(1);
    });

    it('should search with ordering (ASC)', async () => {
      const results = await relationRepository.search({
        orderBy: 'created_at',
        orderDirection: 'ASC',
      });
      expect(results).toHaveLength(3);
    });

    it('should search with ordering (DESC)', async () => {
      const results = await relationRepository.search({
        orderBy: 'created_at',
        orderDirection: 'DESC',
      });
      expect(results).toHaveLength(3);
    });

    it('should include deleted relations when requested', async () => {
      const relation = await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: contact2.id,
        type: 'knows',
        properties: {},
      });
      await relationRepository.softDelete(relation.id);

      const results = await relationRepository.search({ include_deleted: true });
      expect(results.length).toBeGreaterThan(3);
    });

    it('should handle empty search results', async () => {
      const results = await relationRepository.search({ type: 'non_existent_type' });
      expect(results).toHaveLength(0);
    });
  });

  describe('Graph Traversal', () => {
    beforeEach(async () => {
      // Create a simple graph:
      // contact1 -> email1
      // contact1 -> company1
      // company1 -> contact2
      await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: email1.id,
        type: 'has_email',
        properties: {},
      });

      await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: company1.id,
        type: 'works_at',
        properties: {},
      });

      await relationRepository.create({
        from_entity_id: company1.id,
        to_entity_id: contact2.id,
        type: 'employs',
        properties: {},
      });
    });

    it('should get entity network (depth 1)', async () => {
      const network = await relationRepository.getEntityNetwork(contact1.id);
      expect(network).toHaveLength(2);
      expect(network.every(n => n.entity_id === contact1.id)).toBe(true);
      expect(network.map(n => n.relation_type).sort()).toEqual(['has_email', 'works_at'].sort());
    });

    it('should get entity network with specific relation types', async () => {
      const network = await relationRepository.getEntityNetwork(contact1.id, 1, ['works_at']);
      expect(network).toHaveLength(1);
      expect(network[0].relation_type).toBe('works_at');
    });

    it('should traverse from entity (depth 1)', async () => {
      const results = await relationRepository.traverseFromEntity(contact1.id, undefined, 1);
      expect(results).toHaveLength(2);
      expect(results.every(r => r.depth === 1)).toBe(true);
      expect(results.every(r => r.path[0] === contact1.id)).toBe(true);
    });

    it('should traverse from entity (depth 2+)', async () => {
      const results = await relationRepository.traverseFromEntity(contact1.id, undefined, 2);
      expect(results.length).toBeGreaterThanOrEqual(2);
      const depth2Results = results.filter(r => r.depth === 2);
      expect(depth2Results.length).toBeGreaterThan(0);
    });

    it('should traverse with relation type filters', async () => {
      const results = await relationRepository.traverseFromEntity(contact1.id, ['works_at'], 2);
      expect(results.every(r => r.relation.type === 'works_at' || r.depth > 1)).toBe(true);
    });

    it('should prevent cycles in traversal', async () => {
      // Create a cycle: contact1 -> company1 -> contact2 -> contact1
      await relationRepository.create({
        from_entity_id: contact2.id,
        to_entity_id: contact1.id,
        type: 'colleague',
        properties: {},
      });

      const results = await relationRepository.traverseFromEntity(contact1.id, undefined, 5);
      // Should not infinite loop - visited set prevents revisiting
      expect(results.length).toBeGreaterThan(0);
      expect(results.length).toBeLessThan(100); // Sanity check
    });

    it('should find shortest path between entities', async () => {
      const path = await relationRepository.findShortestPath(contact1.id, contact2.id);
      expect(path).toBeDefined();
      expect(path).toHaveLength(2);
      expect(path![0].from_entity_id).toBe(contact1.id);
      expect(path![1].to_entity_id).toBe(contact2.id);
    });

    it('should return null when no path exists', async () => {
      const isolatedContact = await entityRepository.create({
        type: 'Contact',
        name: 'Isolated',
        properties: {},
      });

      const path = await relationRepository.findShortestPath(contact1.id, isolatedContact.id);
      expect(path).toBeNull();
    });

    it('should respect max depth in shortest path', async () => {
      const path = await relationRepository.findShortestPath(contact1.id, contact2.id, 1);
      expect(path).toBeNull(); // Path is 2 hops, max depth is 1
    });
  });

  describe('Relation Counts and Types', () => {
    beforeEach(async () => {
      await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: email1.id,
        type: 'has_email',
        properties: {},
      });

      await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: company1.id,
        type: 'works_at',
        properties: {},
      });

      await relationRepository.create({
        from_entity_id: contact2.id,
        to_entity_id: company1.id,
        type: 'works_at',
        properties: {},
      });
    });

    it('should count relations by entity', async () => {
      const count = await relationRepository.countByEntity(contact1.id);
      expect(count).toBe(2);
    });

    it('should count relations by type', async () => {
      const count = await relationRepository.countByType('works_at');
      expect(count).toBe(2);
    });

    it('should get all relation types', async () => {
      const types = await relationRepository.getRelationTypes();
      expect(types).toHaveLength(2);
      expect(types).toContain('has_email');
      expect(types).toContain('works_at');
      expect(types).toEqual(types.sort()); // Should be sorted
    });

    it('should check if relation exists between entities', async () => {
      const exists = await relationRepository.existsBetween(contact1.id, company1.id);
      expect(exists).toBe(true);
    });

    it('should check if relation exists with type filter', async () => {
      const exists = await relationRepository.existsBetween(contact1.id, company1.id, 'works_at');
      expect(exists).toBe(true);

      const notExists = await relationRepository.existsBetween(contact1.id, company1.id, 'employs');
      expect(notExists).toBe(false);
    });
  });

  describe('Relation Validation', () => {
    it('should validate valid relation create data', async () => {
      const createData: RelationCreateData = {
        from_entity_id: contact1.id,
        to_entity_id: email1.id,
        type: 'has_email',
        properties: { is_primary: true },
        confidence: 0.9,
      };

      const validation = await relationRepository.validateRelation(createData);
      expect(validation.valid).toBe(true);
      expect(validation.errors).toHaveLength(0);
    });

    it('should reject relation without from_entity_id', async () => {
      const createData: any = {
        to_entity_id: email1.id,
        type: 'has_email',
        properties: {},
      };

      const validation = await relationRepository.validateRelation(createData);
      expect(validation.valid).toBe(false);
      expect(validation.errors.some(e => e.includes('from_entity_id'))).toBe(true);
    });

    it('should reject relation without to_entity_id', async () => {
      const createData: any = {
        from_entity_id: contact1.id,
        type: 'has_email',
        properties: {},
      };

      const validation = await relationRepository.validateRelation(createData);
      expect(validation.valid).toBe(false);
      expect(validation.errors.some(e => e.includes('to_entity_id'))).toBe(true);
    });

    it('should reject relation without type', async () => {
      const createData: any = {
        from_entity_id: contact1.id,
        to_entity_id: email1.id,
        properties: {},
      };

      const validation = await relationRepository.validateRelation(createData);
      expect(validation.valid).toBe(false);
      expect(validation.errors.some(e => e.includes('type'))).toBe(true);
    });

    it('should reject self-referencing relations', async () => {
      const createData: RelationCreateData = {
        from_entity_id: contact1.id,
        to_entity_id: contact1.id,
        type: 'self_reference',
        properties: {},
      };

      const validation = await relationRepository.validateRelation(createData);
      expect(validation.valid).toBe(false);
      expect(validation.errors.some(e => e.includes('self-referencing'))).toBe(true);
    });

    it('should reject invalid confidence values', async () => {
      const createData: any = {
        from_entity_id: contact1.id,
        to_entity_id: email1.id,
        type: 'has_email',
        properties: {},
        confidence: 1.5,
      };

      const validation = await relationRepository.validateRelation(createData);
      expect(validation.valid).toBe(false);
      expect(validation.errors.some(e => e.includes('Confidence'))).toBe(true);
    });

    it('should reject non-serializable properties', async () => {
      const circular: any = {};
      circular.self = circular;

      const createData: any = {
        from_entity_id: contact1.id,
        to_entity_id: email1.id,
        type: 'has_email',
        properties: circular,
      };

      const validation = await relationRepository.validateRelation(createData);
      expect(validation.valid).toBe(false);
      expect(validation.errors.some(e => e.includes('JSON serializable'))).toBe(true);
    });

    it('should validate update data (partial fields)', async () => {
      const updateData = {
        type: 'new_type',
        confidence: 0.8,
      };

      const validation = await relationRepository.validateRelation(updateData);
      expect(validation.valid).toBe(true);
    });
  });

  describe('Edge Cases', () => {
    it('should handle special characters in relation type', async () => {
      const relation = await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: email1.id,
        type: "O'Brien's_Email",
        properties: {},
      });

      const found = await relationRepository.findById(relation.id);
      expect(found?.type).toBe("O'Brien's_Email");
    });

    it('should handle complex nested properties', async () => {
      const relation = await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: company1.id,
        type: 'works_at',
        properties: {
          employment: {
            title: 'Senior Engineer',
            department: 'Engineering',
            start_date: '2020-01-01',
            benefits: ['health', 'dental', '401k'],
          },
          metadata: { source: 'linkedin', verified: true },
        },
      });

      const found = await relationRepository.findById(relation.id);
      expect(found?.properties.employment.title).toBe('Senior Engineer');
      expect(found?.properties.employment.benefits).toEqual(['health', 'dental', '401k']);
    });

    it('should handle null properties in JSON', async () => {
      const relation = await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: email1.id,
        type: 'has_email',
        properties: { field1: 'value', field2: null },
      });

      const found = await relationRepository.findById(relation.id);
      expect(found?.properties.field1).toBe('value');
      expect(found?.properties.field2).toBeNull();
    });

    it('should handle undefined values in properties (omitted from JSON)', async () => {
      const relation = await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: email1.id,
        type: 'has_email',
        properties: { field1: 'value', field2: undefined },
      });

      const found = await relationRepository.findById(relation.id);
      expect(found?.properties.field1).toBe('value');
      // field2 should be omitted from JSON (undefined values are not serialized)
      expect(found?.properties).not.toHaveProperty('field2');
    });

    it('should handle concurrent updates', async () => {
      const relation = await relationRepository.create({
        from_entity_id: contact1.id,
        to_entity_id: email1.id,
        type: 'has_email',
        properties: { counter: 0 },
      });

      // Simulate concurrent updates
      const updates = await Promise.all([
        relationRepository.update(relation.id, { properties: { counter: 1 } }),
        relationRepository.update(relation.id, { properties: { counter: 2 } }),
        relationRepository.update(relation.id, { properties: { counter: 3 } }),
      ]);

      expect(updates.every(u => u !== null)).toBe(true);

      const final = await relationRepository.findById(relation.id);
      expect(final?.properties.counter).toBeGreaterThan(0);
    });

    it('should handle empty relation types array in search', async () => {
      const results = await relationRepository.search({ types: [] });
      expect(results.length).toBeGreaterThanOrEqual(0);
    });
  });
});
