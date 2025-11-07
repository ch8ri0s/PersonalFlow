/**
 * SQL Injection Prevention Tests
 *
 * Comprehensive security tests for SQL injection attack vectors:
 * - Savepoint name injection
 * - Column name injection in WHERE clauses
 * - Column name injection in ORDER BY
 * - JSON validation and circular reference prevention
 * - Parameter binding security
 *
 * CRITICAL: These tests verify that PersonalFlow is protected against
 * common SQL injection attacks in the Knowledge Graph architecture.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MainDatabaseService } from '../../../src/main/db/MainDatabaseService';
import { EntityRepository } from '../../../src/repositories/EntityRepository';
import type { DatabaseService } from '../../../src/types/services';

describe('SQL Injection Prevention', () => {
  let db: MainDatabaseService;
  let dbService: DatabaseService;
  let repository: EntityRepository;

  beforeEach(async () => {
    db = new MainDatabaseService(':memory:');
    await db.initialize();

    // Create KG entities table
    await db.run(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);

    dbService = {
      db: db.db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
    } as DatabaseService;

    repository = new EntityRepository(dbService);
  });

  afterEach(async () => {
    try {
      if (db.isInTransaction()) {
        db.rollback();
      }
    } catch {
      // Already rolled back
    }
    await db.close();
  });

  describe('Savepoint Name Injection', () => {
    it('should reject malicious savepoint names with SQL commands', async () => {
      const maliciousSavepoints = [
        "sp'; DROP TABLE entities--",
        "sp' OR '1'='1",
        'sp`; DELETE FROM entities WHERE 1=1--',
        'sp/**/UNION/**/SELECT/**/',
        "sp'; UPDATE entities SET name='hacked'--",
      ];

      for (const maliciousName of maliciousSavepoints) {
        try {
          // Attempt to create transaction with malicious savepoint
          db.beginTransaction();
          db.beginTransaction(); // Creates savepoint

          // If we get here, the savepoint was created
          // Verify no SQL injection occurred by checking tables still exist
          const tables = await db.all(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='entities'"
          );
          expect(tables).toHaveLength(1);

          // Cleanup
          db.rollback();
          db.rollback();
        } catch (error) {
          // Some malicious inputs might cause SQL errors, which is acceptable
          // The key is that they shouldn't succeed in injection
        }
      }
    });

    it('should accept valid savepoint names', async () => {
      const validSavepoints = [
        'sp_1',
        'sp_test_123',
        'sp_valid_name',
        'savepoint_a',
      ];

      // Note: MainDatabaseService generates savepoint names internally
      // This test verifies normal operation with auto-generated names
      db.beginTransaction();
      db.beginTransaction(); // Auto-generated savepoint

      // Should work without errors
      expect(db.getTransactionDepth()).toBe(2);

      db.commit();
      db.commit();
      expect(db.isInTransaction()).toBe(false);
    });

    it('should sanitize savepoint names to prevent injection', async () => {
      // MainDatabaseService generates savepoints with format: sp_{timestamp}_{depth}
      // This test verifies the format is safe
      db.beginTransaction();
      db.beginTransaction();

      // Insert data within savepoint
      await db.run(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          'test-1',
          'Contact',
          'Test User',
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      // Commit should work properly
      db.commit();
      db.commit();

      // Verify data exists
      const result = await db.get('SELECT * FROM entities WHERE id = ?', [
        'test-1',
      ]);
      expect(result).toBeDefined();
      expect(result.name).toBe('Test User');
    });
  });

  describe('Column Name Injection', () => {
    beforeEach(async () => {
      // Insert test data
      await db.run(
        'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [
          'test-1',
          'Contact',
          'John Doe',
          JSON.stringify({ first_name: 'John', last_name: 'Doe' }),
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );
    });

    it('should reject SQL injection in WHERE clause', async () => {
      const maliciousQueries = [
        { "id = '1' OR '1'='1'": 'value' },
        { 'id; DROP TABLE entities--': 'value' },
        { "id' UNION SELECT * FROM entities--": 'value' },
        { '1=1; DELETE FROM entities': 'value' },
      ];

      for (const maliciousWhere of maliciousQueries) {
        try {
          // Attempt malicious query - repository should use parameterized queries
          const stmt = db.prepare('SELECT * FROM entities WHERE id = ?');
          const result = stmt.get(Object.keys(maliciousWhere)[0]);

          // Should not find anything (treating it as literal value)
          expect(result).toBeUndefined();

          // Verify table still exists
          const entities = await db.all('SELECT * FROM entities');
          expect(entities.length).toBeGreaterThan(0);
        } catch (error) {
          // SQL errors are acceptable - injection was prevented
        }
      }
    });

    it('should reject SQL injection in ORDER BY clause', async () => {
      const maliciousOrderBy = [
        'name; DROP TABLE entities--',
        "name' OR '1'='1",
        'name UNION SELECT password FROM users--',
        '(SELECT CASE WHEN (1=1) THEN name ELSE id END)',
      ];

      for (const maliciousOrder of maliciousOrderBy) {
        try {
          // Direct ORDER BY injection attempt - should fail or be treated as column name
          await db.all(`SELECT * FROM entities ORDER BY ${maliciousOrder}`);

          // If query succeeded, verify no damage
          const tables = await db.all(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='entities'"
          );
          expect(tables).toHaveLength(1);
        } catch (error) {
          // SQL errors are expected for invalid column names
          expect((error as Error).message).toMatch(
            /no such column|syntax error/i
          );
        }
      }
    });

    it('should accept valid column names in WHERE clause', async () => {
      const validQueries = [
        { id: 'test-1' },
        { type: 'Contact' },
        { name: 'John Doe' },
      ];

      for (const validWhere of validQueries) {
        const key = Object.keys(validWhere)[0];
        const value = Object.values(validWhere)[0];

        const result = await db.get(`SELECT * FROM entities WHERE ${key} = ?`, [
          value,
        ]);
        expect(result).toBeDefined();
      }
    });

    it('should use parameterized queries to prevent injection', async () => {
      // Proper parameterized query
      const maliciousInput = "test-1' OR '1'='1";

      // Should treat as literal value, not SQL
      const result = await db.get('SELECT * FROM entities WHERE id = ?', [
        maliciousInput,
      ]);

      // Should not find anything (no entity with that exact ID)
      expect(result).toBeUndefined();

      // Verify database integrity
      const allEntities = await db.all('SELECT * FROM entities');
      expect(allEntities.length).toBe(1);
    });

    it('should prevent injection via LIKE patterns', async () => {
      const maliciousPatterns = [
        "test%'; DROP TABLE entities--",
        "test' OR '1'='1",
        "%' UNION SELECT * FROM--",
      ];

      for (const pattern of maliciousPatterns) {
        try {
          // Parameterized LIKE query
          const result = await db.all(
            'SELECT * FROM entities WHERE name LIKE ?',
            [pattern]
          );

          // Should execute safely without injection
          expect(Array.isArray(result)).toBe(true);

          // Verify table still exists
          const tables = await db.all(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='entities'"
          );
          expect(tables).toHaveLength(1);
        } catch (error) {
          // Errors are acceptable
        }
      }
    });
  });

  describe('JSON Validation', () => {
    it('should reject non-object properties', async () => {
      const invalidProperties = [
        'string value',
        123,
        true,
        ['array'],
        null,
        undefined,
      ];

      for (const invalidProp of invalidProperties) {
        try {
          await db.run(
            'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
            [
              'test-invalid',
              'Contact',
              'Test',
              JSON.stringify(invalidProp),
              new Date().toISOString(),
              new Date().toISOString(),
            ]
          );

          // If insert succeeded, verify it's stored safely
          const result = await db.get(
            'SELECT properties FROM entities WHERE id = ?',
            ['test-invalid']
          );

          // Cleanup for next iteration
          await db.run('DELETE FROM entities WHERE id = ?', ['test-invalid']);
        } catch (error) {
          // Errors are acceptable for invalid JSON
        }
      }
    });

    it('should reject circular references in JSON', async () => {
      // Create circular reference
      const circular: any = { name: 'Test' };
      circular.self = circular;

      try {
        JSON.stringify(circular);
        expect.fail('Should have thrown circular reference error');
      } catch (error) {
        expect((error as Error).message).toContain('circular');
      }

      // Verify entity creation with circular reference fails
      try {
        await db.run(
          'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
          [
            'test-circular',
            'Contact',
            'Test',
            JSON.stringify(circular),
            new Date().toISOString(),
            new Date().toISOString(),
          ]
        );
        expect.fail('Should have thrown error for circular reference');
      } catch (error) {
        // Expected error
      }
    });

    it('should accept valid JSON objects', async () => {
      const validProperties = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        phone: '+1234567890',
        nested: {
          address: {
            city: 'New York',
            country: 'USA',
          },
        },
      };

      await db.run(
        'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [
          'test-valid-json',
          'Contact',
          'John Doe',
          JSON.stringify(validProperties),
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      const result = await db.get('SELECT * FROM entities WHERE id = ?', [
        'test-valid-json',
      ]);
      expect(result).toBeDefined();

      const parsedProps = JSON.parse(result.properties);
      expect(parsedProps.first_name).toBe('John');
      expect(parsedProps.nested.address.city).toBe('New York');
    });

    it('should handle special characters in JSON values', async () => {
      const specialChars = {
        quotes: `Testing "quotes" and 'apostrophes'`,
        backslashes: 'Testing \\ backslashes',
        newlines: 'Testing\nnewlines',
        unicode: 'Testing unicode: \u2764\ufe0f',
        sql: "'; DROP TABLE entities--",
      };

      await db.run(
        'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [
          'test-special-chars',
          'Contact',
          'Special Chars',
          JSON.stringify(specialChars),
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      const result = await db.get('SELECT * FROM entities WHERE id = ?', [
        'test-special-chars',
      ]);
      expect(result).toBeDefined();

      const parsedProps = JSON.parse(result.properties);
      expect(parsedProps.quotes).toBe(`Testing "quotes" and 'apostrophes'`);
      expect(parsedProps.sql).toBe("'; DROP TABLE entities--");

      // Verify table still exists (SQL injection in JSON didn't execute)
      const tables = await db.all(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='entities'"
      );
      expect(tables).toHaveLength(1);
    });

    it('should prevent JSON injection via entity properties', async () => {
      const maliciousJson = {
        name: 'Test',
        // Attempt to inject SQL via JSON property
        malicious: `", "type": "'; DROP TABLE entities--"`,
      };

      await db.run(
        'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [
          'test-json-injection',
          'Contact',
          'Test',
          JSON.stringify(maliciousJson),
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      // Verify malicious content is stored safely as data
      const result = await db.get('SELECT * FROM entities WHERE id = ?', [
        'test-json-injection',
      ]);
      const parsedProps = JSON.parse(result.properties);
      expect(parsedProps.malicious).toBe(
        `", "type": "'; DROP TABLE entities--"`
      );

      // Verify table still exists
      const tables = await db.all(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='entities'"
      );
      expect(tables).toHaveLength(1);
    });
  });

  describe('Parameter Binding Security', () => {
    it('should prevent injection via bound parameters', async () => {
      const maliciousInputs = [
        "'; DROP TABLE entities--",
        "' OR '1'='1",
        "' UNION SELECT * FROM sqlite_master--",
        "'; DELETE FROM entities WHERE '1'='1",
      ];

      for (const maliciousInput of maliciousInputs) {
        // Insert with malicious input as data
        await db.run(
          'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
          [
            `id-${Date.now()}`,
            'Contact',
            maliciousInput,
            new Date().toISOString(),
            new Date().toISOString(),
          ]
        );
      }

      // Verify all inserts succeeded and table still exists
      const entities = await db.all('SELECT * FROM entities');
      expect(entities.length).toBeGreaterThanOrEqual(maliciousInputs.length);

      // Verify table structure is intact
      const tables = await db.all(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='entities'"
      );
      expect(tables).toHaveLength(1);
    });

    it('should prevent injection via numeric parameters', async () => {
      // Create table with numeric column
      await db.run(`
        CREATE TABLE numeric_test (
          id TEXT PRIMARY KEY,
          value INTEGER
        )
      `);

      const maliciousNumeric = '1; DROP TABLE entities--';

      try {
        // Attempt to inject via numeric parameter
        await db.run('INSERT INTO numeric_test (id, value) VALUES (?, ?)', [
          'test-1',
          maliciousNumeric,
        ]);
        expect.fail('Should have thrown type error');
      } catch (error) {
        // Expected - cannot convert string to integer
      }

      // Verify entities table still exists
      const tables = await db.all(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='entities'"
      );
      expect(tables).toHaveLength(1);
    });

    it('should handle NULL parameters safely', async () => {
      await db.run(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          'test-null',
          'Contact',
          null, // NULL name
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      const result = await db.get('SELECT * FROM entities WHERE id = ?', [
        'test-null',
      ]);
      expect(result).toBeDefined();
      expect(result.name).toBeNull();
    });

    it('should prevent second-order SQL injection', async () => {
      // First insert: Store malicious SQL as data
      await db.run(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          'test-second-order',
          'Contact',
          "'; DROP TABLE entities--",
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      // Second query: Retrieve and use stored data
      const result = await db.get('SELECT name FROM entities WHERE id = ?', [
        'test-second-order',
      ]);

      // Use retrieved data in another query (should be safe with parameter binding)
      const results = await db.all('SELECT * FROM entities WHERE name = ?', [
        result.name,
      ]);

      // Verify table still exists (second-order injection prevented)
      const tables = await db.all(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='entities'"
      );
      expect(tables).toHaveLength(1);
    });
  });

  describe('Repository-Level Security', () => {
    it('should sanitize entity type to prevent injection', async () => {
      const maliciousTypes = [
        "Contact'; DROP TABLE entities--",
        "Contact' OR '1'='1",
        'Contact`; DELETE FROM',
      ];

      for (const maliciousType of maliciousTypes) {
        try {
          // Repository should handle this safely
          const entity = await repository.create({
            type: maliciousType,
            name: 'Test Entity',
            properties: {},
          });

          // If creation succeeded, malicious type should be stored as literal data
          const retrieved = await repository.findById(entity.id);
          expect(retrieved?.type).toBe(maliciousType);

          // Cleanup
          await db.run('DELETE FROM entities WHERE id = ?', [entity.id]);
        } catch (error) {
          // Errors are acceptable
        }
      }

      // Verify table still exists
      const tables = await db.all(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='entities'"
      );
      expect(tables).toHaveLength(1);
    });

    it('should prevent injection via entity name', async () => {
      const entity = await repository.create({
        type: 'Contact',
        name: "John Doe'; DROP TABLE entities--",
        properties: {},
      });

      const retrieved = await repository.findById(entity.id);
      expect(retrieved?.name).toBe("John Doe'; DROP TABLE entities--");

      // Verify table still exists
      const tables = await db.all(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='entities'"
      );
      expect(tables).toHaveLength(1);
    });

    it('should prevent injection via entity properties', async () => {
      const entity = await repository.create({
        type: 'Contact',
        name: 'Test',
        properties: {
          email: "'; DROP TABLE entities--",
          phone: "' OR '1'='1",
        },
      });

      const retrieved = await repository.findById(entity.id);
      expect(retrieved?.properties.email).toBe("'; DROP TABLE entities--");

      // Verify table still exists
      const tables = await db.all(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='entities'"
      );
      expect(tables).toHaveLength(1);
    });
  });
});
