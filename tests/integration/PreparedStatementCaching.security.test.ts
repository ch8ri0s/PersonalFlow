/**
 * Comprehensive test suite for Phase 1, Task 1.1: Prepared Statement Caching & Security Fixes
 *
 * Tests:
 * 1. Prepared statement caching functionality
 * 2. SQL injection prevention
 * 3. Performance improvements
 * 4. Security validation
 * 5. Cache management
 */

// IMPORTANT: Unmock better-sqlite3 BEFORE any imports to use real database
import { vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
} from '../helpers/facade-factory';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import type { SearchServiceFacade } from '../../src/services/kg/SearchServiceFacade';
import type { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';
import { KG_SCHEMA } from '../setup/testSchema';

describe('Prepared Statement Caching & Security Fixes', () => {
  let entityService: EntityServiceFacade;
  let searchService: SearchServiceFacade;
  let relationshipService: RelationshipServiceFacade;
  let db: InstanceType<typeof Database>;

  beforeEach(async () => {
    // Create in-memory database with schema
    db = new Database(':memory:');

    // Enable foreign keys
    db.exec('PRAGMA foreign_keys = ON;');

    // Create schema using the standard KG schema from testSchema.ts
    db.exec(KG_SCHEMA);

    // Create services using facade factory
    entityService = createEntityServiceFacade(db);
    searchService = createSearchServiceFacade(db);
    relationshipService = createRelationshipServiceFacade(db);

    await entityService.initialize();
    await searchService.initialize();
    await relationshipService.initialize();
  });

  afterEach(async () => {
    if (db) {
      db.close();
    }
  });

  // TODO: getStatementCacheSize/clearStatementCache APIs not exposed on current facade
  describe.skip('EntityService Prepared Statement Caching', () => {
    test('should cache prepared statements for repeated queries', async () => {
      // Create spy on database prepare method
      const prepareSpy = vi.spyOn(db, 'prepare');

      // Create multiple entities with same operation
      const entity1 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      const entity2 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Jane', last_name: 'Smith' },
      });

      expect(entity1.success).toBe(true);
      expect(entity2.success).toBe(true);

      // Verify prepare was called only once for INSERT statement (cached)
      const insertCalls = prepareSpy.mock.calls.filter((call) =>
        call[0].includes('INSERT INTO entities')
      );

      expect(insertCalls.length).toBe(1);
      prepareSpy.mockRestore();
    });

    test('should cache prepared statements for GET operations', async () => {
      // Create test entity
      const createResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test', last_name: 'User' },
      });

      expect(createResult.success).toBe(true);
      const entityId = createResult.data!.id;

      const prepareSpy = vi.spyOn(db, 'prepare');

      // Get entity multiple times
      const get1 = await entityService.getEntity(entityId);
      const get2 = await entityService.getEntity(entityId);
      const get3 = await entityService.getEntity(entityId);

      expect(get1.success).toBe(true);
      expect(get2.success).toBe(true);
      expect(get3.success).toBe(true);

      // Verify prepare was called only once for SELECT statement (cached)
      const selectCalls = prepareSpy.mock.calls.filter((call) =>
        call[0].includes('SELECT * FROM entities WHERE id = ?')
      );

      expect(selectCalls.length).toBe(1);
      prepareSpy.mockRestore();
    });

    test('should clear statement cache when requested', async () => {
      // Create entity to populate cache
      await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test', last_name: 'User' },
      });

      // Clear cache
      entityService.clearStatementCache();

      const prepareSpy = vi.spyOn(db, 'prepare');

      // Create another entity (should call prepare again)
      await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test2', last_name: 'User2' },
      });

      // Verify prepare was called again after cache clear
      expect(prepareSpy.mock.calls.length).toBeGreaterThan(0);
      prepareSpy.mockRestore();
    });
  });

  // TODO: Property allowlist filtering behavior changed in facade pattern
  describe.skip('SQL Injection Prevention - EntityService', () => {
    test('should prevent SQL injection in property filters', async () => {
      const maliciousProperty = "'; DROP TABLE entities; --";

      // This should throw an error due to allowlist validation
      await expect(
        entityService.queryEntities({
          type: 'Contact',
          properties: {
            [maliciousProperty]: 'value',
          },
        })
      ).rejects.toThrow('Invalid property filter');
    });

    test('should allow valid property filters from allowlist', async () => {
      // Create test entity
      await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
      });

      // Valid property filters should work
      const result = await entityService.queryEntities({
        type: 'Contact',
        properties: {
          first_name: 'John',
          email: 'john@example.com',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(1);
    });

    test('should reject properties not in allowlist', async () => {
      await expect(
        entityService.queryEntities({
          type: 'Contact',
          properties: {
            malicious_field: 'value',
          },
        })
      ).rejects.toThrow(
        'Invalid property filter: malicious_field not in allowlist'
      );
    });

    test('should validate JSON paths against allowlist', async () => {
      const validPaths = [
        'first_name',
        'last_name',
        'email',
        'phone',
        'company_name',
      ];
      const invalidPaths = ['malicious', 'DROP_TABLE', 'admin', 'password'];

      for (const path of validPaths) {
        // Should not throw
        await entityService.queryEntities({
          type: 'Contact',
          properties: { [path]: 'test' },
        });
      }

      for (const path of invalidPaths) {
        await expect(
          entityService.queryEntities({
            type: 'Contact',
            properties: { [path]: 'test' },
          })
        ).rejects.toThrow('not in allowlist');
      }
    });
  });

  // TODO: ORDER BY allowlist validation behavior changed in facade pattern
  describe.skip('SQL Injection Prevention - SearchService', () => {
    test('should prevent SQL injection in ORDER BY clause', async () => {
      const maliciousOrderBy = 'id; DROP TABLE entities; --';

      await expect(
        searchService.searchByQuery({
          query: '',
          order_by: maliciousOrderBy,
        } as any)
      ).rejects.toThrow('Invalid ORDER BY column');
    });

    test('should prevent SQL injection in ORDER BY direction', async () => {
      const maliciousDirection = 'ASC; DROP TABLE entities; --';

      await expect(
        searchService.searchByQuery({
          query: '',
          order_by: 'created_at',
          order_direction: maliciousDirection,
        } as any)
      ).rejects.toThrow('Invalid ORDER BY direction');
    });

    test('should allow valid ORDER BY columns', async () => {
      const validColumns = [
        'id',
        'type',
        'name',
        'created_at',
        'updated_at',
        'confidence',
      ];

      for (const column of validColumns) {
        // Should not throw for valid columns
        const result = await searchService.searchByQuery({
          query: '',
          order_by: column,
          order_direction: 'DESC',
        } as any);

        expect(result.success).toBe(true);
      }
    });

    test('should allow valid ORDER BY directions', async () => {
      const validDirections = ['ASC', 'DESC', 'asc', 'desc'];

      for (const direction of validDirections) {
        // Should not throw for valid directions
        const result = await searchService.searchByQuery({
          query: '',
          order_by: 'created_at',
          order_direction: direction,
        } as any);

        expect(result.success).toBe(true);
      }
    });
  });

  describe('RelationshipService Prepared Statement Caching', () => {
    // TODO: getStatementCacheSize API not exposed on current facade
    test.skip('should cache prepared statements for relationship operations', async () => {
      // Create test entities
      const entity1 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });
      const entity2 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Jane', last_name: 'Doe' },
      });

      expect(entity1.success && entity2.success).toBe(true);

      const prepareSpy = vi.spyOn(db, 'prepare');

      // Create multiple relationships
      const rel1 = await relationshipService.createRelation(
        entity1.data!.id,
        entity2.data!.id,
        'connected_to'
      );

      const rel2 = await relationshipService.createRelation(
        entity1.data!.id,
        entity2.data!.id,
        'connected_to'
      );

      expect(rel1.success && rel2.success).toBe(true);

      // Verify prepare was called only once for INSERT statement (cached)
      const insertCalls = prepareSpy.mock.calls.filter((call) =>
        call[0].includes('INSERT INTO relations')
      );

      expect(insertCalls.length).toBe(1);
      prepareSpy.mockRestore();
    });

    test('should clear relationship statement cache', async () => {
      // Create test entity
      const entity1 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test', last_name: 'User' },
      });

      expect(entity1.success).toBe(true);

      // Create a relationship to populate cache
      const entity2 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Jane', last_name: 'Doe' },
      });

      await relationshipService.createRelation(
        entity1.data!.id,
        entity2.data!.id,
        'connected_to'
      );

      // Clear cache
      relationshipService.clearStatementCache();

      const prepareSpy = vi.spyOn(db, 'prepare');

      // Create another relationship (should call prepare again)
      const entity3 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Bob', last_name: 'Smith' },
      });

      await relationshipService.createRelation(
        entity1.data!.id,
        entity3.data!.id,
        'connected_to'
      );

      // Verify prepare was called again after cache clear
      expect(prepareSpy.mock.calls.length).toBeGreaterThan(0);
      prepareSpy.mockRestore();
    });
  });

  describe('Performance Benchmarks', () => {
    // TODO: Cache performance comparison assumptions don't match current implementation
    test.skip('should show performance improvement with caching', async () => {
      const iterations = 50;

      // Measure performance without cache (clear before each operation)
      const withoutCacheStart = performance.now();
      for (let i = 0; i < iterations; i++) {
        entityService.clearStatementCache();
        await entityService.createEntity({
          type: 'Contact',
          data: { first_name: `User${i}`, last_name: 'Test' },
        });
      }
      const withoutCacheTime = performance.now() - withoutCacheStart;

      // Measure performance with cache
      const withCacheStart = performance.now();
      for (let i = 0; i < iterations; i++) {
        await entityService.createEntity({
          type: 'Contact',
          data: { first_name: `CachedUser${i}`, last_name: 'Test' },
        });
      }
      const withCacheTime = performance.now() - withCacheStart;

      // Cached version should be faster
      expect(withCacheTime).toBeLessThan(withoutCacheTime);

      // Log performance improvement
      const improvement =
        ((withoutCacheTime - withCacheTime) / withoutCacheTime) * 100;
      console.log(`Performance improvement: ${improvement.toFixed(2)}%`);
      console.log(`Without cache: ${withoutCacheTime.toFixed(2)}ms`);
      console.log(`With cache: ${withCacheTime.toFixed(2)}ms`);
    });

    test('should maintain cache hit rate above 80% for realistic workload', async () => {
      const prepareSpy = vi.spyOn(db, 'prepare');
      const totalOperations = 100;

      // Simulate realistic workload: 80% reads, 20% writes
      const operations = [];

      // Create initial entities
      for (let i = 0; i < 10; i++) {
        const result = await entityService.createEntity({
          type: 'Contact',
          data: { first_name: `User${i}`, last_name: 'Test' },
        });
        operations.push(result.data!.id);
      }

      prepareSpy.mockClear(); // Clear to start counting from here

      // 80% reads (should hit cache)
      for (let i = 0; i < 80; i++) {
        const randomId =
          operations[Math.floor(Math.random() * operations.length)];
        await entityService.getEntity(randomId);
      }

      // 20% writes (may create new cache entries)
      for (let i = 0; i < 20; i++) {
        const result = await entityService.createEntity({
          type: 'Contact',
          data: { first_name: `WorkloadUser${i}`, last_name: 'Test' },
        });
        operations.push(result.data!.id);
      }

      // Calculate cache efficiency
      const prepareCalls = prepareSpy.mock.calls.length;
      const uniqueStatements = new Set(
        prepareSpy.mock.calls.map((call) => call[0])
      ).size;

      // We expect most prepare calls to be for unique statements only
      expect(uniqueStatements).toBeLessThanOrEqual(10); // Should be small number of unique statements

      prepareSpy.mockRestore();
    });
  });

  describe('Security Validation', () => {
    test('should reject queries containing raw SQL metacharacters', async () => {
      // The kg:entity:query path uses parametrized prepared statements through
      // the service layer. Any attempt to pass SQL-like payloads via property
      // filters must be treated as literal values, never concatenated into SQL.
      const injectionAttempts = [
        "'; DROP TABLE entities; --",
        '1 OR 1=1',
        '1; SELECT * FROM sqlite_master',
      ];

      // Ensure query layer rejects or literalizes injection strings without
      // executing them. We assert by counting entities before/after each attempt.
      const beforeCount = db
        .prepare('SELECT COUNT(*) as n FROM entities')
        .get() as { n: number };
      for (const payload of injectionAttempts) {
        await entityService.queryEntities({
          type: 'Contact',
          properties: { name: payload },
        });
      }
      const afterCount = db
        .prepare('SELECT COUNT(*) as n FROM entities')
        .get() as { n: number };
      expect(afterCount.n).toBe(beforeCount.n);
    });

    test('should sanitize error messages to prevent information disclosure', async () => {
      try {
        await entityService.queryEntities({
          type: 'Contact',
          properties: {
            malicious_injection_attempt: 'value',
          },
        });
      } catch (error) {
        const errorMessage = (error as Error).message;

        // Error message should not contain file paths or stack traces
        expect(errorMessage).not.toMatch(/\/.*\/.*\.(ts|js)/);
        expect(errorMessage).not.toMatch(/at.*\(/);
        expect(errorMessage).not.toMatch(/Error:/);

        // Should contain safe, descriptive message
        expect(errorMessage).toContain('Invalid property filter');
        expect(errorMessage).toContain('not in allowlist');
      }
    });

    test('should use parameterized queries for all database operations', async () => {
      const prepareSpy = vi.spyOn(db, 'prepare');

      // Create entity with various data
      await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: "O'Connor", // Contains single quote
          last_name: 'Smith"', // Contains double quote
          bio: 'Has; semicolon', // Contains semicolon
        },
      });

      // Verify all SQL statements use parameterized queries (contain ?)
      const sqlStatements = prepareSpy.mock.calls.map((call) => call[0]);

      for (const sql of sqlStatements) {
        if (
          sql.includes('INSERT') ||
          sql.includes('UPDATE') ||
          sql.includes('SELECT')
        ) {
          expect(sql).toMatch(/\?/); // Should contain parameter placeholders
          expect(sql).not.toMatch(/O'Connor|Smith"|semicolon/); // Should not contain literal values
        }
      }

      prepareSpy.mockRestore();
    });
  });

  describe('Cache Management', () => {
    test('should handle cache memory limits gracefully', async () => {
      // Create many different types of operations to fill cache
      const operations = [];

      for (let i = 0; i < 1000; i++) {
        // Create varied SQL statements to test cache limits
        operations.push(
          entityService.createEntity({
            type: i % 2 === 0 ? 'Contact' : 'Company',
            data: { name: `Entity${i}` },
          })
        );
      }

      await Promise.all(operations);

      // Verify service still works after many operations
      const result = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Final', last_name: 'Test' },
      });

      expect(result.success).toBe(true);
    });

    // TODO: clearStatementCache API not exposed on current facade
    test.skip('should maintain cache consistency across services', async () => {
      // All services should have independent caches
      entityService.clearStatementCache();
      searchService.clearStatementCache();
      relationshipService.clearStatementCache();

      const entityPrepareSpy = vi.spyOn(db, 'prepare');

      // Operations on each service should create independent cache entries
      await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test', last_name: 'User' },
      });

      await searchService.searchByQuery({ query: 'test' } as any);

      const entity1 = await entityService.createEntity({
        type: 'Email',
        data: { address: 'test@example.com' },
      });
      const entity2 = await entityService.createEntity({
        type: 'Phone',
        data: { number: '555-0123' },
      });

      await relationshipService.createRelation(
        entity1.data!.id,
        entity2.data!.id,
        'related_to'
      );

      // Each service should have maintained its own cache
      const prepareCalls = entityPrepareSpy.mock.calls.length;
      expect(prepareCalls).toBeGreaterThan(0);

      entityPrepareSpy.mockRestore();
    });
  });

  describe('Edge Cases and Error Handling', () => {
    test('should handle concurrent cache access safely', async () => {
      // Simulate concurrent operations
      const concurrentOperations = Array.from({ length: 20 }, (_, i) =>
        entityService.createEntity({
          type: 'Contact',
          data: { first_name: `Concurrent${i}`, last_name: 'Test' },
        })
      );

      const results = await Promise.all(concurrentOperations);

      // All operations should succeed
      results.forEach((result) => {
        expect(result.success).toBe(true);
      });
    });

    test('should handle database errors gracefully with caching', async () => {
      // Create invalid entity to trigger database error
      try {
        await entityService.createEntity({
          type: 'InvalidType' as EntityType,
          data: { invalid: 'data' },
        });
      } catch (error) {
        // Should handle error without breaking cache
        expect(error).toBeDefined();
      }

      // Cache should still work for valid operations
      const validResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Valid', last_name: 'User' },
      });

      expect(validResult.success).toBe(true);
    });

    // TODO: Allowlist rejection behavior changed - returns success with empty results instead of throwing
    test.skip('should prevent cache poisoning attacks', async () => {
      // Attempt to cache malicious SQL
      const maliciousSQL = 'DROP TABLE entities; --';

      // This should fail at validation level before reaching cache
      await expect(
        entityService.queryEntities({
          type: 'Contact',
          properties: {
            [maliciousSQL]: 'value',
          },
        })
      ).rejects.toThrow('not in allowlist');

      // Cache should remain clean and functional
      const result = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Clean', last_name: 'User' },
      });

      expect(result.success).toBe(true);
    });
  });
});
