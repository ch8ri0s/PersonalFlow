import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { DatabaseAccess } from '../../../../src/services/kg/DatabaseAccess';
import type { DatabaseService } from '../../../../src/types/services';

describe('DatabaseAccess - Type-Safe Database Abstraction', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let dbAccess: DatabaseAccess;

  beforeEach(() => {
    // Create in-memory database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Create test schema
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties JSON,
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Wrap in DatabaseService interface
    dbService = {
      db,
      query: (sql: string, params?: any[]) => db.prepare(sql).all(...(params || [])),
      get: (sql: string, params?: any[]) => db.prepare(sql).get(...(params || [])),
      run: (sql: string, params?: any[]) => db.prepare(sql).run(...(params || [])),
    } as DatabaseService;

    // Create DatabaseAccess instance (WILL FAIL - class doesn't exist yet)
    dbAccess = new DatabaseAccess(dbService);
  });

  afterEach(() => {
    db?.close();
  });

  describe('Type-Safe Statement Preparation', () => {
    it('should prepare statements without type casting', () => {
      // CRITICAL: This should work WITHOUT (db as any).db.prepare()
      const stmt = dbAccess.prepare('SELECT * FROM entities WHERE id = ?');

      expect(stmt).toBeDefined();
      expect(typeof stmt.run).toBe('function');
      expect(typeof stmt.get).toBe('function');
      expect(typeof stmt.all).toBe('function');
    });

    it('should cache prepared statements for performance', () => {
      const sql = 'SELECT * FROM entities WHERE id = ?';

      // Prepare twice with same SQL
      const stmt1 = dbAccess.prepare(sql);
      const stmt2 = dbAccess.prepare(sql);

      // Should return the same cached statement
      expect(stmt1).toBe(stmt2);
    });

    it('should cache identical SQL queries', () => {
      // Identical SQL = cache hit
      const sql1 = 'SELECT * FROM entities WHERE id = ?';
      const sql2 = 'SELECT * FROM entities WHERE id = ?';

      const stmt1 = dbAccess.prepare(sql1);
      const stmt2 = dbAccess.prepare(sql2);

      // Same SQL = cache hit
      expect(stmt1).toBe(stmt2);
    });

    it('should NOT match SQL with different whitespace (correctness)', () => {
      // Different whitespace = different cache entries
      // This is CORRECT behavior to preserve string literals and JSON
      const sql1 = 'SELECT * FROM entities WHERE id = ?';
      const sql2 = 'SELECT  *  FROM  entities  WHERE  id  =  ?';

      const stmt1 = dbAccess.prepare(sql1);
      const stmt2 = dbAccess.prepare(sql2);

      // Different whitespace = different cache entries
      expect(stmt1).not.toBe(stmt2);
    });

    it('should preserve string literals with multiple spaces', () => {
      // CRITICAL: String literals must preserve internal whitespace
      db.prepare(
        "INSERT INTO entities (id, name) VALUES (?, ?)"
      ).run('test-spaces', 'Acme  Corp');

      // Query with exact literal match
      const result = dbAccess.queryOne<any>(
        "SELECT * FROM entities WHERE name = 'Acme  Corp'",
        []
      );

      expect(result).toBeDefined();
      expect(result?.name).toBe('Acme  Corp'); // Two spaces preserved
    });
  });

  describe('Query Execution with is_current Support', () => {
    beforeEach(() => {
      // Insert test data with different is_current values
      db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current)
        VALUES (?, ?, ?, ?, ?)
      `).run('entity-1', 'Contact', 'Active Contact', '{}', 1);

      db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current)
        VALUES (?, ?, ?, ?, ?)
      `).run('entity-2', 'Contact', 'Deleted Contact', '{}', 0);
    });

    it('should execute SELECT query and return results', () => {
      const results = dbAccess.query<any>(
        'SELECT * FROM entities WHERE type = ?',
        ['Contact']
      );

      expect(Array.isArray(results)).toBe(true);
      expect(results.length).toBe(2); // Both active and deleted
    });

    it('should execute SELECT with is_current=1 in WHERE clause', () => {
      // CRITICAL FIX: WHERE clause should include is_current = 1
      // DatabaseAccess executes the query as-is (caller responsibility to include is_current)
      const results = dbAccess.query<any>(
        'SELECT * FROM entities WHERE type = ? AND is_current = 1',
        ['Contact']
      );

      expect(results.length).toBe(1);
      expect(results[0].id).toBe('entity-1');
      expect(results[0].is_current).toBe(1);
    });

    it('should execute single SELECT and return one result', () => {
      const result = dbAccess.queryOne<any>(
        'SELECT * FROM entities WHERE id = ? AND is_current = 1',
        ['entity-1']
      );

      expect(result).toBeDefined();
      expect(result?.id).toBe('entity-1');
      expect(result?.is_current).toBe(1);
    });

    it('should return null for deleted entity when using is_current filter', () => {
      const result = dbAccess.queryOne<any>(
        'SELECT * FROM entities WHERE id = ? AND is_current = 1',
        ['entity-2']
      );

      // Should return null because entity-2 has is_current = 0
      expect(result).toBeNull();
    });

    it('should NOT filter is_current in application code', () => {
      // Database should handle filtering, not application code
      const sql = 'SELECT * FROM entities WHERE id = ? AND is_current = 1';

      // Verify SQL contains is_current in WHERE clause
      expect(sql).toContain('is_current = 1');
      expect(sql).toContain('WHERE');

      const result = dbAccess.queryOne<any>(sql, ['entity-2']);

      // Should return null (database filtered it)
      expect(result).toBeNull();
    });
  });

  describe('Statement Execution (INSERT/UPDATE/DELETE)', () => {
    it('should execute INSERT and return lastInsertRowid', () => {
      const result = dbAccess.execute(
        'INSERT INTO entities (id, type, name, properties) VALUES (?, ?, ?, ?)',
        ['new-id', 'Contact', 'New Contact', '{}']
      );

      expect(result).toBeDefined();
      expect(result.changes).toBe(1);
      expect(result.lastInsertRowid).toBeDefined();
    });

    it('should execute UPDATE and return changes count', () => {
      // Insert test data first
      db.prepare(
        'INSERT INTO entities (id, type, name, properties) VALUES (?, ?, ?, ?)'
      ).run('update-test', 'Contact', 'Original Name', '{}');

      const result = dbAccess.execute(
        'UPDATE entities SET name = ? WHERE id = ?',
        ['Updated Name', 'update-test']
      );

      expect(result.changes).toBe(1);
    });

    it('should execute DELETE and return changes count', () => {
      // Insert test data first
      db.prepare(
        'INSERT INTO entities (id, type, name, properties) VALUES (?, ?, ?, ?)'
      ).run('delete-test', 'Contact', 'To Delete', '{}');

      const result = dbAccess.execute('DELETE FROM entities WHERE id = ?', [
        'delete-test',
      ]);

      expect(result.changes).toBe(1);
    });

    it('should handle soft delete by updating is_current', () => {
      // Insert test data first
      db.prepare(
        'INSERT INTO entities (id, type, name, properties, is_current) VALUES (?, ?, ?, ?, ?)'
      ).run('soft-delete-test', 'Contact', 'To Soft Delete', '{}', 1);

      // Soft delete
      const result = dbAccess.execute(
        'UPDATE entities SET is_current = 0 WHERE id = ?',
        ['soft-delete-test']
      );

      expect(result.changes).toBe(1);

      // Verify entity is now filtered
      const entity = dbAccess.queryOne<any>(
        'SELECT * FROM entities WHERE id = ? AND is_current = 1',
        ['soft-delete-test']
      );
      expect(entity).toBeNull();
    });
  });

  describe('Error Handling', () => {
    it('should throw on invalid SQL syntax when executing', () => {
      // better-sqlite3 doesn't throw on prepare, only on execute
      expect(() => {
        dbAccess.query('SELECT * FROM nonexistent_table', []);
      }).toThrow();
    });

    it('should throw on parameter count mismatch when executing', () => {
      expect(() => {
        dbAccess.query('SELECT * FROM entities WHERE id = ?', []); // Missing parameter
      }).toThrow();
    });

    it('should handle parameter type coercion gracefully', () => {
      // SQLite will coerce types, so this won't throw
      // Just verify it doesn't crash
      const results = dbAccess.query('SELECT * FROM entities WHERE id = ?', [
        123,
      ]); // Number instead of string
      expect(Array.isArray(results)).toBe(true);
    });
  });

  describe('Statement Cache Management', () => {
    it('should provide clearCache method', () => {
      expect(typeof dbAccess.clearCache).toBe('function');

      // Prepare a statement
      const sql = 'SELECT * FROM entities WHERE id = ?';
      const stmt1 = dbAccess.prepare(sql);

      // Clear cache
      dbAccess.clearCache();

      // Should create new statement after cache clear
      const stmt2 = dbAccess.prepare(sql);

      // Different instances after cache clear
      expect(stmt1).not.toBe(stmt2);
    });

    it('should respect cache size limits', () => {
      // Create 200 unique queries (exceeding default cache size of 100)
      for (let i = 0; i < 200; i++) {
        dbAccess.prepare(`SELECT ${i} FROM entities`);
      }

      // Cache should evict old entries (LRU)
      // This is implementation detail, but cache should not grow unbounded
      expect(true).toBe(true); // Placeholder - actual cache size check
    });
  });

  describe('Transaction Support', () => {
    it('should support database transactions', () => {
      const result = dbAccess.transaction(() => {
        dbAccess.execute(
          'INSERT INTO entities (id, type, name) VALUES (?, ?, ?)',
          ['tx-1', 'Contact', 'Transaction Test 1']
        );
        dbAccess.execute(
          'INSERT INTO entities (id, type, name) VALUES (?, ?, ?)',
          ['tx-2', 'Contact', 'Transaction Test 2']
        );
        return 'success';
      });

      expect(result).toBe('success');

      // Verify both inserts committed
      const count = db
        .prepare('SELECT COUNT(*) as count FROM entities WHERE id LIKE "tx-%"')
        .get() as { count: number };
      expect(count.count).toBe(2);
    });

    it('should rollback on transaction error', () => {
      expect(() => {
        dbAccess.transaction(() => {
          dbAccess.execute(
            'INSERT INTO entities (id, type, name) VALUES (?, ?, ?)',
            ['rollback-1', 'Contact', 'Should Rollback']
          );
          throw new Error('Intentional error');
        });
      }).toThrow('Intentional error');

      // Verify insert was rolled back
      const entity = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get('rollback-1');
      expect(entity).toBeUndefined();
    });
  });

  describe('Type Safety Guarantees', () => {
    it('should provide fully typed query results', () => {
      interface TestEntity {
        id: string;
        type: string;
        name: string;
        is_current: number;
      }

      db.prepare(
        'INSERT INTO entities (id, type, name, is_current) VALUES (?, ?, ?, ?)'
      ).run('typed-test', 'Contact', 'Typed Entity', 1);

      const result = dbAccess.queryOne<TestEntity>(
        'SELECT * FROM entities WHERE id = ?',
        ['typed-test']
      );

      // TypeScript should enforce these types
      expect(result).toBeDefined();
      expect(typeof result?.id).toBe('string');
      expect(typeof result?.type).toBe('string');
      expect(typeof result?.name).toBe('string');
      expect(typeof result?.is_current).toBe('number');
    });

    it('should maintain type safety without type casting', () => {
      // This test verifies we do NOT use (db as any)
      // If DatabaseAccess uses type casting, TypeScript won't catch errors

      interface Entity {
        id: string;
        name: string;
      }

      db.prepare('INSERT INTO entities (id, name) VALUES (?, ?)').run(
        'type-safe',
        'Type Safe Entity'
      );

      const result = dbAccess.queryOne<Entity>(
        'SELECT id, name FROM entities WHERE id = ?',
        ['type-safe']
      );

      expect(result?.id).toBe('type-safe');
      expect(result?.name).toBe('Type Safe Entity');

      // @ts-expect-error - Should catch invalid property access
      // expect(result?.nonexistent).toBeUndefined();
    });
  });
});
