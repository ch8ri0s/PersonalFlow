/**
 * Test suite for Database Assertion Helpers
 *
 * Validates the assertion helper utilities work correctly
 * with the TestDatabase class.
 *
 * @module tests/helpers/assertions.test
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock required modules to use real implementations
vi.unmock('../../helpers/test-database');
vi.unmock('better-sqlite3');
import {
  createTestDatabase,
  teardownTestDatabase,
  seedEntities,
  seedRelations,
  type TestDatabase,
} from '../../helpers/test-database';
import {
  expectDatabaseState,
  expectEntityExists,
  expectEntityNotExists,
  expectRelationExists,
  expectRelationNotExists,
  expectEntityProperties,
  expectEntityCount,
  expectRelationCount,
  expectTotalEntities,
  expectTotalRelations,
  getEntity,
  getRelation,
} from '../../helpers/assertions';

describe('Database Assertion Helpers', () => {
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase();
  });

  afterEach(async () => {
    await teardownTestDatabase(db);
  });

  describe('expectDatabaseState', () => {
    it('should validate entity counts by type', async () => {
      await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
        { type: 'Contact', name: 'Jane Smith' },
        { type: 'Company', name: 'Acme Corp' },
      ]);

      await expectDatabaseState(db, {
        entities: {
          Contact: 2,
          Company: 1,
        },
      });
    });

    it('should validate relation counts by type', async () => {
      const entities = await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
        { type: 'Company', name: 'Acme Corp' },
      ]);

      await seedRelations(db, [
        {
          from_entity_id: entities[0].id,
          to_entity_id: entities[1].id,
          relation_type: 'works_at',
        },
      ]);

      await expectDatabaseState(db, {
        relations: {
          works_at: 1,
        },
      });
    });

    it('should validate total counts', async () => {
      await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
        { type: 'Contact', name: 'Jane Smith' },
        { type: 'Company', name: 'Acme Corp' },
      ]);

      await expectDatabaseState(db, {
        totalEntities: 3,
      });
    });

    it('should fail when counts do not match', async () => {
      await seedEntities(db, [{ type: 'Contact', name: 'John Doe' }]);

      await expect(
        expectDatabaseState(db, {
          entities: {
            Contact: 2,
          },
        })
      ).rejects.toThrow();
    });
  });

  describe('expectEntityExists', () => {
    it('should pass when entity exists and is current', async () => {
      const entities = await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
      ]);

      await expectEntityExists(db, entities[0].id);
    });

    it('should fail when entity does not exist', async () => {
      await expect(expectEntityExists(db, 'non-existent-id')).rejects.toThrow();
    });

    it('should fail when entity is soft-deleted', async () => {
      const entities = await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
      ]);

      // Soft delete the entity
      db.instance
        .prepare('UPDATE entities SET deleted_at = ? WHERE id = ?')
        .run(new Date().toISOString(), entities[0].id);

      await expect(expectEntityExists(db, entities[0].id)).rejects.toThrow();
    });
  });

  describe('expectEntityNotExists', () => {
    it('should pass when entity does not exist', async () => {
      await expectEntityNotExists(db, 'non-existent-id');
    });

    it('should pass when entity is soft-deleted', async () => {
      const entities = await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
      ]);

      // Soft delete the entity
      db.instance
        .prepare('UPDATE entities SET deleted_at = ? WHERE id = ?')
        .run(new Date().toISOString(), entities[0].id);

      await expectEntityNotExists(db, entities[0].id);
    });

    it('should fail when entity exists and is current', async () => {
      const entities = await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
      ]);

      await expect(expectEntityNotExists(db, entities[0].id)).rejects.toThrow();
    });
  });

  describe('expectRelationExists', () => {
    it('should pass when relation exists', async () => {
      const entities = await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
        { type: 'Company', name: 'Acme Corp' },
      ]);

      await seedRelations(db, [
        {
          from_entity_id: entities[0].id,
          to_entity_id: entities[1].id,
          relation_type: 'works_at',
        },
      ]);

      await expectRelationExists(
        db,
        entities[0].id,
        entities[1].id,
        'works_at'
      );
    });

    it('should validate relation properties', async () => {
      const entities = await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
        { type: 'Company', name: 'Acme Corp' },
      ]);

      await seedRelations(db, [
        {
          from_entity_id: entities[0].id,
          to_entity_id: entities[1].id,
          relation_type: 'works_at',
          properties: { title: 'Software Engineer', department: 'Engineering' },
          confidence: 0.95,
        },
      ]);

      await expectRelationExists(
        db,
        entities[0].id,
        entities[1].id,
        'works_at',
        {
          properties: {
            title: 'Software Engineer',
          },
          confidence: 0.95,
        }
      );
    });

    it('should fail when relation does not exist', async () => {
      const entities = await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
        { type: 'Company', name: 'Acme Corp' },
      ]);

      await expect(
        expectRelationExists(db, entities[0].id, entities[1].id, 'works_at')
      ).rejects.toThrow();
    });
  });

  describe('expectRelationNotExists', () => {
    it('should pass when relation does not exist', async () => {
      const entities = await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
        { type: 'Company', name: 'Acme Corp' },
      ]);

      await expectRelationNotExists(
        db,
        entities[0].id,
        entities[1].id,
        'works_at'
      );
    });

    it('should pass when relation is soft-deleted', async () => {
      const entities = await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
        { type: 'Company', name: 'Acme Corp' },
      ]);

      const relations = await seedRelations(db, [
        {
          from_entity_id: entities[0].id,
          to_entity_id: entities[1].id,
          relation_type: 'works_at',
        },
      ]);

      // Soft delete the relation
      db.instance
        .prepare('UPDATE relations SET deleted_at = ? WHERE id = ?')
        .run(new Date().toISOString(), relations[0].id);

      await expectRelationNotExists(
        db,
        entities[0].id,
        entities[1].id,
        'works_at'
      );
    });

    it('should fail when relation exists and is current', async () => {
      const entities = await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
        { type: 'Company', name: 'Acme Corp' },
      ]);

      await seedRelations(db, [
        {
          from_entity_id: entities[0].id,
          to_entity_id: entities[1].id,
          relation_type: 'works_at',
        },
      ]);

      await expect(
        expectRelationNotExists(db, entities[0].id, entities[1].id, 'works_at')
      ).rejects.toThrow();
    });
  });

  describe('expectEntityProperties', () => {
    it('should validate entity type and name', async () => {
      const entities = await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
      ]);

      await expectEntityProperties(db, entities[0].id, {
        type: 'Contact',
        name: 'John Doe',
      });
    });

    it('should validate entity properties (partial match)', async () => {
      const entities = await seedEntities(db, [
        {
          type: 'Contact',
          name: 'John Doe',
          properties: {
            email: 'john@example.com',
            phone: '555-1234',
            status: 'active',
          },
        },
      ]);

      await expectEntityProperties(db, entities[0].id, {
        properties: {
          email: 'john@example.com',
          status: 'active',
        },
      });
    });

    it('should validate confidence and source', async () => {
      const entities = await seedEntities(db, [
        {
          type: 'Contact',
          name: 'John Doe',
          confidence: 0.85,
          source: 'gmail',
        },
      ]);

      await expectEntityProperties(db, entities[0].id, {
        confidence: 0.85,
        source: 'gmail',
      });
    });

    it('should validate is_current flag', async () => {
      const entities = await seedEntities(db, [
        {
          type: 'Contact',
          name: 'John Doe',
          is_current: 1,
        },
      ]);

      await expectEntityProperties(db, entities[0].id, {
        is_current: 1,
        shouldBeCurrent: true,
      });
    });

    it('should fail when properties do not match', async () => {
      const entities = await seedEntities(db, [
        {
          type: 'Contact',
          name: 'John Doe',
          properties: { email: 'john@example.com' },
        },
      ]);

      await expect(
        expectEntityProperties(db, entities[0].id, {
          properties: {
            email: 'jane@example.com',
          },
        })
      ).rejects.toThrow();
    });
  });

  describe('convenience helpers', () => {
    it('should validate entity count', async () => {
      await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
        { type: 'Contact', name: 'Jane Smith' },
      ]);

      await expectEntityCount(db, 'Contact', 2);
    });

    it('should validate relation count', async () => {
      const entities = await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
        { type: 'Company', name: 'Acme Corp' },
      ]);

      await seedRelations(db, [
        {
          from_entity_id: entities[0].id,
          to_entity_id: entities[1].id,
          relation_type: 'works_at',
        },
      ]);

      await expectRelationCount(db, 'works_at', 1);
    });

    it('should validate total entities', async () => {
      await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
        { type: 'Contact', name: 'Jane Smith' },
        { type: 'Company', name: 'Acme Corp' },
      ]);

      await expectTotalEntities(db, 3);
    });

    it('should validate total relations', async () => {
      const entities = await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
        { type: 'Company', name: 'Acme Corp' },
      ]);

      await seedRelations(db, [
        {
          from_entity_id: entities[0].id,
          to_entity_id: entities[1].id,
          relation_type: 'works_at',
        },
      ]);

      await expectTotalRelations(db, 1);
    });
  });

  describe('query helpers', () => {
    it('should retrieve entity for custom assertions', async () => {
      const entities = await seedEntities(db, [
        {
          type: 'Contact',
          name: 'John Doe',
          properties: { email: 'john@example.com' },
        },
      ]);

      const entity = await getEntity(db, entities[0].id);

      expect(entity).toBeDefined();
      expect(entity?.name).toBe('John Doe');
      expect(entity?.properties.email).toBe('john@example.com');
    });

    it('should return null for non-existent entity', async () => {
      const entity = await getEntity(db, 'non-existent-id');

      expect(entity).toBeNull();
    });

    it('should retrieve relation for custom assertions', async () => {
      const entities = await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
        { type: 'Company', name: 'Acme Corp' },
      ]);

      await seedRelations(db, [
        {
          from_entity_id: entities[0].id,
          to_entity_id: entities[1].id,
          relation_type: 'works_at',
          properties: { title: 'Software Engineer' },
        },
      ]);

      const relation = await getRelation(
        db,
        entities[0].id,
        entities[1].id,
        'works_at'
      );

      expect(relation).toBeDefined();
      expect(relation?.relation_type).toBe('works_at');
      expect(relation?.properties.title).toBe('Software Engineer');
    });

    it('should return null for non-existent relation', async () => {
      const entities = await seedEntities(db, [
        { type: 'Contact', name: 'John Doe' },
        { type: 'Company', name: 'Acme Corp' },
      ]);

      const relation = await getRelation(
        db,
        entities[0].id,
        entities[1].id,
        'works_at'
      );

      expect(relation).toBeNull();
    });
  });
});
