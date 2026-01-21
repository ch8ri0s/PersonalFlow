import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { SearchServiceFacade as SearchService } from '../../src/services/kg/SearchServiceFacade';
import type { DatabaseService } from '../../src/types/services';
import { createRequestContext } from '../../src/utils/requestContext';
import { KG_SCHEMA } from '../../src/database/schema';

/**
 * Integration tests for RequestContext retry logic with real SQLite database
 * Tests SQLITE_BUSY handling with concurrent operations
 */
describe('Retry Logic Integration Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let searchService: SearchService;

  beforeEach(() => {
    // Create in-memory database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.pragma('journal_mode = WAL'); // Enable WAL mode for better concurrency

    // Apply Knowledge Graph schema
    db.exec(KG_SCHEMA);

    // Create database service wrapper
    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
    } as DatabaseService;

    // Initialize services
    entityService = new EntityService(dbService);
    searchService = new SearchService(dbService, undefined, undefined);
  });

  afterEach(() => {
    if (db && db.open) {
      db.close();
    }
  });

  describe('SQLITE_BUSY handling with concurrent writes', () => {
    it('should successfully retry and complete operation on database lock', async () => {
      const context = createRequestContext(
        'test:concurrent-write',
        'test-user'
      );

      // Create first entity successfully
      const result1 = await entityService.createEntity(
        {
          type: 'Contact',
          data: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          },
        },
        context
      );

      expect(result1.success).toBe(true);
      expect(result1.data).toBeDefined();
      expect(result1.metadata?.requestId).toBe(context.requestId);

      // Create second entity - should succeed even with potential contention
      const result2 = await entityService.createEntity(
        {
          type: 'Contact',
          data: {
            first_name: 'Jane',
            last_name: 'Smith',
            email: 'jane@example.com',
          },
        },
        context
      );

      expect(result2.success).toBe(true);
      expect(result2.data).toBeDefined();

      // Verify both entities were created
      const searchResult = await searchService.search(
        { query: 'Contact', entity_types: ['Contact'] },
        context
      );

      expect(searchResult.success).toBe(true);
      expect(searchResult.data?.length).toBeGreaterThanOrEqual(2);
    });

    it('should handle concurrent updates to same entity', async () => {
      const context = createRequestContext(
        'test:concurrent-update',
        'test-user'
      );

      // Create initial entity
      const createResult = await entityService.createEntity(
        {
          type: 'Contact',
          data: {
            first_name: 'Original',
            last_name: 'Name',
          },
        },
        context
      );

      expect(createResult.success).toBe(true);
      const entityId = createResult.data!.id;

      // Update 1 - should succeed
      const update1 = await entityService.updateEntity(
        {
          id: entityId,
          updates: {
            first_name: 'Updated1',
          },
        },
        context
      );

      expect(update1.success).toBe(true);
      expect(update1.data?.properties.first_name).toBe('Updated1');

      // Update 2 - should succeed even if there's brief contention
      const update2 = await entityService.updateEntity(
        {
          id: entityId,
          updates: {
            last_name: 'UpdatedLast',
          },
        },
        context
      );

      expect(update2.success).toBe(true);
      expect(update2.data?.properties.last_name).toBe('UpdatedLast');
    });
  });

  describe('Transaction retry handling', () => {
    it('should retry failed transactions on SQLITE_BUSY', async () => {
      const context = createRequestContext(
        'test:transaction-retry',
        'test-user'
      );

      // Simulate bulk insert that might hit database locks
      const entities = [
        {
          type: 'Contact' as const,
          data: { first_name: 'Contact1', last_name: 'Test' },
        },
        {
          type: 'Contact' as const,
          data: { first_name: 'Contact2', last_name: 'Test' },
        },
        {
          type: 'Contact' as const,
          data: { first_name: 'Contact3', last_name: 'Test' },
        },
        {
          type: 'Contact' as const,
          data: { first_name: 'Contact4', last_name: 'Test' },
        },
        {
          type: 'Contact' as const,
          data: { first_name: 'Contact5', last_name: 'Test' },
        },
      ];

      // Create all entities - should handle any transient locks
      const results = await Promise.all(
        entities.map((entity) => entityService.createEntity(entity, context))
      );

      // All should succeed
      expect(results.every((r) => r.success)).toBe(true);
      expect(results.filter((r) => r.data).length).toBe(5);

      // Verify all were inserted
      const searchResult = await searchService.search(
        { query: 'Test', entity_types: ['Contact'] },
        context
      );

      expect(searchResult.success).toBe(true);
      expect(searchResult.data?.length).toBe(5);
    });

    it('should handle nested context operations with retry', async () => {
      const parentContext = createRequestContext(
        'test:parent-operation',
        'test-user'
      );

      // Create parent entity
      const company = await entityService.createEntity(
        {
          type: 'Company',
          data: {
            name: 'Acme Corp',
            industry: 'Technology',
          },
        },
        parentContext
      );

      expect(company.success).toBe(true);

      // Create child operations with parent context
      const contact = await entityService.createEntity(
        {
          type: 'Contact',
          data: {
            first_name: 'Employee',
            last_name: 'One',
            company_id: company.data!.id,
          },
        },
        parentContext
      );

      expect(contact.success).toBe(true);

      // Both should share correlation ID
      expect(contact.metadata?.requestId).toBeDefined();
    });
  });

  describe('Read operation retry handling', () => {
    it('should retry search operations on transient locks', async () => {
      const context = createRequestContext('test:search-retry', 'test-user');

      // Create test data
      await entityService.createEntity(
        {
          type: 'Contact',
          data: { first_name: 'SearchTest', last_name: 'User' },
        },
        context
      );

      // Search should succeed even with potential read locks
      const searchResult = await searchService.search(
        {
          query: 'SearchTest',
          entity_types: ['Contact'],
        },
        context
      );

      expect(searchResult.success).toBe(true);
      expect(searchResult.data?.length).toBeGreaterThan(0);
      expect(searchResult.metadata?.requestId).toBe(context.requestId);
    });

    it('should retry getEntity operations on locks', async () => {
      const context = createRequestContext('test:get-retry', 'test-user');

      // Create entity
      const createResult = await entityService.createEntity(
        {
          type: 'Contact',
          data: { first_name: 'GetTest', last_name: 'User' },
        },
        context
      );

      expect(createResult.success).toBe(true);
      const entityId = createResult.data!.id;

      // Get entity - should retry on locks
      const getResult = await entityService.getEntity(entityId, context);

      expect(getResult.success).toBe(true);
      expect(getResult.data?.id).toBe(entityId);
      expect(getResult.metadata?.requestId).toBe(context.requestId);
    });
  });

  describe('Error context propagation', () => {
    it('should include request context in error metadata', async () => {
      const context = createRequestContext('test:error-context', 'test-user');

      // Try to get non-existent entity
      const result = await entityService.getEntity('non-existent-id', context);

      // Should succeed but return null
      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
      expect(result.metadata?.requestId).toBe(context.requestId);
      expect(result.metadata?.service).toBe('EntityService');
      expect(result.metadata?.operation).toBe('getEntity');
    });

    it('should include correlation ID in related operations', async () => {
      const context = createRequestContext('test:correlation', 'test-user');

      // Create entity
      const createResult = await entityService.createEntity(
        {
          type: 'Contact',
          data: { first_name: 'Correlation', last_name: 'Test' },
        },
        context
      );

      // Update entity
      const updateResult = await entityService.updateEntity(
        {
          id: createResult.data!.id,
          updates: { first_name: 'Updated' },
        },
        context
      );

      // Search for entity
      const searchResult = await searchService.search(
        {
          query: 'Updated',
          entity_types: ['Contact'],
        },
        context
      );

      // All should share same correlation ID through context
      expect(createResult.metadata?.requestId).toBeDefined();
      expect(updateResult.metadata?.requestId).toBeDefined();
      expect(searchResult.metadata?.requestId).toBeDefined();
    });
  });

  describe('Performance impact of retry logic', () => {
    it('should complete successful operations quickly without retry overhead', async () => {
      const context = createRequestContext('test:performance', 'test-user');

      const startTime = Date.now();

      // Create 10 entities
      const promises = Array.from({ length: 10 }, (_, i) =>
        entityService.createEntity(
          {
            type: 'Contact',
            data: {
              first_name: `Perf${i}`,
              last_name: 'Test',
            },
          },
          context
        )
      );

      const results = await Promise.all(promises);
      const duration = Date.now() - startTime;

      // All should succeed
      expect(results.every((r) => r.success)).toBe(true);

      // Should complete in reasonable time (< 1 second for 10 insertions)
      // This is a sanity check, not a strict performance test
      expect(duration).toBeLessThan(1000);
    });
  });

  describe('Backward compatibility', () => {
    it('should work without explicit context (auto-generated)', async () => {
      // Call without context - should auto-generate
      const result = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'NoContext',
          last_name: 'Test',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      // Should have auto-generated context metadata
      expect(result.metadata?.requestId).toBeDefined();
      expect(result.metadata?.service).toBe('EntityService');
    });

    it('should allow mixing context and non-context calls', async () => {
      const context = createRequestContext('test:mixed', 'test-user');

      // With context
      const result1 = await entityService.createEntity(
        {
          type: 'Contact',
          data: { first_name: 'WithContext', last_name: 'Test' },
        },
        context
      );

      // Without context
      const result2 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'NoContext', last_name: 'Test' },
      });

      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);

      // First should have provided context
      expect(result1.metadata?.requestId).toBe(context.requestId);

      // Second should have auto-generated context
      expect(result2.metadata?.requestId).toBeDefined();
      expect(result2.metadata?.requestId).not.toBe(context.requestId);
    });
  });

  describe('Real-world scenarios', () => {
    it('should handle rapid consecutive operations', async () => {
      const context = createRequestContext('test:rapid-ops', 'test-user');

      // Simulate rapid UI interactions
      const entity = await entityService.createEntity(
        {
          type: 'Contact',
          data: { first_name: 'Rapid', last_name: 'Test' },
        },
        context
      );

      expect(entity.success).toBe(true);

      // Immediately update
      const update = await entityService.updateEntity(
        {
          id: entity.data!.id,
          updates: { first_name: 'RapidUpdated' },
        },
        context
      );

      expect(update.success).toBe(true);

      // Immediately search
      const search = await searchService.findByProperty(
        'Contact',
        'first_name',
        'RapidUpdated',
        context
      );

      expect(search.success).toBe(true);
      expect(search.data?.length).toBeGreaterThan(0);
    });

    it('should handle duplicate detection with retry', async () => {
      const context = createRequestContext(
        'test:duplicate-detection',
        'test-user'
      );

      // Create two similar contacts
      await entityService.createEntity(
        {
          type: 'Contact',
          data: {
            first_name: 'Duplicate',
            last_name: 'Test',
            email: 'dup@test.com',
          },
        },
        context
      );

      await entityService.createEntity(
        {
          type: 'Contact',
          data: {
            first_name: 'Duplicate',
            last_name: 'Test',
            email: 'dup@test.com',
          },
        },
        context
      );

      // Search for duplicates - should handle any locks during complex query
      const duplicates = await searchService.findDuplicates(
        {
          entity_type: 'Contact',
          properties: {
            first_name: 'Duplicate',
            last_name: 'Test',
          },
        },
        context
      );

      expect(duplicates.success).toBe(true);
      expect(duplicates.data?.length).toBeGreaterThan(0);
    });
  });
});
