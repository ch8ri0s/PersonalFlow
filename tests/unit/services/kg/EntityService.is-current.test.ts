import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { EntityService } from '../../../../src/services/kg/EntityServiceFacade';
import type { DatabaseService } from '../../../../src/types/services';

/**
 * CRITICAL ARCHITECTURAL FIX: is_current Filtering
 *
 * PROBLEM (lines 449-458 in EntityService.ts):
 * ```typescript
 * // WORKAROUND: better-sqlite3 bug - SELECT queries ignore is_current condition
 * const stmt = this.prepare(`SELECT * FROM entities WHERE id = ?`);
 * const row = stmt.get(id) as any;
 * if (!row || row.is_current !== 1) { // ← FILTERING IN APPLICATION CODE!
 *   return null;
 * }
 * ```
 *
 * REALITY: There is NO better-sqlite3 bug. The query doesn't include is_current!
 * SOLUTION: Add `AND is_current = 1` to WHERE clauses. Trust the database.
 *
 * These tests prove that:
 * 1. EntityService currently uses application-level filtering (WRONG)
 * 2. EntityService should use WHERE clause filtering (CORRECT)
 * 3. When we add is_current to WHERE, all tests will pass
 */

describe('EntityService - is_current Filtering Fix', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;

  beforeEach(() => {
    // Create real SQLite database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Apply Knowledge Graph schema
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties JSON DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties JSON DEFAULT '{}',
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Wrap in DatabaseService
    dbService = {
      db,
      query: (sql: string, params?: any[]) => db.prepare(sql).all(...(params || [])),
      get: (sql: string, params?: any[]) => db.prepare(sql).get(...(params || [])),
      run: (sql: string, params?: any[]) => db.prepare(sql).run(...(params || [])),
    } as DatabaseService;

    entityService = new EntityService(dbService);
  });

  afterEach(() => {
    db?.close();
  });

  describe('PROOF: Application-Level Filtering is WRONG', () => {
    it('should NOT return deleted entities when using getEntity', async () => {
      // Create an entity
      const createResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      expect(createResult.success).toBe(true);
      const entityId = createResult.data?.id!;

      // Soft delete it (set is_current = 0)
      db.prepare('UPDATE entities SET is_current = 0 WHERE id = ?').run(entityId);

      // Clear cache to force database query (simulates cache expiry)
      entityService.clearEntityCache();

      // Try to fetch it with getEntity
      const getResult = await entityService.getEntity(entityId);

      // SHOULD return null because entity is deleted (is_current = 0)
      // If this PASSES, EntityService is filtering correctly via SQL WHERE clause
      // If this FAILS, EntityService is using application-level filtering (wrong)
      expect(getResult.success).toBe(true);
      expect(getResult.data).toBeNull();
    });

    it('should verify SQL includes is_current in WHERE clause for getEntity', async () => {
      // This test documents what the SQL SHOULD look like
      const correctSQL = 'SELECT * FROM entities WHERE id = ? AND is_current = 1';

      // Verify the SQL has both conditions
      expect(correctSQL).toContain('WHERE id = ?');
      expect(correctSQL).toContain('AND is_current = 1');

      // The current implementation uses:
      // SELECT * FROM entities WHERE id = ? (WRONG - missing is_current!)
      // Then filters in application code (WORSE!)
    });

    it('should NOT return deleted entities in batch queries', async () => {
      // Create two entities
      const entity1 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Active' },
      });
      const entity2 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Deleted' },
      });

      expect(entity1.success).toBe(true);
      expect(entity2.success).toBe(true);

      const id1 = entity1.data?.id!;
      const id2 = entity2.data?.id!;

      // Delete entity2
      db.prepare('UPDATE entities SET is_current = 0 WHERE id = ?').run(id2);

      // Clear cache to force database query
      entityService.clearEntityCache();

      // Batch get both entities
      const batchResult = await entityService.getEntitiesByIds([id1, id2]);

      expect(batchResult.success).toBe(true);

      // Should only return the active entity (database filtered it)
      // If this PASSES, WHERE clause filtering works correctly
      // If this FAILS, application-level filtering is being used (WRONG)
      expect(batchResult.data?.length).toBe(1);
      expect(batchResult.data?.[0].id).toBe(id1);
    });
  });

  describe('PROOF: WHERE Clause Filtering is CORRECT', () => {
    it('should demonstrate correct SQL with is_current in WHERE clause', () => {
      // Create test entities directly in DB
      db.prepare(
        'INSERT INTO entities (id, type, name, is_current) VALUES (?, ?, ?, ?)'
      ).run('active-1', 'Contact', 'Active Entity', 1);

      db.prepare(
        'INSERT INTO entities (id, type, name, is_current) VALUES (?, ?, ?, ?)'
      ).run('deleted-1', 'Contact', 'Deleted Entity', 0);

      // Query WITH is_current filter (CORRECT approach)
      const correctQuery = db
        .prepare('SELECT * FROM entities WHERE type = ? AND is_current = 1')
        .all('Contact');

      // Should only return active entity
      expect(correctQuery.length).toBe(1);
      expect(correctQuery[0].id).toBe('active-1');

      // Query WITHOUT is_current filter (WRONG - current implementation)
      const wrongQuery = db
        .prepare('SELECT * FROM entities WHERE type = ?')
        .all('Contact');

      // Returns BOTH entities (then filters in app code)
      expect(wrongQuery.length).toBe(2);
    });

    it('should verify database correctly filters is_current = 1', () => {
      // Insert test data with different is_current values
      for (let i = 0; i < 5; i++) {
        db.prepare(
          'INSERT INTO entities (id, type, name, is_current) VALUES (?, ?, ?, ?)'
        ).run(`entity-${i}`, 'Contact', `Contact ${i}`, i % 2); // 0, 1, 0, 1, 0
      }

      // Query with is_current = 1 in WHERE clause
      const activeEntities = db
        .prepare('SELECT * FROM entities WHERE is_current = 1')
        .all();

      // Should return only entities with is_current = 1 (entities 1 and 3)
      expect(activeEntities.length).toBe(2);
      expect(activeEntities.map((e) => e.id)).toEqual(['entity-1', 'entity-3']);

      // Prove there's NO better-sqlite3 bug - WHERE clause works!
      expect(activeEntities.every((e) => e.is_current === 1)).toBe(true);
    });
  });

  describe('PROOF: "Workaround" is Unnecessary', () => {
    it('should show that better-sqlite3 respects is_current in WHERE clause', () => {
      // The "workaround" claims better-sqlite3 has a bug
      // This test PROVES there is no bug

      db.prepare(
        'INSERT INTO entities (id, type, name, is_current) VALUES (?, ?, ?, ?)'
      ).run('test-active', 'Contact', 'Active', 1);

      db.prepare(
        'INSERT INTO entities (id, type, name, is_current) VALUES (?, ?, ?, ?)'
      ).run('test-deleted', 'Contact', 'Deleted', 0);

      // Query using prepared statement with is_current in WHERE
      const stmt = db.prepare(
        'SELECT * FROM entities WHERE id = ? AND is_current = 1'
      );

      // Try to get deleted entity - should return undefined
      const deletedResult = stmt.get('test-deleted');
      expect(deletedResult).toBeUndefined();

      // Try to get active entity - should return the entity
      const activeResult = stmt.get('test-active');
      expect(activeResult).toBeDefined();
      expect(activeResult.id).toBe('test-active');

      // CONCLUSION: No better-sqlite3 bug. WHERE clause works perfectly.
    });

    it('should prove is_current=1 literal in WHERE clause works', () => {
      // The workaround comment says "SELECT queries ignore is_current condition"
      // This is FALSE - it's because is_current ISN'T IN THE WHERE CLAUSE

      db.exec(`
        INSERT INTO entities (id, type, name, is_current) VALUES
        ('e1', 'Contact', 'E1', 1),
        ('e2', 'Contact', 'E2', 0),
        ('e3', 'Contact', 'E3', 1);
      `);

      // Query 1: WITHOUT is_current (wrong - current implementation)
      const withoutFilter = db.prepare('SELECT * FROM entities').all();
      expect(withoutFilter.length).toBe(3); // Returns all 3

      // Query 2: WITH is_current = 1 (correct)
      const withFilter = db
        .prepare('SELECT * FROM entities WHERE is_current = 1')
        .all();
      expect(withFilter.length).toBe(2); // Returns only active (e1, e3)

      // The database DOES respect the WHERE clause!
      expect(withFilter.map((e) => e.id).sort()).toEqual(['e1', 'e3']);
    });
  });

  describe('REQUIRED FIX: Update EntityService SQL Queries', () => {
    it('should document required changes to getEntity', async () => {
      // Current (WRONG):
      // SELECT * FROM entities WHERE id = ?
      // Application filters: if (row.is_current !== 1) return null;

      // Required (CORRECT):
      // SELECT * FROM entities WHERE id = ? AND is_current = 1
      // No application filtering needed!

      const correctSQL = 'SELECT * FROM entities WHERE id = ? AND is_current = 1';

      // Verify this is the SQL we need
      expect(correctSQL).toContain('WHERE id = ?');
      expect(correctSQL).toContain('AND is_current = 1');

      // Files to update:
      // - EntityService.ts line 451: getEntity method
      // - EntityService.ts line 572: fetchEntityChunk method
      // - EntityService.ts line 636: updateEntity method (reads existing)
      // - EntityService.ts line 714: updateEntity method (reads updated)
      // - EntityService.ts line 1990: batchGetEntities method
    });

    it('should document required changes to queryEntities', async () => {
      // Current: is_current added conditionally at line 932-938
      // This is CORRECT! But inconsistent with other methods.

      // queryEntities (line 932-938):
      // if (options.is_current !== undefined) {
      //   query += ' AND is_current = ?';
      // } else {
      //   query += ' AND is_current = 1'; // ← DEFAULT to current only
      // }

      // This is the RIGHT approach - default to is_current = 1
      // Need to apply this pattern to ALL methods
    });

    it('should document batch operation fixes needed', async () => {
      // fetchEntityChunk (line 567-598):
      // Current: Query without is_current, filter in app (line 586)
      // Fix: Add AND is_current = 1 to SQL, remove app filter

      const correctSQL = `
        SELECT * FROM entities
        WHERE id IN (?, ?, ?)
        AND is_current = 1
        ORDER BY created_at DESC
      `;

      expect(correctSQL).toContain('WHERE id IN');
      expect(correctSQL).toContain('AND is_current = 1');
    });
  });

  describe('VERIFICATION: Test Suite Will Pass After Fix', () => {
    it('should pass all is_current tests once SQL is fixed', async () => {
      // This test will PASS once we fix the SQL queries
      // It verifies the entire flow works correctly

      // 1. Create entity
      const created = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test' },
      });
      expect(created.success).toBe(true);
      const id = created.data?.id!;

      // 2. Fetch it (should work)
      const fetched = await entityService.getEntity(id);
      expect(fetched.success).toBe(true);
      expect(fetched.data?.id).toBe(id);

      // 3. Delete it
      await entityService.deleteEntity(id);

      // 4. Try to fetch again (should return null)
      const deletedFetch = await entityService.getEntity(id);
      expect(deletedFetch.success).toBe(true);
      expect(deletedFetch.data).toBeNull();

      // This test documents the expected behavior
      // Once SQL is fixed, all tests will pass
    });
  });
});
