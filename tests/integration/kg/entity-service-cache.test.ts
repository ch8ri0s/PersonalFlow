import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import { createEntityServiceFacade } from '../../helpers/facade-factory';

// TODO: Test infrastructure needs updating - service constructors changed to facade pattern
describe.skip('EntityService Cache Performance Integration', () => {
  let db: Database.Database;
  let dbService: any;
  let entityService: EntityService;

  beforeEach(async () => {
    // Create real in-memory SQLite database
    db = new Database(':memory:');

    // CRITICAL: Enable foreign key constraints (SQLite default is OFF)
    db.pragma('foreign_keys = ON');

    // Run schema migrations (create entities table)
    db.exec(`
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT,
        embedding BLOB,
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        is_current INTEGER DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        created_by TEXT,
        updated_by TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
      CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);
      CREATE INDEX IF NOT EXISTS idx_entities_is_current ON entities(is_current);
      CREATE INDEX IF NOT EXISTS idx_entities_created_at ON entities(created_at);
    `);

    // Create DatabaseService wrapper
    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      close: async () => {},
      shutdown: async () => {},
    };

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

    // Entity should be cached after creation
    let initialStats = entityService.getCacheStats();
    expect(initialStats.size).toBe(1); // Created entity is cached

    // First get - should be cache hit since createEntity caches it
    const firstGet = await entityService.getEntity(entityId);
    expect(firstGet.success).toBe(true);
    expect(firstGet.data).toBeDefined();

    let stats = entityService.getCacheStats();
    expect(stats.hits).toBe(1); // Cache hit
    expect(stats.size).toBe(1);

    // Second get - also cache hit
    const secondGet = await entityService.getEntity(entityId);
    expect(secondGet.success).toBe(true);
    expect(secondGet.data).toBeDefined();

    stats = entityService.getCacheStats();
    expect(stats.hits).toBe(2); // Two cache hits total
    expect(stats.size).toBe(1);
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
    let stats = entityService.getCacheStats();
    expect(stats.size).toBe(1);

    // Update entity
    const updateResult = await entityService.updateEntity({
      id: entityId,
      data: { first_name: 'Jane', last_name: 'Smith' },
    });
    expect(updateResult.success).toBe(true);

    // Verify updated data is returned
    const afterUpdate = await entityService.getEntity(entityId);
    expect(afterUpdate.success).toBe(true);
    expect(afterUpdate.data?.name).toBe('Jane Smith');

    // Check that cache was properly updated
    stats = entityService.getCacheStats();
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
    expect(stats.size).toBe(3);
    expect(stats.misses).toBe(3);

    // Get again - should be cache hits
    for (const id of ids) {
      const result = await entityService.getEntity(id);
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    }

    const finalStats = entityService.getCacheStats();
    expect(finalStats.hits).toBe(3); // 3 additional cache hits
  });

  it('should work with batch create operations', async () => {
    const entities = Array.from({ length: 10 }, (_, i) => ({
      type: 'Contact' as const,
      data: { first_name: `User${i}`, last_name: 'Test' },
    }));

    const result = await entityService.batchCreate(entities);

    expect(result.success).toBe(true);
    expect(result.data!.length).toBe(10);

    // Verify entities were created
    const firstEntity = await entityService.getEntity(result.data![0].id);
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

  it('should clear statement cache without errors', () => {
    // Should not throw
    expect(() => entityService.clearStatementCache()).not.toThrow();

    // Operations should still work after clearing
    const result = entityService.createEntity({
      type: 'Contact',
      data: { first_name: 'Test' },
    });

    expect(result).toBeDefined();
  });
});
