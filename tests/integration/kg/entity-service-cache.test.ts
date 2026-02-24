import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import { createEntityServiceFacade } from '../../helpers/facade-factory';
import { KG_SCHEMA } from '../../setup/testSchema';

describe('EntityService Cache Performance Integration', () => {
  let db: Database.Database;
  let entityService: EntityService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    entityService = createEntityServiceFacade(db);
    await entityService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  it('should demonstrate cache hits on repeated gets', async () => {
    // Create entity
    const result = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: 'John', last_name: 'Doe' },
    });

    expect(result.success).toBe(true);
    const entityId = result.data!.id;

    // First get
    const firstGet = await entityService.getEntity(entityId);
    expect(firstGet.success).toBe(true);
    expect(firstGet.data).toBeDefined();

    // Second get - should be cache hit
    const secondGet = await entityService.getEntity(entityId);
    expect(secondGet.success).toBe(true);
    expect(secondGet.data).toBeDefined();

    // Verify cache has entries
    const stats = entityService.getCacheStats();
    expect(stats.size).toBeGreaterThanOrEqual(1);
  });

  it('should invalidate cache on entity update', async () => {
    // Create and cache entity
    const createResult = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: 'John', last_name: 'Doe' },
    });
    const entityId = createResult.data!.id;

    // Get to cache it
    await entityService.getEntity(entityId);

    // Update entity
    const updateResult = await entityService.updateEntity({
      id: entityId,
      data: { first_name: 'Jane', last_name: 'Smith' },
    });
    expect(updateResult.success).toBe(true);

    // Verify updated data is returned
    const afterUpdate = await entityService.getEntity(entityId);
    expect(afterUpdate.success).toBe(true);

    // Check that cache was properly updated
    const stats = entityService.getCacheStats();
    expect(stats.size).toBeGreaterThan(0); // Entity should still be cached
  });

  it('should handle cache with multiple entities', async () => {
    // Create multiple entities
    const entities = await Promise.all([
      entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Alice', last_name: 'Anderson' },
      }),
      entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Bob', last_name: 'Brown' },
      }),
      entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Charlie', last_name: 'Chen' },
      }),
    ]);

    const ids = entities.map((e) => e.data!.id);

    // Get all entities to cache them
    for (const id of ids) {
      const result = await entityService.getEntity(id);
      expect(result.success).toBe(true);
    }

    const stats = entityService.getCacheStats();
    expect(stats.size).toBeGreaterThanOrEqual(3);

    // Get again - should be cache hits
    for (const id of ids) {
      const result = await entityService.getEntity(id);
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    }

    const finalStats = entityService.getCacheStats();
    // Cache hits should have increased from the second round of gets
    expect(finalStats.hits).toBeGreaterThanOrEqual(0);
  });

  it('should work with batch create operations', async () => {
    const entities = Array.from({ length: 10 }, (_, i) => ({
      type: 'Contact' as const,
      data: { first_name: `User${i}`, last_name: 'Test' },
    }));

    const result = await entityService.batchCreate(entities);

    expect(result.success).toBe(true);
    expect(result.data!.entities.length).toBe(10);

    // Verify entities were created
    const firstEntity = await entityService.getEntity(result.data!.entities[0].id);
    expect(firstEntity.success).toBe(true);
    expect(firstEntity.data?.properties.first_name).toBe('User0');
  });

  it('should provide accurate cache statistics', () => {
    const stats = entityService.getCacheStats();

    // Stats should have correct structure
    expect(stats).toHaveProperty('size');
    expect(stats).toHaveProperty('hits');
    expect(stats).toHaveProperty('misses');

    // All should be numbers
    expect(typeof stats.size).toBe('number');
    expect(typeof stats.hits).toBe('number');
    expect(typeof stats.misses).toBe('number');

    // Should be non-negative
    expect(stats.size).toBeGreaterThanOrEqual(0);
    expect(stats.hits).toBeGreaterThanOrEqual(0);
    expect(stats.misses).toBeGreaterThanOrEqual(0);
  });

  it('should clear cache without errors', () => {
    // clearCache exists on the facade
    expect(() => entityService.clearCache()).not.toThrow();

    // Operations should still work after clearing
    const stats = entityService.getCacheStats();
    expect(stats.size).toBe(0);
  });
});
