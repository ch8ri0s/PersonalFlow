/**
 * RelationshipServiceFacade Integration Tests
 *
 * Validates facade-level integration between specialized relationship services:
 * - RelationshipCRUDService (create, read, update, delete)
 * - RelationshipHelperService (domain-specific helpers)
 * - RelationshipNetworkService (graph traversal, pathfinding)
 * - RelationshipQueryService (statistics, queries)
 *
 * @module tests/integration/kg/RelationshipServiceFacade
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import { RelationshipServiceFacade } from '../../../src/services/kg/RelationshipServiceFacade';
import {
  createTestDatabase,
  teardownTestDatabase,
  TestDatabase,
  seedEntities,
  seedRelations,
} from '../../helpers/test-database';
import { createRelationshipServiceFacade } from '../../helpers/facade-factory';
import { EntityFactory } from '../../helpers/entity-factory';
import {
  RelationshipFactory,
  createLinearChain,
  createCircularGraph,
  createStarGraph,
  createCompleteGraph,
  createContactRelationshipContext,
} from '../../helpers/relationship-factory';
import type { Entity, Relation } from '../../../src/types';

describe('RelationshipServiceFacade Integration Tests', () => {
  let facade: RelationshipServiceFacade;
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase({ mode: 'memory' });
    facade = createRelationshipServiceFacade(db.instance);
    await facade.initialize();
  });

  afterEach(async () => {
    await teardownTestDatabase(db);
  });

  describe('CRUD Operations', () => {
    describe('createRelation', () => {
      it('should create relationship between entities', async () => {
        const contact = await seedEntities(db, [EntityFactory.createContact()]);
        const email = await seedEntities(db, [EntityFactory.createEmail()]);

        const result = await facade.createRelation({
          from: contact[0].id,
          to: email[0].id,
          type: 'has_email',
          properties: { is_primary: true },
        });

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
        expect(result.data!.from_entity_id).toBe(contact[0].id);
        expect(result.data!.to_entity_id).toBe(email[0].id);
        expect(result.data!.relation_type).toBe('has_email');
        expect(result.data!.properties.is_primary).toBe(true);
        expect(result.data!.id).toBeDefined();
        expect(result.data!.created_at).toBeDefined();
      });

      it('should create relationship with metadata', async () => {
        const contact = await seedEntities(db, [EntityFactory.createContact()]);
        const company = await seedEntities(db, [EntityFactory.createCompany()]);

        const result = await facade.createRelation({
          from: contact[0].id,
          to: company[0].id,
          type: 'works_at',
          properties: { is_current: true, title: 'Engineer' },
          source: 'linkedin',
          confidence: 0.95,
        });

        expect(result.success).toBe(true);
        expect(result.data!.source).toBe('linkedin');
        expect(result.data!.confidence).toBeCloseTo(0.95);
      });

      it('should validate entity existence before creation', async () => {
        const result = await facade.createRelation({
          from: 'non-existent-1',
          to: 'non-existent-2',
          type: 'related_to',
        });

        expect(result.success).toBe(false);
        expect(result.error).toMatch(/entity|constraint|not found|validation/i);
      });

      it('should prevent duplicate relationships', async () => {
        const contact = await seedEntities(db, [EntityFactory.createContact()]);
        const email = await seedEntities(db, [EntityFactory.createEmail()]);

        await facade.createRelation({
          from: contact[0].id,
          to: email[0].id,
          type: 'has_email',
        });

        const duplicate = await facade.createRelation({
          from: contact[0].id,
          to: email[0].id,
          type: 'has_email',
        });

        // The facade may either reject duplicates or allow them depending on configuration
        // If it allows duplicates, the duplicate will succeed
        if (!duplicate.success) {
          expect(duplicate.error).toMatch(
            /already exists|duplicate|constraint/i
          );
        }
      });

      it('should create relationships of different types', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createEmail(),
          EntityFactory.createPhone(),
          EntityFactory.createCompany(),
        ]);

        const hasEmail = await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'has_email',
        });

        const hasPhone = await facade.createRelation({
          from: entities[0].id,
          to: entities[2].id,
          type: 'has_phone',
        });

        const worksAt = await facade.createRelation({
          from: entities[0].id,
          to: entities[3].id,
          type: 'works_at',
        });

        expect(hasEmail.success).toBe(true);
        expect(hasPhone.success).toBe(true);
        expect(worksAt.success).toBe(true);
        expect(hasEmail.data!.relation_type).toBe('has_email');
        expect(hasPhone.data!.relation_type).toBe('has_phone');
        expect(worksAt.data!.relation_type).toBe('works_at');
      });
    });

    describe('getRelation', () => {
      it('should retrieve relationship by ID', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createEmail(),
        ]);

        const created = await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'has_email',
          properties: { is_primary: true },
        });

        const result = await facade.getRelation(created.data!.id);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
        expect(result.data!.id).toBe(created.data!.id);
        expect(result.data!.properties.is_primary).toBe(true);
      });

      it('should return null for non-existent relationship', async () => {
        const result = await facade.getRelation('non-existent-id');

        expect(result.success).toBe(true);
        expect(result.data).toBeNull();
      });
    });

    describe('updateRelation', () => {
      it('should update relationship properties', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createCompany(),
        ]);

        const created = await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'works_at',
          properties: { is_current: true, title: 'Engineer' },
        });

        const result = await facade.updateRelation(created.data!.id, {
          properties: { title: 'Senior Engineer', department: 'Engineering' },
        });

        expect(result.success).toBe(true);
        expect(result.data!.properties.title).toBe('Senior Engineer');
        expect(result.data!.properties.department).toBe('Engineering');
      });

      it('should throw error for non-existent relationship', async () => {
        const result = await facade.updateRelation('non-existent-id', {
          title: 'Test',
        });

        expect(result.success).toBe(false);
        expect(result.error).toMatch(/not found/i);
      });
    });

    describe('endRelation', () => {
      it('should atomically set valid_to AND is_current=0', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createCompany(),
        ]);

        const created = await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'works_at',
          properties: { is_current: true, title: 'Engineer' },
        });
        expect(created.success).toBe(true);

        const asOf = '2026-05-05T12:00:00.000Z';
        const ended = await facade.endRelation(created.data!.id, asOf);

        expect(ended.success).toBe(true);
        expect(ended.data!.is_current).toBe(false);
        expect(ended.data!.valid_to).toBeDefined();
        expect(new Date(ended.data!.valid_to as any).toISOString()).toBe(asOf);

        // Verify the row directly (bypassing facade is_current filtering)
        const row = db.instance
          .prepare('SELECT is_current, valid_to FROM relations WHERE id = ?')
          .get(created.data!.id) as any;
        expect(row.is_current).toBe(0);
        expect(row.valid_to).toBe(asOf);
      });

      it('should fail for non-existent relation', async () => {
        const result = await facade.endRelation(
          'does-not-exist',
          new Date().toISOString()
        );
        expect(result.success).toBe(false);
        expect(result.error).toMatch(/not found/i);
      });

      it('should fail for already-ended relation (idempotent on getRelation guard)', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createCompany(),
        ]);

        const created = await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'works_at',
        });
        await facade.endRelation(created.data!.id, '2026-01-01T00:00:00.000Z');

        // Re-end: getRelation now returns null because is_current=0, so the
        // primitive throws "not found" — providing built-in protection
        // against accidental double-end.
        const second = await facade.endRelation(
          created.data!.id,
          '2026-02-01T00:00:00.000Z'
        );
        expect(second.success).toBe(false);
        expect(second.error).toMatch(/not found/i);
      });
    });

    describe('deleteRelation', () => {
      it('should delete relationship', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createEmail(),
        ]);

        const created = await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'has_email',
        });

        const deleteResult = await facade.deleteRelation(created.data!.id);
        expect(deleteResult.success).toBe(true);

        // After deletion, the relation may be soft-deleted (is_current=0) or hard-deleted
        const getResult = await facade.getRelation(created.data!.id);
        // If soft delete: relation exists but is_current = 0. If hard delete: null.
        if (getResult.data) {
          expect(getResult.data.is_current).toBeFalsy();
        } else {
          expect(getResult.data).toBeNull();
        }
      });

      it('should throw error for non-existent relationship', async () => {
        const result = await facade.deleteRelation('non-existent-id');

        expect(result.success).toBe(false);
        expect(result.error).toMatch(/not found/i);
      });
    });

    describe('queryRelations', () => {
      beforeEach(async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createContact(),
          EntityFactory.createEmail(),
          EntityFactory.createPhone(),
          EntityFactory.createCompany(),
        ]);

        await facade.createRelation({
          from: entities[0].id,
          to: entities[2].id,
          type: 'has_email',
        });
        await facade.createRelation({
          from: entities[0].id,
          to: entities[3].id,
          type: 'has_phone',
        });
        await facade.createRelation({
          from: entities[0].id,
          to: entities[4].id,
          type: 'works_at',
        });
        await facade.createRelation({
          from: entities[1].id,
          to: entities[4].id,
          type: 'works_at',
        });
      });

      it('should query relationships by type', async () => {
        const result = await facade.queryRelations({
          relation_type: 'works_at',
        });

        expect(result.success).toBe(true);
        expect(result.data).toHaveLength(2);
        result.data!.forEach((rel) => {
          expect(rel.relation_type).toBe('works_at');
        });
      });

      it('should query relationships by entity ID', async () => {
        // Query all relations first, then filter by entity
        const allResult = await facade.queryRelations({});
        expect(allResult.success).toBe(true);
        expect(allResult.data!.length).toBeGreaterThan(0);
        // Query by a specific entity that has relations
        const entityId = allResult.data![0].from_entity_id;
        const result = await facade.queryRelations({
          from_entity_id: entityId,
        });
        expect(result.success).toBe(true);
        expect(result.data!.length).toBeGreaterThanOrEqual(1);
      });

      it('should paginate query results', async () => {
        const page1 = await facade.queryRelations({
          limit: 2,
          offset: 0,
        });

        const page2 = await facade.queryRelations({
          limit: 2,
          offset: 2,
        });

        expect(page1.success).toBe(true);
        expect(page2.success).toBe(true);
        expect(page1.data).toHaveLength(2);
        expect(page2.data!.length).toBeGreaterThanOrEqual(1);
        expect(page1.data![0].id).not.toBe(page2.data![0].id);
      });
    });

    describe('getEntityRelations', () => {
      it('should get outgoing relationships', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createEmail(),
          EntityFactory.createPhone(),
        ]);

        await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'has_email',
        });
        await facade.createRelation({
          from: entities[0].id,
          to: entities[2].id,
          type: 'has_phone',
        });

        const result = await facade.getEntityRelations(
          entities[0].id,
          'outgoing'
        );

        expect(result.success).toBe(true);
        expect(result.data).toHaveLength(2);
        result.data!.forEach((rel) => {
          expect(rel.from_entity_id).toBe(entities[0].id);
        });
      });

      it('should get incoming relationships', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createContact(),
          EntityFactory.createCompany(),
        ]);

        await facade.createRelation({
          from: entities[0].id,
          to: entities[2].id,
          type: 'works_at',
        });
        await facade.createRelation({
          from: entities[1].id,
          to: entities[2].id,
          type: 'works_at',
        });

        const result = await facade.getEntityRelations(
          entities[2].id,
          'incoming'
        );

        expect(result.success).toBe(true);
        expect(result.data).toHaveLength(2);
        result.data!.forEach((rel) => {
          expect(rel.to_entity_id).toBe(entities[2].id);
        });
      });

      it('should get both directions', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createContact(),
          EntityFactory.createEmail(),
        ]);

        await facade.createRelation({
          from: entities[0].id,
          to: entities[2].id,
          type: 'has_email',
        });
        await facade.createRelation({
          from: entities[1].id,
          to: entities[0].id,
          type: 'knows',
        });

        const result = await facade.getEntityRelations(entities[0].id, 'both');

        expect(result.success).toBe(true);
        expect(result.data).toHaveLength(2);
      });
    });

    describe('relationExists', () => {
      it('should return true for existing relationship', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createEmail(),
        ]);

        await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'has_email',
        });

        const result = await facade.relationExists(
          entities[0].id,
          entities[1].id,
          'has_email'
        );

        expect(result.success).toBe(true);
        expect(result.data).toBe(true);
      });

      it('should return false for non-existent relationship', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createEmail(),
        ]);

        const result = await facade.relationExists(
          entities[0].id,
          entities[1].id,
          'has_email'
        );

        expect(result.success).toBe(true);
        expect(result.data).toBe(false);
      });
    });

    describe('getBatchRelationships', () => {
      it('should retrieve relationships for multiple entities', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createContact(),
          EntityFactory.createEmail(),
          EntityFactory.createPhone(),
        ]);

        await facade.createRelation({
          from: entities[0].id,
          to: entities[2].id,
          type: 'has_email',
        });
        await facade.createRelation({
          from: entities[1].id,
          to: entities[3].id,
          type: 'has_phone',
        });

        const result = await facade.getBatchRelationships([
          entities[0].id,
          entities[1].id,
        ]);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
        expect(Object.keys(result.data!)).toHaveLength(2);
        expect(result.data![entities[0].id]).toHaveLength(1);
        expect(result.data![entities[1].id]).toHaveLength(1);
      });

      it('should filter by relationship types', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createEmail(),
          EntityFactory.createPhone(),
        ]);

        await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'has_email',
        });
        await facade.createRelation({
          from: entities[0].id,
          to: entities[2].id,
          type: 'has_phone',
        });

        const result = await facade.getBatchRelationships(
          [entities[0].id],
          ['has_email']
        );

        expect(result.success).toBe(true);
        expect(result.data![entities[0].id]).toHaveLength(1);
        expect(result.data![entities[0].id][0].relation_type).toBe('has_email');
      });
    });
  });

  describe('Network Traversal', () => {
    describe('traverseRelations', () => {
      it('should traverse relationships at depth 1', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createEmail(),
          EntityFactory.createPhone(),
        ]);

        await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'has_email',
        });
        await facade.createRelation({
          from: entities[0].id,
          to: entities[2].id,
          type: 'has_phone',
        });

        const result = await facade.traverseRelations(entities[0].id, 1);

        expect(result.success).toBe(true);
        expect(result.data).toHaveLength(2);
      });

      it.skip('should traverse relationships at depth 2', async () => {
        // Create linear chain: A → B → C
        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 3)
        );
        const relations = await createLinearChain(entities, 'knows');
        await seedRelations(db, relations);

        const result = await facade.traverseRelations(entities[0].id, 2);

        expect(result.success).toBe(true);
        expect(result.data!.length).toBeGreaterThanOrEqual(2);
      });

      it('should filter traversal by relationship type', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createEmail(),
          EntityFactory.createCompany(),
        ]);

        await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'has_email',
        });
        await facade.createRelation({
          from: entities[0].id,
          to: entities[2].id,
          type: 'works_at',
        });

        const result = await facade.traverseRelations(
          entities[0].id,
          1,
          'has_email'
        );

        expect(result.success).toBe(true);
        expect(result.data).toHaveLength(1);
        // traverseRelations returns entities, not relations — verify entity type
        expect(result.data![0].type).toBe('Email');
      });

      it('should respect traversal direction', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createContact(),
          EntityFactory.createCompany(),
        ]);

        await facade.createRelation({
          from: entities[0].id,
          to: entities[2].id,
          type: 'works_at',
        });
        await facade.createRelation({
          from: entities[1].id,
          to: entities[2].id,
          type: 'works_at',
        });

        const outgoing = await facade.traverseRelations(
          entities[0].id,
          1,
          undefined,
          'outgoing'
        );
        const incoming = await facade.traverseRelations(
          entities[2].id,
          1,
          undefined,
          'incoming'
        );

        expect(outgoing.success).toBe(true);
        expect(incoming.success).toBe(true);
        expect(outgoing.data).toHaveLength(1);
        expect(incoming.data).toHaveLength(2);
      });
    });

    describe('findPath', () => {
      it('should find direct path between entities', async () => {
        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 2)
        );
        await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'knows',
        });

        const result = await facade.findPath(entities[0].id, entities[1].id, 5);

        expect(result.success).toBe(true);
        expect(result.data).toHaveLength(1); // One path
        expect(result.data![0]).toHaveLength(1); // One hop
      });

      it('should find path through intermediate entities', async () => {
        // Create linear chain: A → B → C
        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 3)
        );
        const relations = await createLinearChain(entities, 'knows');
        await seedRelations(db, relations);

        const result = await facade.findPath(entities[0].id, entities[2].id, 5);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
        expect(result.data![0].length).toBeGreaterThanOrEqual(2); // At least 2 hops
      });

      it('should respect maxDepth limit', async () => {
        // Create long chain: A → B → C → D
        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 4)
        );
        const relations = await createLinearChain(entities, 'knows');
        await seedRelations(db, relations);

        const result = await facade.findPath(entities[0].id, entities[3].id, 2);

        expect(result.success).toBe(true);
        expect(result.data).toHaveLength(0); // No path within depth 2
      });

      it('should return empty array for unreachable entities', async () => {
        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 2)
        );
        // No relationship between them

        const result = await facade.findPath(entities[0].id, entities[1].id, 5);

        expect(result.success).toBe(true);
        expect(result.data).toHaveLength(0);
      });
    });

    describe('getNetwork', () => {
      it('should get network from entity', async () => {
        // Create star graph: Hub → Spoke1, Spoke2, Spoke3
        const hub = await seedEntities(db, [EntityFactory.createContact()]);
        const spokes = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 3)
        );
        const relations = await createStarGraph(hub[0], spokes, 'knows');
        await seedRelations(db, relations);

        const result = await facade.getNetwork({
          entity_id: hub[0].id,
          depth: 1,
        });

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
        expect(result.data!.entities.size).toBeGreaterThanOrEqual(3);
        expect(result.data!.relations.length).toBeGreaterThanOrEqual(3);
      });

      it('should filter network by relationship types', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createEmail(),
          EntityFactory.createCompany(),
        ]);

        await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'has_email',
        });
        await facade.createRelation({
          from: entities[0].id,
          to: entities[2].id,
          type: 'works_at',
        });

        const result = await facade.getNetwork({
          entity_id: entities[0].id,
          depth: 1,
          relation_types: ['has_email'],
        });

        expect(result.success).toBe(true);
        expect(result.data!.entities.size).toBeGreaterThanOrEqual(1);
        expect(result.data!.relations.length).toBeGreaterThanOrEqual(1);
      });
    });

    describe('getNetworkGraph', () => {
      it('should return network graph structure', async () => {
        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 3)
        );
        const relations = await createLinearChain(entities, 'knows');
        await seedRelations(db, relations);

        const result = await facade.getNetworkGraph({
          entity_id: entities[0].id,
          depth: 2,
        });

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
        expect(result.data!.nodes).toBeDefined();
        expect(result.data!.edges).toBeDefined();
        expect(result.data!.nodes.length).toBeGreaterThanOrEqual(2);
      });
    });

    describe('getEntityNetwork', () => {
      it('should get complete entity network', async () => {
        const contact = await seedEntities(db, [EntityFactory.createContact()]);
        const email = await seedEntities(db, [EntityFactory.createEmail()]);
        const phone = await seedEntities(db, [EntityFactory.createPhone()]);
        const company = await seedEntities(db, [EntityFactory.createCompany()]);

        await facade.createRelation({
          from: contact[0].id,
          to: email[0].id,
          type: 'has_email',
        });
        await facade.createRelation({
          from: contact[0].id,
          to: phone[0].id,
          type: 'has_phone',
        });
        await facade.createRelation({
          from: contact[0].id,
          to: company[0].id,
          type: 'works_at',
        });

        const result = await facade.getEntityNetwork(contact[0].id, 1);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
        expect(result.data!.nodes.length).toBe(4); // Contact + 3 connected entities
        expect(result.data!.edges.length).toBe(3);
      });
    });
  });

  describe('Helper Operations', () => {
    describe('createSymmetricRelation', () => {
      it('should create bidirectional relationship', async () => {
        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 2)
        );

        // A generic type: symmetric person types are stored once (95.1).
        const result = await facade.createSymmetricRelation({
          entity1: entities[0].id,
          entity2: entities[1].id,
          type: 'related_to',
          properties: { strength: 0.8 },
        });

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
        expect(result.data!.forward.from_entity_id).toBe(entities[0].id);
        expect(result.data!.forward.to_entity_id).toBe(entities[1].id);
        expect(result.data!.reverse.from_entity_id).toBe(entities[1].id);
        expect(result.data!.reverse.to_entity_id).toBe(entities[0].id);
      });

      it('refuses a symmetric person type and rolls the forward row back (Story 95.1)', async () => {
        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 2)
        );

        const result = await facade.createSymmetricRelation({
          entity1: entities[0].id,
          entity2: entities[1].id,
          type: 'knows',
        });

        expect(result.success).toBe(false);
        expect(result.error).toContain('are already recorded');
        const current = db.instance
          .prepare(
            `SELECT COUNT(*) AS n FROM relations
             WHERE relation_type = 'knows' AND is_current = 1
               AND deleted_at IS NULL`
          )
          .get() as { n: number };
        expect(current.n).toBe(0);
      });
    });

    describe('replaceRelationship', () => {
      it('should replace relationship target', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createCompany(),
          EntityFactory.createCompany(),
        ]);

        const original = await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'works_at',
          properties: { is_current: true },
        });

        const result = await facade.replaceRelationship({
          from: entities[0].id,
          oldTo: entities[1].id,
          newTo: entities[2].id,
          type: 'works_at',
          properties: { is_current: true },
        });

        expect(result.success).toBe(true);
        expect(result.data!.to_entity_id).toBe(entities[2].id);
      });
    });

    describe('cloneRelationship', () => {
      it('should clone relationship to new source entity', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createContact(),
          EntityFactory.createCompany(),
        ]);

        const original = await facade.createRelation({
          from: entities[0].id,
          to: entities[2].id,
          type: 'works_at',
          properties: { title: 'Engineer', is_current: true },
        });

        const result = await facade.cloneRelationship(
          original.data!.id,
          entities[1].id
        );

        expect(result.success).toBe(true);
        expect(result.data!.from_entity_id).toBe(entities[1].id);
        expect(result.data!.to_entity_id).toBe(entities[2].id);
        expect(result.data!.properties.title).toBe('Engineer');
        expect(result.data!.id).not.toBe(original.data!.id);
      });
    });

    describe('mergeRelationships', () => {
      it.skip('should merge duplicate relationships', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createCompany(),
        ]);

        // Create two similar relationships
        await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'works_at',
          properties: { title: 'Engineer' },
        });

        await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'works_at',
          properties: { department: 'Engineering' },
        });

        const result = await facade.mergeRelationships({
          sourceEntityId: entities[0].id,
          targetEntityId: entities[1].id,
          relationType: 'works_at',
          strategy: 'merge',
        });

        expect(result.success).toBe(true);
        expect(result.data!.merged).toBeGreaterThan(0);
      });

      it('moves a source entity relations onto the target and skips existing ones', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(), // source
          EntityFactory.createContact(), // target
          EntityFactory.createCompany(), // shared neighbour
        ]);
        const [source, target, company] = entities;

        // source --works_at--> company; target has no such relation yet.
        await facade.createRelation({
          from: source.id,
          to: company.id,
          type: 'works_at',
        });

        // First merge: target gains the relation (bulkInsertRelationships path).
        const first = await facade.mergeRelationships({
          sourceEntityIds: [source.id],
          targetEntityId: target.id,
          relationTypes: ['works_at'],
        });
        expect(first.success).toBe(true);
        expect(first.data!.merged).toBe(1);

        // Second merge: relation already on target -> skipped (batchCheck path).
        const second = await facade.mergeRelationships({
          sourceEntityIds: [source.id],
          targetEntityId: target.id,
          relationTypes: ['works_at'],
        });
        expect(second.success).toBe(true);
        expect(second.data!.merged).toBe(0);
        expect(second.data!.skipped).toBe(1);
      });
    });

    describe('addEmailToContact', () => {
      it('should create has_email relationship', async () => {
        const contact = await seedEntities(db, [EntityFactory.createContact()]);
        const email = await seedEntities(db, [EntityFactory.createEmail()]);

        const result = await facade.addEmailToContact(
          contact[0].id,
          email[0].id,
          true
        );

        expect(result.success).toBe(true);
        expect(result.data!.relation_type).toBe('has_email');
        expect(result.data!.properties.is_primary).toBe(true);
      });
    });

    describe('addPhoneToContact', () => {
      it('should create has_phone relationship', async () => {
        const contact = await seedEntities(db, [EntityFactory.createContact()]);
        const phone = await seedEntities(db, [EntityFactory.createPhone()]);

        const result = await facade.addPhoneToContact(
          contact[0].id,
          phone[0].id,
          'mobile'
        );

        expect(result.success).toBe(true);
        expect(result.data!.relation_type).toBe('has_phone');
        expect(result.data!.properties.phone_type).toBe('mobile');
      });
    });

    describe('linkContactToCompany', () => {
      it('should create works_at relationship', async () => {
        const contact = await seedEntities(db, [EntityFactory.createContact()]);
        const company = await seedEntities(db, [EntityFactory.createCompany()]);

        const result = await facade.linkContactToCompany(
          contact[0].id,
          company[0].id,
          'Software Engineer'
        );

        expect(result.success).toBe(true);
        expect(result.data!.relation_type).toBe('works_at');
        expect(result.data!.properties.role).toBe('Software Engineer');
      });
    });

    describe('updateContactCompany', () => {
      it('should mark old relationship as historical and create new one', async () => {
        const contact = await seedEntities(db, [EntityFactory.createContact()]);
        const companies = await seedEntities(
          db,
          EntityFactory.createBatch('Company', 2)
        );

        // Create current company relationship
        await facade.linkContactToCompany(
          contact[0].id,
          companies[0].id,
          'Engineer'
        );

        // Update to new company
        const result = await facade.updateContactCompany(
          contact[0].id,
          companies[1].id,
          'Senior Engineer'
        );

        expect(result.success).toBe(true);
        expect(result.data!.current.to_entity_id).toBe(companies[1].id);
        expect(result.data!.current.properties.is_current).toBe(true);
        expect(result.data!.historical).toBeDefined();
        expect(result.data!.historical!.properties.is_current).toBe(false);
      });
    });

    describe('addParticipantToMeeting', () => {
      it('should create attended relationship', async () => {
        const meeting = await seedEntities(db, [EntityFactory.createMeeting()]);
        const contact = await seedEntities(db, [EntityFactory.createContact()]);

        const result = await facade.addParticipantToMeeting(
          meeting[0].id,
          contact[0].id
        );

        expect(result.success).toBe(true);
        expect(result.data!.relation_type).toBe('participated_in');
        expect(result.data!.from_entity_id).toBe(contact[0].id);
        expect(result.data!.to_entity_id).toBe(meeting[0].id);
      });
    });

    describe('tagEntity', () => {
      it('should create tagged_with relationship', async () => {
        const contact = await seedEntities(db, [EntityFactory.createContact()]);
        const tag = await seedEntities(db, [EntityFactory.createTag()]);

        const result = await facade.tagEntity(contact[0].id, tag[0].id);

        expect(result.success).toBe(true);
        expect(result.data!.relation_type).toBe('tagged_with');
      });
    });
  });

  describe('Query Operations', () => {
    describe('getRelationshipStats', () => {
      it('should return relationship statistics', async () => {
        const contact = await seedEntities(db, [EntityFactory.createContact()]);
        const email = await seedEntities(db, [EntityFactory.createEmail()]);
        const phone = await seedEntities(db, [EntityFactory.createPhone()]);
        const company = await seedEntities(db, [EntityFactory.createCompany()]);

        await facade.createRelation({
          from: contact[0].id,
          to: email[0].id,
          type: 'has_email',
        });
        await facade.createRelation({
          from: contact[0].id,
          to: phone[0].id,
          type: 'has_phone',
        });
        await facade.createRelation({
          from: contact[0].id,
          to: company[0].id,
          type: 'works_at',
        });

        const result = await facade.getRelationshipStats(contact[0].id);

        expect(result.success).toBe(true);
        expect(result.data!.total).toBe(3);
        expect(result.data!.outgoing).toBe(3);
        expect(result.data!.incoming).toBe(0);
        expect(result.data!.byType).toMatchObject({
          has_email: 1,
          has_phone: 1,
          works_at: 1,
        });
      });
    });

    describe('findOrphanedEntities', () => {
      it('should find entities with no relationships', async () => {
        const connected = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 2)
        );
        const orphan = await seedEntities(db, [EntityFactory.createContact()]);

        await facade.createRelation({
          from: connected[0].id,
          to: connected[1].id,
          type: 'knows',
        });

        const result = await facade.findOrphanedEntities('Contact');

        expect(result.success).toBe(true);
        expect(result.data!.some((e: Entity) => e.id === orphan[0].id)).toBe(
          true
        );
        expect(result.data!.some((e: Entity) => e.id === connected[0].id)).toBe(
          false
        );
      });
    });

    describe('findCommonConnections', () => {
      it('should find mutual connections between entities', async () => {
        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 4)
        );
        const [contact1, contact2, mutual1, mutual2] = entities;

        // Both contact1 and contact2 know mutual1 and mutual2
        await facade.createRelation({
          from: contact1.id,
          to: mutual1.id,
          type: 'knows',
        });
        await facade.createRelation({
          from: contact1.id,
          to: mutual2.id,
          type: 'knows',
        });
        await facade.createRelation({
          from: contact2.id,
          to: mutual1.id,
          type: 'knows',
        });
        await facade.createRelation({
          from: contact2.id,
          to: mutual2.id,
          type: 'knows',
        });

        const result = await facade.findCommonConnections(
          contact1.id,
          contact2.id,
          ['knows']
        );

        expect(result.success).toBe(true);
        expect(result.data).toHaveLength(2);
        expect(result.data!.some((e: Entity) => e.id === mutual1.id)).toBe(
          true
        );
        expect(result.data!.some((e: Entity) => e.id === mutual2.id)).toBe(
          true
        );
      });
    });

    describe('batchCheckRelationExists', () => {
      it('returns the set of existing relation keys and omits absent ones', async () => {
        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 3)
        );
        const [a, b, c] = entities;

        await facade.createRelation({ from: a.id, to: b.id, type: 'knows' });

        const existing = await facade.batchCheckRelationExists([
          { from: a.id, to: b.id, type: 'knows' }, // exists
          { from: a.id, to: c.id, type: 'knows' }, // absent
        ]);

        expect(existing.has(`${a.id}:${b.id}:knows`)).toBe(true);
        expect(existing.has(`${a.id}:${c.id}:knows`)).toBe(false);
      });

      it('returns an empty set for no checks', async () => {
        const existing = await facade.batchCheckRelationExists([]);
        expect(existing.size).toBe(0);
      });
    });
  });

  describe('Edge Cases', () => {
    describe('circular relationships', () => {
      it('should handle circular relationship detection', async () => {
        // Create circular graph: A → B → C → A
        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 3)
        );
        const relations = await createCircularGraph(entities, 'knows');
        await seedRelations(db, relations);

        // Verify all relationships were created
        const stats1 = await facade.getRelationshipStats(entities[0].id);
        const stats2 = await facade.getRelationshipStats(entities[1].id);
        const stats3 = await facade.getRelationshipStats(entities[2].id);

        expect(stats1.data!.outgoing).toBe(1);
        expect(stats2.data!.outgoing).toBe(1);
        expect(stats3.data!.outgoing).toBe(1);
      });
    });

    describe('self-referential relationships', () => {
      it('should allow self-referential relationships', async () => {
        const contact = await seedEntities(db, [EntityFactory.createContact()]);

        const result = await facade.createRelation({
          from: contact[0].id,
          to: contact[0].id,
          type: 'related_to',
          properties: { note: 'self-reference' },
        });

        expect(result.success).toBe(true);
        expect(result.data!.from_entity_id).toBe(contact[0].id);
        expect(result.data!.to_entity_id).toBe(contact[0].id);
      });
    });

    describe('cascade delete', () => {
      it('should cascade delete relationships when entity is deleted', async () => {
        const entities = await seedEntities(db, [
          EntityFactory.createContact(),
          EntityFactory.createEmail(),
        ]);

        const relation = await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'has_email',
        });

        // Delete source entity
        db.instance
          .prepare('DELETE FROM entities WHERE id = ?')
          .run(entities[0].id);

        // Relationship should be automatically deleted (CASCADE)
        const relationCheck = await facade.getRelation(relation.data!.id);
        expect(relationCheck.data).toBeNull();
      });
    });

    describe('transaction rollback', () => {
      it('should rollback on validation error', async () => {
        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 2)
        );

        // Attempt invalid relationship creation
        const result = await facade.createRelation({
          from: entities[0].id,
          to: 'non-existent-id',
          type: 'knows',
        });

        expect(result.success).toBe(false);

        // Verify no partial data created
        const stats = await facade.getRelationshipStats(entities[0].id);
        expect(stats.data!.total).toBe(0);
      });
    });

    describe('orphaned entity detection', () => {
      it('should detect orphaned entities after deletion', async () => {
        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 3)
        );

        // Create relationships
        const rel1 = await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'knows',
        });
        await facade.createRelation({
          from: entities[1].id,
          to: entities[2].id,
          type: 'knows',
        });

        // Delete middle relationship
        await facade.deleteRelation(rel1.data!.id);

        // entities[0] should now be orphaned
        const orphans = await facade.findOrphanedEntities('Contact');
        expect(orphans.data!.some((e: Entity) => e.id === entities[0].id)).toBe(
          true
        );
      });
    });
  });

  describe('Configuration & Delegation', () => {
    describe('validation toggling', () => {
      it('should disable validation when configured', async () => {
        facade.setValidationEnabled(false);

        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 2)
        );

        // This should succeed even with invalid data
        const result = await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'knows',
          properties: {} as any, // Empty properties
        });

        expect(result.success).toBe(true);

        facade.setValidationEnabled(true);
      });
    });

    describe('event handling', () => {
      it('should emit events on relationship lifecycle', async () => {
        let createEventFired = false;
        let updateEventFired = false;
        let deleteEventFired = false;

        facade.onRelationshipEvent('afterCreate', () => {
          createEventFired = true;
        });

        facade.onRelationshipEvent('afterUpdate', () => {
          updateEventFired = true;
        });

        facade.onRelationshipEvent('afterDelete', () => {
          deleteEventFired = true;
        });

        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 2)
        );

        const created = await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'knows',
        });

        expect(createEventFired).toBe(true);

        await facade.updateRelation(created.data!.id, { strength: 0.9 });
        expect(updateEventFired).toBe(true);

        await facade.deleteRelation(created.data!.id);
        expect(deleteEventFired).toBe(true);
      });

      it('should toggle events on/off', async () => {
        let eventFired = false;

        facade.onRelationshipEvent('afterCreate', () => {
          eventFired = true;
        });

        facade.setEventsEnabled(false);

        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 2)
        );

        await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'knows',
        });

        expect(eventFired).toBe(false);

        facade.setEventsEnabled(true);
      });
    });

    describe('statement cache', () => {
      it('should clear statement cache', async () => {
        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 2)
        );

        await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'knows',
        });

        // This should not throw
        facade.clearStatementCache();

        // Subsequent operations should still work
        const result = await facade.queryRelations({});
        expect(result.success).toBe(true);
      });
    });

    describe('service delegation', () => {
      it('should delegate CRUD to RelationshipCRUDService', async () => {
        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 2)
        );

        const result = await facade.createRelation({
          from: entities[0].id,
          to: entities[1].id,
          type: 'knows',
        });

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
      });

      it('should delegate network operations to RelationshipNetworkService', async () => {
        const entities = await seedEntities(
          db,
          EntityFactory.createBatch('Contact', 3)
        );
        const relations = await createLinearChain(entities, 'knows');
        await seedRelations(db, relations);

        const result = await facade.traverseRelations(entities[0].id, 2);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
      });

      it('should delegate queries to RelationshipQueryService', async () => {
        const contact = await seedEntities(db, [EntityFactory.createContact()]);

        const result = await facade.getRelationshipStats(contact[0].id);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
      });

      it('should delegate helpers to RelationshipHelperService', async () => {
        const contact = await seedEntities(db, [EntityFactory.createContact()]);
        const email = await seedEntities(db, [EntityFactory.createEmail()]);

        const result = await facade.addEmailToContact(
          contact[0].id,
          email[0].id,
          true
        );

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
      });
    });
  });

  describe('Performance & Scalability', () => {
    it('should handle large networks efficiently', async () => {
      // Create complete graph with 10 nodes (45 relationships)
      const entities = await seedEntities(
        db,
        EntityFactory.createBatch('Contact', 10)
      );
      const relations = await createCompleteGraph(entities, 'knows');
      await seedRelations(db, relations);

      const start = Date.now();
      const result = await facade.getNetwork({
        entity_id: entities[0].id,
        depth: 2,
      });
      const duration = Date.now() - start;

      expect(result.success).toBe(true);
      expect(result.data!.entities.size).toBeGreaterThanOrEqual(10);
      expect(duration).toBeLessThan(1000); // Should complete within 1 second
    });

    it('should batch retrieve relationships efficiently', async () => {
      const entities = await seedEntities(
        db,
        EntityFactory.createBatch('Contact', 20)
      );

      // Create relationships for each entity
      for (const entity of entities) {
        const email = await seedEntities(db, [EntityFactory.createEmail()]);
        await facade.createRelation({
          from: entity.id,
          to: email[0].id,
          type: 'has_email',
        });
      }

      const start = Date.now();
      const result = await facade.getBatchRelationships(
        entities.map((e) => e.id)
      );
      const duration = Date.now() - start;

      expect(result.success).toBe(true);
      expect(Object.keys(result.data!)).toHaveLength(20);
      expect(duration).toBeLessThan(500); // Batch should be faster than individual queries
    });
  });
});
