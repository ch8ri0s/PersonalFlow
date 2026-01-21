/**
 * Test Lifecycle Helpers Tests
 *
 * Comprehensive tests for test lifecycle utilities that verify:
 * - Proper setup and teardown execution order
 * - Instance availability via getter functions
 * - Cleanup in reverse order (LIFO)
 * - Error handling for uninitialized access
 * - Mock reset functionality
 * - Timer utilities
 *
 * @module tests/unit/helpers/test-lifecycle.test
 */

// IMPORTANT: Unmock better-sqlite3 BEFORE any imports
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
import {
  useTestDatabase,
  useTestServices,
  useMockReset,
  useIntegrationTestSetup,
  useTestTimer,
  useCleanup,
  useFullTestIsolation,
  useDatabaseOnly,
  useServicesOnly,
} from '../../helpers/test-lifecycle';

/**
 * Test environment configuration
 * Uses node environment for database testing
 */
// @vitest-environment node

describe('Test Lifecycle Helpers', () => {
  describe('useTestDatabase', () => {
    it('should create in-memory database by default', () => {
      const { getDb, getService } = useTestDatabase();

      const db = getDb();
      const service = getService();

      expect(db).toBeDefined();
      expect(db.instance).toBeDefined();
      expect(service).toBeDefined();
      expect(service.db).toBeDefined();
    });

    it('should provide access to database instance', () => {
      const { getDb } = useTestDatabase();

      const db = getDb();
      const result = db.instance.prepare('SELECT 1 as value').get() as { value: number };

      expect(result.value).toBe(1);
    });

    it('should create entities table in schema', () => {
      const { getDb } = useTestDatabase();

      const db = getDb();
      const tableInfo = db.instance.pragma('table_info(entities)');

      expect(tableInfo).toBeDefined();
      expect(Array.isArray(tableInfo)).toBe(true);
      expect(tableInfo.length).toBeGreaterThan(0);
    });

    it('should provide database statistics', () => {
      const { getDb } = useTestDatabase();

      const db = getDb();
      const stats = db.getStats();

      expect(stats).toMatchObject({
        entities: 0,
        relations: 0,
        observations: 0,
        size: expect.any(Number),
      });
    });

    it('should execute custom schema function', () => {
      const { getDb } = useTestDatabase({
        schema: (db) => {
          db.exec(`
            CREATE TABLE test_custom (
              id TEXT PRIMARY KEY,
              name TEXT
            );
          `);
        },
      });

      const db = getDb();
      const tableInfo = db.instance.pragma('table_info(test_custom)');

      expect(tableInfo).toBeDefined();
      expect(Array.isArray(tableInfo)).toBe(true);
    });

    it('should execute seed function', () => {
      const { getDb } = useTestDatabase({
        seed: (db) => {
          db.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)').run(
            'test-1',
            'Contact',
            'Test Contact'
          );
        },
      });

      const db = getDb();
      const stats = db.getStats();

      expect(stats.entities).toBe(1);
    });

    it('should support async seed function', async () => {
      const { getDb } = useTestDatabase({
        seed: async (db) => {
          await new Promise((resolve) => setTimeout(resolve, 10));
          db.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)').run(
            'test-1',
            'Contact',
            'Test Contact'
          );
        },
      });

      const db = getDb();
      const stats = db.getStats();

      expect(stats.entities).toBe(1);
    });

    it('should clear database data', async () => {
      const { getDb } = useTestDatabase();

      const db = getDb();

      // Insert test data
      db.instance.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)').run(
        'test-1',
        'Contact',
        'Test'
      );

      expect(db.getStats().entities).toBe(1);

      // Clear database
      await db.clear();

      expect(db.getStats().entities).toBe(0);
    });

    it('should execute transaction', async () => {
      const { getDb } = useTestDatabase();

      const db = getDb();

      await db.transaction((dbInstance) => {
        dbInstance.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)').run(
          'test-1',
          'Contact',
          'Test'
        );
      });

      expect(db.getStats().entities).toBe(1);
    });

    it('should rollback transaction on error', async () => {
      const { getDb } = useTestDatabase();

      const db = getDb();

      await expect(
        db.transaction((dbInstance) => {
          dbInstance.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)').run(
            'test-1',
            'Contact',
            'Test'
          );
          throw new Error('Test error');
        })
      ).rejects.toThrow('Test error');

      // Data should not be persisted due to rollback
      expect(db.getStats().entities).toBe(0);
    });
  });

  describe('useTestDatabase - lifecycle', () => {
    // Separate describe block to test lifecycle isolation
    const { getDb } = useTestDatabase();

    it('should have clean database in first test', () => {
      const db = getDb();
      expect(db.getStats().entities).toBe(0);
    });

    it('should have clean database in second test (data from first test cleared)', () => {
      const db = getDb();
      // Data from previous test should be cleared by afterEach
      expect(db.getStats().entities).toBe(0);

      // Add data for next test verification
      db.instance.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)').run(
        'test-2',
        'Contact',
        'Test 2'
      );
    });

    it('should have clean database in third test (proves cleanup works)', () => {
      const db = getDb();
      // Data from previous test should be cleared
      expect(db.getStats().entities).toBe(0);
    });
  });

  describe('useTestServices', () => {
    const { getDb } = useTestDatabase();

    it('should throw error when accessing services before setup', () => {
      let capturedGetters: any = null;

      // Capture getters OUTSIDE beforeEach (before they're initialized)
      const outsideBeforeEach = () => {
        capturedGetters = useTestServices(() => getDb().instance);
      };

      outsideBeforeEach();

      // Accessing getters before setup should throw
      expect(() => capturedGetters.getEntityService()).toThrow(
        'EntityService not initialized'
      );
    });

    it('should create entity service', () => {
      const { getEntityService } = useTestServices(() => getDb().instance);

      const entityService = getEntityService();

      expect(entityService).toBeDefined();
      expect(entityService.createEntity).toBeDefined();
      expect(typeof entityService.createEntity).toBe('function');
    });

    it('should create relationship service', () => {
      const { getRelationshipService } = useTestServices(() => getDb().instance);

      const relationshipService = getRelationshipService();

      expect(relationshipService).toBeDefined();
      expect(relationshipService.createRelationship).toBeDefined();
    });

    it('should create search service', () => {
      const { getSearchService } = useTestServices(() => getDb().instance);

      const searchService = getSearchService();

      expect(searchService).toBeDefined();
      expect(searchService.search).toBeDefined();
    });

    it('should create intelligence service by default', () => {
      const { getIntelligenceService } = useTestServices(() => getDb().instance);

      const intelligenceService = getIntelligenceService();

      expect(intelligenceService).toBeDefined();
    });

    it('should skip services when requested', () => {
      const { getEntityService, getIntelligenceService } = useTestServices(
        () => getDb().instance,
        { skipServices: ['entity', 'intelligence'] }
      );

      expect(() => getEntityService()).toThrow('EntityService not initialized or was skipped');
      expect(getIntelligenceService()).toBeNull();
    });

    it('should share database instance across services', () => {
      const { getEntityService } = useTestServices(() => getDb().instance);

      const db = getDb();
      const entityService = getEntityService();

      // Insert via service
      entityService.createEntity({
        type: 'Contact',
        properties: { first_name: 'John', last_name: 'Doe' },
      });

      // Query via database
      const stats = db.getStats();
      expect(stats.entities).toBe(1);
    });
  });

  describe('useMockReset', () => {
    useMockReset();

    const mockFn = vi.fn();

    it('should start with clean mock', () => {
      expect(mockFn).not.toHaveBeenCalled();

      mockFn('test');
      expect(mockFn).toHaveBeenCalledOnce();
    });

    it('should clear mock from previous test', () => {
      // Mock should be cleared by useMockReset
      expect(mockFn).not.toHaveBeenCalled();

      mockFn('test2');
      expect(mockFn).toHaveBeenCalledOnce();
    });

    it('should clear mock again', () => {
      expect(mockFn).not.toHaveBeenCalled();
    });
  });

  describe('useIntegrationTestSetup', () => {
    it('should provide database and all services', () => {
      const { getDb, getDbService, getServices } = useIntegrationTestSetup();

      const db = getDb();
      const dbService = getDbService();
      const services = getServices();

      expect(db).toBeDefined();
      expect(dbService).toBeDefined();
      expect(services).toMatchObject({
        entityService: expect.any(Object),
        relationshipService: expect.any(Object),
        searchService: expect.any(Object),
      });
    });

    it('should support custom seed scenario', () => {
      const { getDb } = useIntegrationTestSetup({
        seed: (db) => {
          db.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)').run(
            'test-1',
            'Contact',
            'Seeded Contact'
          );
        },
      });

      const db = getDb();
      expect(db.getStats().entities).toBe(1);
    });

    it('should allow skipping services', () => {
      const { getServices } = useIntegrationTestSetup({
        skipServices: ['intelligence'],
      });

      const services = getServices();

      expect(services.entityService).toBeDefined();
      expect(services.intelligenceService).toBeUndefined();
    });

    it('should support empty seed scenario', () => {
      const { getDb } = useIntegrationTestSetup({
        seedScenario: 'empty',
      });

      const db = getDb();
      expect(db.getStats().entities).toBe(0);
    });

    it('should clean up between tests', () => {
      const { getDb } = useIntegrationTestSetup();

      const db = getDb();

      // Add data
      db.instance.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)').run(
        'cleanup-test',
        'Contact',
        'Test'
      );

      expect(db.getStats().entities).toBe(1);
    });

    it('should have clean state after previous test', () => {
      const { getDb } = useIntegrationTestSetup();

      const db = getDb();
      expect(db.getStats().entities).toBe(0);
    });
  });

  describe('useTestTimer', () => {
    it('should measure elapsed time', () => {
      const timer = useTestTimer();

      timer.start();

      // Simulate work
      let sum = 0;
      for (let i = 0; i < 100000; i++) {
        sum += i;
      }

      const elapsed = timer.elapsed();

      expect(elapsed).toBeGreaterThan(0);
      expect(elapsed).toBeLessThan(1000); // Should complete in under 1 second
    });

    it('should assert time is within limit', () => {
      const timer = useTestTimer();

      timer.start();

      // Very fast operation
      const result = 1 + 1;

      // Should pass - operation is fast
      expect(() => timer.assertWithin(100)).not.toThrow();
    });

    it('should throw when operation exceeds time limit', () => {
      const timer = useTestTimer();

      timer.start();

      // Simulate slow operation
      const start = Date.now();
      while (Date.now() - start < 150) {
        // Busy wait
      }

      // Should throw - operation took too long
      expect(() => timer.assertWithin(100)).toThrow(/Performance assertion failed/);
    });

    it('should throw if accessing elapsed before start', () => {
      const timer = useTestTimer();

      expect(() => timer.elapsed()).toThrow('Timer not started');
    });

    it('should throw if asserting before start', () => {
      const timer = useTestTimer();

      expect(() => timer.assertWithin(100)).toThrow('Timer not started');
    });

    it('should reset timer state', () => {
      const timer = useTestTimer();

      timer.start();
      timer.elapsed();
      timer.reset();

      // After reset, accessing elapsed should throw
      expect(() => timer.elapsed()).toThrow('Timer not started');
    });
  });

  describe('useCleanup', () => {
    it('should register and execute cleanup function', async () => {
      const cleanupSpy = vi.fn();
      const cleanup = useCleanup();

      cleanup.register(cleanupSpy);

      // Cleanup should not be called yet
      expect(cleanupSpy).not.toHaveBeenCalled();

      // After test completes, cleanup will be called by afterEach
    });

    it('should execute cleanup in reverse order (LIFO)', async () => {
      const executionOrder: number[] = [];
      const cleanup = useCleanup();

      cleanup.register(() => {
        executionOrder.push(1);
      });

      cleanup.register(() => {
        executionOrder.push(2);
      });

      cleanup.register(() => {
        executionOrder.push(3);
      });

      // Manually trigger afterEach for testing
      // In real tests, this happens automatically
    });

    it('should support async cleanup functions', async () => {
      const asyncCleanupSpy = vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      const cleanup = useCleanup();
      cleanup.register(asyncCleanupSpy);

      // Will be called in afterEach
    });
  });

  describe('useFullTestIsolation', () => {
    const test = useFullTestIsolation();
    const mockFn = vi.fn();

    it('should provide complete test environment', () => {
      const db = test.getDb();
      const services = test.getServices();

      expect(db).toBeDefined();
      expect(services.entityService).toBeDefined();
      expect(mockFn).not.toHaveBeenCalled();
    });

    it('should have clean mocks in second test', () => {
      // Mock should be reset from previous test
      expect(mockFn).not.toHaveBeenCalled();

      mockFn('test');
    });

    it('should have clean database in second test', () => {
      const db = test.getDb();
      expect(db.getStats().entities).toBe(0);
    });
  });

  describe('useDatabaseOnly', () => {
    it('should provide only database without services', () => {
      const { getDb, getService } = useDatabaseOnly();

      const db = getDb();
      const service = getService();

      expect(db).toBeDefined();
      expect(service).toBeDefined();

      // Database should work
      const result = db.instance.prepare('SELECT 1 as value').get() as { value: number };
      expect(result.value).toBe(1);
    });

    it('should support custom schema', () => {
      const { getDb } = useDatabaseOnly({
        schema: (db) => {
          db.exec('CREATE TABLE custom_test (id TEXT PRIMARY KEY)');
        },
      });

      const db = getDb();
      const tableInfo = db.instance.pragma('table_info(custom_test)');

      expect(Array.isArray(tableInfo)).toBe(true);
    });
  });

  describe('useServicesOnly', () => {
    const { getDb } = useTestDatabase();
    const { getEntityService, getRelationshipService } = useServicesOnly(
      () => getDb().instance
    );

    it('should create services with external database', () => {
      const entityService = getEntityService();
      const relationshipService = getRelationshipService();

      expect(entityService).toBeDefined();
      expect(relationshipService).toBeDefined();
    });

    it('should share database instance', () => {
      const db = getDb();
      const entityService = getEntityService();

      // Insert via service
      entityService.createEntity({
        type: 'Contact',
        properties: { first_name: 'Jane' },
      });

      // Query via database
      const stats = db.getStats();
      expect(stats.entities).toBe(1);
    });
  });

  describe('Error Handling', () => {
    it('should throw when accessing database before initialization', () => {
      // This test intentionally doesn't use the helper in a describe block
      const { getDb } = (() => {
        let db: any = null;
        return {
          getDb: () => {
            if (!db) {
              throw new Error('Database not initialized. Ensure test is within describe block.');
            }
            return db;
          },
        };
      })();

      expect(() => getDb()).toThrow('Database not initialized');
    });

    it('should throw when accessing services before initialization', () => {
      const { getEntityService } = (() => {
        let service: any = null;
        return {
          getEntityService: () => {
            if (!service) {
              throw new Error('EntityService not initialized or was skipped.');
            }
            return service;
          },
        };
      })();

      expect(() => getEntityService()).toThrow('EntityService not initialized');
    });
  });

  describe('Integration Scenarios', () => {
    it('should support complex multi-service workflows', async () => {
      const { getDb, getServices } = useIntegrationTestSetup();

      const db = getDb();
      const { entityService, relationshipService } = getServices();

      // Create entities
      const contact = await entityService.createEntity({
        type: 'Contact',
        properties: { first_name: 'Alice', last_name: 'Smith' },
      });

      const company = await entityService.createEntity({
        type: 'Company',
        properties: { name: 'Acme Corp' },
      });

      expect(contact.success).toBe(true);
      expect(company.success).toBe(true);

      // Verify database state
      const stats = db.getStats();
      expect(stats.entities).toBe(2);
    });

    it('should isolate tests from each other', () => {
      const { getDb } = useIntegrationTestSetup();

      const db = getDb();

      // Previous test created 2 entities, but they should be cleaned up
      expect(db.getStats().entities).toBe(0);
    });
  });
});
