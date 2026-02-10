/**
 * EntityServiceFacade Integration Tests
 *
 * Validates facade-level integration between specialized services:
 * - EntityCRUDService (create, read, update, delete)
 * - EntityBatchService (batch operations)
 * - EntityQueryService (complex queries)
 * - EntityCacheService (caching layer)
 * - ContactListService (contact-specific operations)
 * - EntityValidationService (validation logic)
 *
 * @module tests/integration/kg/EntityServiceFacade
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import { EntityServiceFacade } from '../../../src/services/kg/EntityServiceFacade';
import {
  createTestDatabase,
  teardownTestDatabase,
  TestDatabase,
} from '../../helpers/test-database';
import { createEntityServiceFacade } from '../../helpers/facade-factory';
import { EntityFactory } from '../../helpers/entity-factory';
import type { Entity } from '../../../src/types';

describe('EntityServiceFacade Integration Tests', () => {
  let facade: EntityServiceFacade;
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase({ mode: 'memory' });
    facade = createEntityServiceFacade(db.instance);
  });

  afterEach(async () => {
    await teardownTestDatabase(db);
  });

  describe('CRUD Operations', () => {
    describe('createEntity', () => {
      it('should create entity with ServiceResult', async () => {
        const result = await facade.createEntity('Contact', {
          first_name: 'John',
          last_name: 'Doe',
        });

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
        expect(result.data!.id).toBeDefined();
        expect(result.data!.type).toBe('Contact');
        expect(result.data!.properties.first_name).toBe('John');
        expect(result.data!.properties.last_name).toBe('Doe');
        expect(result.data!.created_at).toBeDefined();
      });

      it('should create entity with metadata', async () => {
        const result = await facade.createEntity('Contact', {
          first_name: 'Meta',
          last_name: 'Test',
        });

        expect(result.success).toBe(true);
        expect(result.data!.id).toBeDefined();
      });

      it('should create multiple entity types', async () => {
        const contact = await facade.createEntity('Contact', {
          first_name: 'Test',
          last_name: 'Contact',
        });
        const company = await facade.createEntity('Company', {
          name: 'Test Corp',
        });
        const email = await facade.createEntity('Email', {
          address: 'test@example.com',
        });

        expect(contact.success).toBe(true);
        expect(contact.data!.type).toBe('Contact');
        expect(company.success).toBe(true);
        expect(company.data!.type).toBe('Company');
        expect(email.success).toBe(true);
        expect(email.data!.type).toBe('Email');
      });
    });

    describe('getEntity', () => {
      it('should retrieve entity by ID', async () => {
        const created = await facade.createEntity('Contact', {
          first_name: 'John',
          last_name: 'Doe',
        });
        expect(created.success).toBe(true);

        const retrieved = await facade.getEntity(created.data!.id);

        expect(retrieved.success).toBe(true);
        expect(retrieved.data).toBeDefined();
        expect(retrieved.data!.id).toBe(created.data!.id);
        expect(retrieved.data!.properties.first_name).toBe('John');
      });

      it('should return null for non-existent entity', async () => {
        const result = await facade.getEntity('non-existent-id');

        expect(result.success).toBe(true);
        expect(result.data).toBeNull();
      });

      it('should return cached entity on second read', async () => {
        const created = await facade.createEntity('Contact', {
          first_name: 'Cache',
          last_name: 'Test',
        });
        expect(created.success).toBe(true);

        // First read
        const first = await facade.getEntity(created.data!.id);
        // Second read (should hit cache)
        const second = await facade.getEntity(created.data!.id);

        expect(second.success).toBe(true);
        expect(second.data!.id).toBe(first.data!.id);
      });
    });

    describe('updateEntity', () => {
      it('should update entity properties', async () => {
        const created = await facade.createEntity('Contact', {
          first_name: 'John',
          last_name: 'Doe',
        });
        expect(created.success).toBe(true);

        const updated = await facade.updateEntity(created.data!.id, {
          properties: { first_name: 'Jane' },
        });

        expect(updated.success).toBe(true);
        expect(updated.data!.properties.first_name).toBe('Jane');
      });

      it('should return error for non-existent entity', async () => {
        const result = await facade.updateEntity(
          'a1b2c3d4-e5f6-4a7b-8c9d-e0f1a2b3c4d5',
          { properties: { first_name: 'Test' } }
        );

        expect(result.success).toBe(false);
      });
    });

    describe('deleteEntity', () => {
      it('should delete entity (soft delete)', async () => {
        const created = await facade.createEntity('Contact', {
          first_name: 'Delete',
          last_name: 'Me',
        });
        expect(created.success).toBe(true);

        const deleted = await facade.deleteEntity(created.data!.id);
        expect(deleted.success).toBe(true);

        // Entity should not be found (soft deleted)
        const retrieved = await facade.getEntity(created.data!.id);
        expect(retrieved.success).toBe(true);
        expect(retrieved.data).toBeNull();
      });

      it('should return error for non-existent entity', async () => {
        const result = await facade.deleteEntity(
          'a1b2c3d4-e5f6-4a7b-8c9d-e0f1a2b3c4d5'
        );
        expect(result.success).toBe(false);
      });
    });
  });

  describe('Batch Operations', () => {
    it('should batch create multiple entities', async () => {
      const entities = [
        { type: 'Contact' as const, data: { first_name: 'A', last_name: 'One' } },
        { type: 'Contact' as const, data: { first_name: 'B', last_name: 'Two' } },
        { type: 'Contact' as const, data: { first_name: 'C', last_name: 'Three' } },
      ];

      const result = await facade.batchCreate(entities);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should batch get multiple entities', async () => {
      const e1 = await facade.createEntity('Contact', { first_name: 'Get1', last_name: 'Test' });
      const e2 = await facade.createEntity('Contact', { first_name: 'Get2', last_name: 'Test' });
      expect(e1.success).toBe(true);
      expect(e2.success).toBe(true);

      const result = await facade.batchGet([e1.data!.id, e2.data!.id]);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should batch delete multiple entities', async () => {
      const e1 = await facade.createEntity('Contact', { first_name: 'Del1', last_name: 'Test' });
      const e2 = await facade.createEntity('Contact', { first_name: 'Del2', last_name: 'Test' });
      expect(e1.success).toBe(true);
      expect(e2.success).toBe(true);

      const result = await facade.batchDelete([e1.data!.id, e2.data!.id]);

      expect(result.success).toBe(true);
    });
  });

  describe('Query Operations', () => {
    beforeEach(async () => {
      // Seed test data
      for (let i = 0; i < 5; i++) {
        await facade.createEntity('Contact', {
          first_name: `Contact${i}`,
          last_name: 'Test',
        });
      }
      for (let i = 0; i < 3; i++) {
        await facade.createEntity('Company', {
          name: `Company${i}`,
        });
      }
    });

    it('should query entities by type', async () => {
      const result = await facade.queryEntities({ type: 'Contact' });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.entities.length).toBe(5);
    });

    it('should count entities by type', async () => {
      const contactCount = await facade.countEntities({ type: 'Contact' });
      const companyCount = await facade.countEntities({ type: 'Company' });

      expect(contactCount.success).toBe(true);
      expect(contactCount.data).toBe(5);
      expect(companyCount.success).toBe(true);
      expect(companyCount.data).toBe(3);
    });

    it('should query entities with pagination', async () => {
      const page1 = await facade.queryEntities(
        { type: 'Contact' },
        { limit: 2, offset: 0 }
      );
      const page2 = await facade.queryEntities(
        { type: 'Contact' },
        { limit: 2, offset: 2 }
      );

      expect(page1.success).toBe(true);
      expect(page1.data!.entities.length).toBe(2);
      expect(page2.success).toBe(true);
      expect(page2.data!.entities.length).toBe(2);
      // Verify different entities
      expect(page1.data!.entities[0].id).not.toBe(page2.data!.entities[0].id);
    });
  });

  describe('Entity Existence', () => {
    it('should check if entity exists', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Exists',
        last_name: 'Test',
      });
      expect(created.success).toBe(true);

      const exists = await facade.entityExists(created.data!.id);
      expect(exists.success).toBe(true);
      expect(exists.data).toBe(true);
    });

    it('should return false for non-existent entity', async () => {
      const exists = await facade.entityExists('non-existent-id');
      expect(exists.success).toBe(true);
      expect(exists.data).toBe(false);
    });
  });

  describe('Cache Operations', () => {
    it('should provide cache stats', () => {
      const stats = facade.getCacheStats();

      expect(stats).toBeDefined();
      expect(typeof stats.hits).toBe('number');
      expect(typeof stats.misses).toBe('number');
    });

    it('should clear cache without error', () => {
      expect(() => facade.clearCache()).not.toThrow();
    });
  });
});
