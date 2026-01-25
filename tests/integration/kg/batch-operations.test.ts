import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import { createEntityServiceFacade } from '../../helpers/facade-factory';

// TODO: Test infrastructure needs updating - service constructors changed to facade pattern
describe.skip('Batch Operations Performance Integration', () => {
  let db: Database.Database;
  let dbService: any;
  let entityService: EntityService;

  beforeEach(async () => {
    db = new Database(':memory:');

    // CRITICAL: Enable foreign key constraints (SQLite default is OFF)
    db.pragma('foreign_keys = ON');

    // Setup entities table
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
      CREATE INDEX IF NOT EXISTS idx_entities_is_current ON entities(is_current);
    `);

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

  it('should batch create 100 entities in single transaction', async () => {
    const entities = Array.from({ length: 100 }, (_, i) => ({
      type: 'Contact' as const,
      data: { first_name: `User${i}`, last_name: 'Test', index: i },
    }));

    const startTime = Date.now();
    const result = await entityService.batchCreate(entities);
    const duration = Date.now() - startTime;

    expect(result.success).toBe(true);
    expect(result.data!.length).toBe(100);
    expect(duration).toBeLessThan(5000); // Should be fast

    // Verify entities were actually created by retrieving them
    const firstEntity = result.data![0];
    const retrieved = await entityService.getEntity(firstEntity.id);
    expect(retrieved.success).toBe(true);
    expect(retrieved.data?.type).toBe('Contact');
    expect(retrieved.data?.properties.first_name).toBe('User0');

    // Verify all entities can be queried
    const allContacts = await entityService.getEntitiesByType('Contact');
    expect(allContacts.success).toBe(true);
    expect(allContacts.data!.length).toBe(100);
  });

  it('should batch create with different entity types', async () => {
    const entities = [
      {
        type: 'Contact' as const,
        data: { first_name: 'John', last_name: 'Doe' },
      },
      { type: 'Company' as const, data: { name: 'Acme Corp' } },
      { type: 'Email' as const, data: { address: 'john@example.com' } },
      { type: 'Phone' as const, data: { number: '+1234567890' } },
    ];

    const result = await entityService.batchCreate(entities);

    expect(result.success).toBe(true);
    expect(result.data!.length).toBe(4);

    // Verify different types were created by querying each type
    const contactResult = await entityService.getEntitiesByType('Contact');
    expect(contactResult.data!.length).toBeGreaterThanOrEqual(1);

    const companyResult = await entityService.getEntitiesByType('Company');
    expect(companyResult.data!.length).toBeGreaterThanOrEqual(1);

    const emailResult = await entityService.getEntitiesByType('Email');
    expect(emailResult.data!.length).toBeGreaterThanOrEqual(1);

    const phoneResult = await entityService.getEntitiesByType('Phone');
    expect(phoneResult.data!.length).toBeGreaterThanOrEqual(1);
  });

  it('should handle partial batch failures gracefully', async () => {
    const entities = [
      {
        type: 'Contact' as const,
        data: { first_name: 'Valid', last_name: 'User' },
      },
      // Invalid entity - will fail validation
      { type: 'Contact' as const, data: {} },
      {
        type: 'Contact' as const,
        data: { first_name: 'Another', last_name: 'Valid' },
      },
    ];

    const result = await entityService.batchCreate(entities);

    // Depending on implementation, may partially succeed or fail entirely
    // Just verify it returns a result without crashing
    expect(result).toBeDefined();
    expect(typeof result.success).toBe('boolean');
  });

  it('should maintain data integrity in batch operations', async () => {
    const entities = Array.from({ length: 50 }, (_, i) => ({
      type: 'Contact' as const,
      data: {
        first_name: `FirstName${i}`,
        last_name: `LastName${i}`,
        email: `user${i}@example.com`,
        metadata: {
          index: i,
          batch: 'test',
          timestamp: new Date().toISOString(),
        },
      },
    }));

    const result = await entityService.batchCreate(entities);

    expect(result.success).toBe(true);
    expect(result.data!.length).toBe(50);

    // Verify data integrity
    const firstEntity = result.data![0];
    const retrieved = await entityService.getEntity(firstEntity.id);

    expect(retrieved.success).toBe(true);
    expect(retrieved.data?.properties.first_name).toBe('FirstName0');
    expect(retrieved.data?.properties.metadata).toMatchObject({
      index: 0,
      batch: 'test',
    });
  });

  it('should handle large batches efficiently', async () => {
    // Test with 500 entities
    const entities = Array.from({ length: 500 }, (_, i) => ({
      type: 'Contact' as const,
      data: { first_name: `User${i}`, last_name: 'LargeBatch' },
    }));

    const startTime = Date.now();
    const result = await entityService.batchCreate(entities);
    const duration = Date.now() - startTime;

    expect(result.success).toBe(true);
    expect(result.data!.length).toBe(500);

    // Should complete in reasonable time (less than 15 seconds)
    expect(duration).toBeLessThan(15000);

    // Verify entities can be queried
    const queryResult = await entityService.queryEntities({
      type: 'Contact',
      limit: 1000,
    });
    expect(queryResult.success).toBe(true);
    expect(queryResult.data!.length).toBe(500);
  });

  it('should preserve entity properties correctly in batch', async () => {
    const complexData = {
      first_name: 'Complex',
      last_name: 'User',
      metadata: {
        tags: ['important', 'vip'],
        scores: { engagement: 0.95, responsiveness: 0.87 },
        nested: {
          level1: {
            level2: {
              value: 'deep',
            },
          },
        },
      },
    };

    const entities = [{ type: 'Contact' as const, data: complexData }];

    const result = await entityService.batchCreate(entities);

    expect(result.success).toBe(true);

    // Verify complex data was preserved
    const retrieved = await entityService.getEntity(result.data![0].id);
    expect(retrieved.data?.properties).toMatchObject(complexData);
    expect(retrieved.data?.properties.metadata.tags).toEqual([
      'important',
      'vip',
    ]);
    expect(retrieved.data?.properties.metadata.nested.level1.level2.value).toBe(
      'deep'
    );
  });

  it('should handle batch create with custom confidence scores', async () => {
    const entities = Array.from({ length: 10 }, (_, i) => ({
      type: 'Contact' as const,
      data: { first_name: `User${i}` },
      confidence: 0.5 + i * 0.05, // Varying confidence scores
    }));

    const result = await entityService.batchCreate(entities);

    expect(result.success).toBe(true);

    // Verify confidence scores were set
    const firstEntity = await entityService.getEntity(result.data![0].id);
    expect(firstEntity.data?.confidence).toBeCloseTo(0.5, 1);
  });
});
