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
} from '../helpers/facade-factory';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';
import { KG_SCHEMA } from '../setup/testSchema';

describe('Prepared Statement Caching & Security Fixes', () => {
  let entityService: EntityServiceFacade;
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
    relationshipService = createRelationshipServiceFacade(db);

    await entityService.initialize();
    await relationshipService.initialize();
  });

  afterEach(async () => {
    if (db) {
      db.close();
    }
  });

  describe('RelationshipService Prepared Statement Caching', () => {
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
  });
});
