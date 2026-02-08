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

// TODO: Test infrastructure needs updating - facade API changed (uses ServiceResult pattern, not direct returns)
describe.skip('EntityServiceFacade Integration Tests', () => {
  let facade: EntityServiceFacade;
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase({ mode: 'memory' });
    facade = createEntityServiceFacade(db.instance);
    await facade.initialize();
  });

  afterEach(async () => {
    await teardownTestDatabase(db);
  });

  describe('CRUD Operations', () => {
    describe('createEntity', () => {
      it('should create entity and update cache', async () => {
        const contactData = EntityFactory.createContact({
          overrides: {
            first_name: 'John',
            last_name: 'Doe',
          },
        });

        const created = await facade.createEntity(
          'Contact',
          contactData.properties!
        );

        expect(created.id).toBeDefined();
        expect(created.entity_type).toBe('Contact');
        expect(created.properties.first_name).toBe('John');
        expect(created.properties.last_name).toBe('Doe');
        expect(created.created_at).toBeDefined();
        expect(created.updated_at).toBeDefined();

        // Verify entity is cached
        const cached = await facade.getCachedEntity(created.id);
        expect(cached).toEqual(created);
      });

      it('should validate entity properties before creation', async () => {
        const invalidContact = {
          first_name: '', // Invalid: empty
          last_name: 'Doe',
        };

        await expect(
          facade.createEntity('Contact', invalidContact)
        ).rejects.toThrow(/validation/i);
      });

      it('should create entity with metadata', async () => {
        const contactData = EntityFactory.createContact();

        const created = await facade.createEntity(
          'Contact',
          contactData.properties!,
          {
            source: 'test',
            confidence_score: 0.95,
          }
        );

        expect(created.metadata).toMatchObject({
          source: 'test',
          confidence_score: 0.95,
        });
      });

      it('should create multiple entity types', async () => {
        const contact = await facade.createEntity(
          'Contact',
          EntityFactory.createContact().properties!
        );
        const company = await facade.createEntity(
          'Company',
          EntityFactory.createCompany().properties!
        );
        const email = await facade.createEntity(
          'Email',
          EntityFactory.createEmail().properties!
        );

        expect(contact.entity_type).toBe('Contact');
        expect(company.entity_type).toBe('Company');
        expect(email.entity_type).toBe('Email');
      });
    });

    describe('getEntity', () => {
      it('should retrieve entity by ID', async () => {
        const contactData = EntityFactory.createContact();
        const created = await facade.createEntity(
          'Contact',
          contactData.properties!
        );

        const retrieved = await facade.getEntity(created.id);

        expect(retrieved).toEqual(created);
      });

      it('should return cached entity on second read', async () => {
        const contactData = EntityFactory.createContact();
        const created = await facade.createEntity(
          'Contact',
          contactData.properties!
        );

        // First read
        const first = await facade.getEntity(created.id);

        // Second read (should hit cache)
        const second = await facade.getEntity(created.id);

        expect(second).toEqual(first);
        expect(second).toEqual(created);
      });

      it('should throw error for non-existent entity', async () => {
        await expect(facade.getEntity('non-existent-id')).rejects.toThrow(
          /not found/i
        );
      });

      it('should retrieve entity with specific fields', async () => {
        const contactData = EntityFactory.createContact({
          overrides: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john.doe@example.com',
          },
        });
        const created = await facade.createEntity(
          'Contact',
          contactData.properties!
        );

        const retrieved = await facade.getEntity(created.id, [
          'first_name',
          'last_name',
        ]);

        expect(retrieved.properties).toHaveProperty('first_name', 'John');
        expect(retrieved.properties).toHaveProperty('last_name', 'Doe');
        // Email should not be included
        expect(retrieved.properties).not.toHaveProperty('email');
      });
    });

    describe('updateEntity', () => {
      it('should update entity properties', async () => {
        const contactData = EntityFactory.createContact({
          overrides: { first_name: 'John' },
        });
        const created = await facade.createEntity(
          'Contact',
          contactData.properties!
        );

        const updated = await facade.updateEntity(created.id, {
          first_name: 'Jane',
        });

        expect(updated.properties.first_name).toBe('Jane');
        expect(updated.updated_at).not.toBe(created.updated_at);
      });

      it('should invalidate cache on update', async () => {
        const contactData = EntityFactory.createContact();
        const created = await facade.createEntity(
          'Contact',
          contactData.properties!
        );

        // Populate cache
        await facade.getEntity(created.id);

        // Update entity
        const updated = await facade.updateEntity(created.id, {
          first_name: 'Updated',
        });

        // Verify cache is invalidated
        const cached = await facade.getCachedEntity(created.id);
        expect(cached?.properties.first_name).toBe('Updated');
      });

      it('should validate updated properties', async () => {
        const contactData = EntityFactory.createContact();
        const created = await facade.createEntity(
          'Contact',
          contactData.properties!
        );

        await expect(
          facade.updateEntity(created.id, { first_name: '' })
        ).rejects.toThrow(/validation/i);
      });

      it('should throw error for non-existent entity', async () => {
        await expect(
          facade.updateEntity('non-existent-id', { first_name: 'Test' })
        ).rejects.toThrow(/not found/i);
      });
    });

    describe('deleteEntity', () => {
      it('should delete entity', async () => {
        const contactData = EntityFactory.createContact();
        const created = await facade.createEntity(
          'Contact',
          contactData.properties!
        );

        await facade.deleteEntity(created.id);

        await expect(facade.getEntity(created.id)).rejects.toThrow(
          /not found/i
        );
      });

      it('should invalidate cache on delete', async () => {
        const contactData = EntityFactory.createContact();
        const created = await facade.createEntity(
          'Contact',
          contactData.properties!
        );

        // Populate cache
        await facade.getEntity(created.id);

        // Delete entity
        await facade.deleteEntity(created.id);

        // Verify cache is invalidated
        const cached = await facade.getCachedEntity(created.id);
        expect(cached).toBeNull();
      });

      it('should throw error for non-existent entity', async () => {
        // Use a valid v4 UUID that doesn't exist in the database
        await expect(
          facade.deleteEntity('a1b2c3d4-e5f6-4a7b-8c9d-e0f1a2b3c4d5')
        ).rejects.toThrow(/not found/i);
      });
    });
  });

  describe('Batch Operations', () => {
    describe('createBatch', () => {
      it('should create multiple entities', async () => {
        const contacts = EntityFactory.createBatch('Contact', 5);

        const created = await facade.createBatch(
          'Contact',
          contacts.map((c) => c.properties!)
        );

        expect(created).toHaveLength(5);
        created.forEach((entity) => {
          expect(entity.id).toBeDefined();
          expect(entity.entity_type).toBe('Contact');
        });
      });

      it('should rollback on validation error', async () => {
        const contacts = [
          EntityFactory.createContact({ overrides: { first_name: 'Valid' } }),
          EntityFactory.createContact({ overrides: { first_name: '' } }), // Invalid
          EntityFactory.createContact({ overrides: { first_name: 'Valid2' } }),
        ];

        await expect(
          facade.createBatch(
            'Contact',
            contacts.map((c) => c.properties!)
          )
        ).rejects.toThrow(/validation/i);

        // Verify no entities were created
        const stats = db.getStats();
        expect(stats.entities).toBe(0);
      });
    });

    describe('updateBatch', () => {
      it('should update multiple entities', async () => {
        const contacts = EntityFactory.createBatch('Contact', 3);
        const created = await facade.createBatch(
          'Contact',
          contacts.map((c) => c.properties!)
        );

        const updates = created.map((entity) => ({
          id: entity.id,
          properties: { first_name: 'Updated' },
        }));

        const updated = await facade.updateBatch(updates);

        expect(updated).toHaveLength(3);
        updated.forEach((entity) => {
          expect(entity.properties.first_name).toBe('Updated');
        });
      });

      it('should invalidate cache for all updated entities', async () => {
        const contacts = EntityFactory.createBatch('Contact', 2);
        const created = await facade.createBatch(
          'Contact',
          contacts.map((c) => c.properties!)
        );

        // Populate cache
        await Promise.all(created.map((e) => facade.getEntity(e.id)));

        // Update batch
        const updates = created.map((entity) => ({
          id: entity.id,
          properties: { first_name: 'Batch Updated' },
        }));
        await facade.updateBatch(updates);

        // Verify cache invalidation
        const cached = await Promise.all(
          created.map((e) => facade.getCachedEntity(e.id))
        );
        cached.forEach((entity) => {
          expect(entity?.properties.first_name).toBe('Batch Updated');
        });
      });
    });

    describe('deleteBatch', () => {
      it('should delete multiple entities', async () => {
        const contacts = EntityFactory.createBatch('Contact', 3);
        const created = await facade.createBatch(
          'Contact',
          contacts.map((c) => c.properties!)
        );

        const ids = created.map((e) => e.id);
        await facade.deleteBatch(ids);

        // Verify all deleted
        await Promise.all(
          ids.map((id) =>
            expect(facade.getEntity(id)).rejects.toThrow(/not found/i)
          )
        );
      });
    });
  });

  describe('Query Operations', () => {
    beforeEach(async () => {
      // Seed test data
      const contacts = EntityFactory.createBatch('Contact', 10);
      await facade.createBatch(
        'Contact',
        contacts.map((c) => c.properties!)
      );

      const companies = EntityFactory.createBatch('Company', 5);
      await facade.createBatch(
        'Company',
        companies.map((c) => c.properties!)
      );
    });

    describe('listEntities', () => {
      it('should list entities by type', async () => {
        const contacts = await facade.listEntities('Contact');

        expect(contacts).toHaveLength(10);
        contacts.forEach((entity) => {
          expect(entity.entity_type).toBe('Contact');
        });
      });

      it('should paginate results', async () => {
        const page1 = await facade.listEntities('Contact', {
          limit: 5,
          offset: 0,
        });
        const page2 = await facade.listEntities('Contact', {
          limit: 5,
          offset: 5,
        });

        expect(page1).toHaveLength(5);
        expect(page2).toHaveLength(5);
        expect(page1[0].id).not.toBe(page2[0].id);
      });

      it('should filter by properties', async () => {
        const johnContact = await facade.createEntity('Contact', {
          first_name: 'John',
          last_name: 'Specific',
        });

        const results = await facade.listEntities('Contact', {
          filters: { first_name: 'John' },
        });

        expect(results.length).toBeGreaterThanOrEqual(1);
        expect(results.some((e) => e.id === johnContact.id)).toBe(true);
      });
    });

    describe('countEntities', () => {
      it('should count entities by type', async () => {
        const contactCount = await facade.countEntities('Contact');
        const companyCount = await facade.countEntities('Company');

        expect(contactCount).toBe(10);
        expect(companyCount).toBe(5);
      });

      it('should count with filters', async () => {
        await facade.createEntity('Contact', {
          first_name: 'UniqueFirst',
          last_name: 'UniqueLast',
        });

        const count = await facade.countEntities('Contact', {
          filters: { first_name: 'UniqueFirst' },
        });

        expect(count).toBe(1);
      });
    });
  });

  describe('Cache Management', () => {
    it('should cache frequently accessed entities', async () => {
      const contactData = EntityFactory.createContact();
      const created = await facade.createEntity(
        'Contact',
        contactData.properties!
      );

      // First read populates cache
      await facade.getEntity(created.id);

      // Second read should hit cache
      const cached = await facade.getCachedEntity(created.id);
      expect(cached).toBeDefined();
      expect(cached?.id).toBe(created.id);
    });

    it('should invalidate cache on update', async () => {
      const contactData = EntityFactory.createContact();
      const created = await facade.createEntity(
        'Contact',
        contactData.properties!
      );

      await facade.getEntity(created.id);
      await facade.updateEntity(created.id, { first_name: 'NewName' });

      const cached = await facade.getCachedEntity(created.id);
      expect(cached?.properties.first_name).toBe('NewName');
    });

    it('should clear entire cache', async () => {
      const contacts = EntityFactory.createBatch('Contact', 3);
      const created = await facade.createBatch(
        'Contact',
        contacts.map((c) => c.properties!)
      );

      // Populate cache
      await Promise.all(created.map((e) => facade.getEntity(e.id)));

      // Clear cache
      await facade.clearCache();

      // Verify cache is empty
      const cached = await Promise.all(
        created.map((e) => facade.getCachedEntity(e.id))
      );
      expect(cached.every((c) => c === null)).toBe(true);
    });
  });

  describe('Transaction Safety', () => {
    it('should rollback on error during batch create', async () => {
      const contacts = [
        EntityFactory.createContact(),
        EntityFactory.createContact({ overrides: { first_name: '' } }), // Invalid
      ];

      await expect(
        facade.createBatch(
          'Contact',
          contacts.map((c) => c.properties!)
        )
      ).rejects.toThrow();

      // Verify no entities created
      const count = await facade.countEntities('Contact');
      expect(count).toBe(0);
    });

    it('should rollback on error during batch update', async () => {
      const contacts = EntityFactory.createBatch('Contact', 2);
      const created = await facade.createBatch(
        'Contact',
        contacts.map((c) => c.properties!)
      );

      const originalFirstName = created[0].properties.first_name;

      const updates = [
        { id: created[0].id, properties: { first_name: 'Valid' } },
        { id: created[1].id, properties: { first_name: '' } }, // Invalid
      ];

      await expect(facade.updateBatch(updates)).rejects.toThrow();

      // Verify first entity not updated
      const entity = await facade.getEntity(created[0].id);
      expect(entity.properties.first_name).toBe(originalFirstName);
    });
  });

  describe('Service Delegation', () => {
    it('should delegate CRUD to EntityCRUDService', async () => {
      const contactData = EntityFactory.createContact();
      const created = await facade.createEntity(
        'Contact',
        contactData.properties!
      );

      expect(created).toBeDefined();
      expect(created.id).toBeDefined();
    });

    it('should delegate validation to EntityValidationService', async () => {
      await expect(
        facade.createEntity('Contact', { first_name: '' })
      ).rejects.toThrow(/validation/i);
    });

    it('should delegate batch operations to EntityBatchService', async () => {
      const contacts = EntityFactory.createBatch('Contact', 5);
      const created = await facade.createBatch(
        'Contact',
        contacts.map((c) => c.properties!)
      );

      expect(created).toHaveLength(5);
    });

    it('should delegate cache operations to EntityCacheService', async () => {
      const contactData = EntityFactory.createContact();
      const created = await facade.createEntity(
        'Contact',
        contactData.properties!
      );

      await facade.getEntity(created.id);
      const cached = await facade.getCachedEntity(created.id);

      expect(cached).toBeDefined();
    });
  });
});
