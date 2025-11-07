/**
 * SQLite Parameter Binding Investigation Test
 *
 * Purpose: Investigate the alleged better-sqlite3 bug where is_current parameter
 * filtering doesn't work correctly. The codebase has multiple workarounds that
 * filter is_current in application code instead of SQL.
 *
 * Hypothesis: The issue is INTEGER (0/1) vs BOOLEAN (true/false) type mismatch,
 * not a better-sqlite3 bug.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';

describe('SQLite Parameter Binding - is_current Investigation', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Create test table matching entities structure
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      -- Insert test data
      INSERT INTO entities (id, type, name, is_current) VALUES
        ('entity-1', 'Contact', 'John Doe', 1),
        ('entity-2', 'Contact', 'Jane Smith', 0),
        ('entity-3', 'Company', 'Acme Corp', 1),
        ('entity-4', 'Company', 'Old Corp', 0);
    `);
  });

  afterEach(() => {
    db.close();
  });

  describe('Test 1: Literal Value Filtering', () => {
    it('should filter is_current with literal INTEGER 1', () => {
      const stmt = db.prepare(`
        SELECT * FROM entities
        WHERE is_current = 1
      `);

      const rows = stmt.all();

      expect(rows).toHaveLength(2);
      expect(rows.every((row: any) => row.is_current === 1)).toBe(true);
      expect(rows.map((row: any) => row.id)).toEqual(['entity-1', 'entity-3']);
    });

    it('should filter is_current with literal INTEGER 0', () => {
      const stmt = db.prepare(`
        SELECT * FROM entities
        WHERE is_current = 0
      `);

      const rows = stmt.all();

      expect(rows).toHaveLength(2);
      expect(rows.every((row: any) => row.is_current === 0)).toBe(true);
      expect(rows.map((row: any) => row.id)).toEqual(['entity-2', 'entity-4']);
    });
  });

  describe('Test 2: Parameter Binding with INTEGER', () => {
    it('should filter is_current with parameterized INTEGER 1', () => {
      const stmt = db.prepare(`
        SELECT * FROM entities
        WHERE is_current = ?
      `);

      const rows = stmt.all(1); // Pass INTEGER 1

      expect(rows).toHaveLength(2);
      expect(rows.every((row: any) => row.is_current === 1)).toBe(true);
      expect(rows.map((row: any) => row.id)).toEqual(['entity-1', 'entity-3']);
    });

    it('should filter is_current with parameterized INTEGER 0', () => {
      const stmt = db.prepare(`
        SELECT * FROM entities
        WHERE is_current = ?
      `);

      const rows = stmt.all(0); // Pass INTEGER 0

      expect(rows).toHaveLength(2);
      expect(rows.every((row: any) => row.is_current === 0)).toBe(true);
      expect(rows.map((row: any) => row.id)).toEqual(['entity-2', 'entity-4']);
    });
  });

  describe('Test 3: Parameter Binding with BOOLEAN', () => {
    it('should filter is_current with boolean true', () => {
      const stmt = db.prepare(`
        SELECT * FROM entities
        WHERE is_current = ?
      `);

      const rows = stmt.all(true); // Pass boolean true

      // This might fail if boolean true !== INTEGER 1
      expect(rows).toHaveLength(2);
      expect(rows.map((row: any) => row.id)).toEqual(['entity-1', 'entity-3']);
    });

    it('should filter is_current with boolean false', () => {
      const stmt = db.prepare(`
        SELECT * FROM entities
        WHERE is_current = ?
      `);

      const rows = stmt.all(false); // Pass boolean false

      // This might fail if boolean false !== INTEGER 0
      expect(rows).toHaveLength(2);
      expect(rows.map((row: any) => row.id)).toEqual(['entity-2', 'entity-4']);
    });

    it('should filter is_current with Boolean object', () => {
      const stmt = db.prepare(`
        SELECT * FROM entities
        WHERE is_current = ?
      `);

      const rows = stmt.all(Boolean(1)); // Pass Boolean object

      // This will likely fail
      expect(rows).toHaveLength(2);
    });
  });

  describe('Test 4: Combined Parameter Binding (Actual Use Case)', () => {
    it('should filter by id AND is_current with INTEGER', () => {
      const stmt = db.prepare(`
        SELECT * FROM entities
        WHERE id = ? AND is_current = ?
      `);

      const row = stmt.get('entity-1', 1); // INTEGER 1

      expect(row).toBeDefined();
      expect(row).toMatchObject({
        id: 'entity-1',
        name: 'John Doe',
        is_current: 1,
      });
    });

    it('should filter by id AND is_current with boolean', () => {
      const stmt = db.prepare(`
        SELECT * FROM entities
        WHERE id = ? AND is_current = ?
      `);

      const row = stmt.get('entity-1', true); // boolean true

      // If this works, then boolean is properly coerced
      expect(row).toBeDefined();
      expect(row).toMatchObject({
        id: 'entity-1',
        name: 'John Doe',
        is_current: 1,
      });
    });

    it('should return null for id AND is_current = 0', () => {
      const stmt = db.prepare(`
        SELECT * FROM entities
        WHERE id = ? AND is_current = ?
      `);

      const row = stmt.get('entity-2', 1); // entity-2 has is_current = 0

      expect(row).toBeNull(); // better-sqlite3 returns null when no match
    });
  });

  describe('Test 5: Current Workaround Pattern', () => {
    it('should demonstrate the current workaround behavior', () => {
      // CURRENT WORKAROUND: Query without is_current filter
      const stmtWorkaround = db.prepare(`
        SELECT * FROM entities
        WHERE id = ?
      `);

      const rowWorkaround = stmtWorkaround.get('entity-2') as any;

      // Then filter in application code
      const isValid = rowWorkaround && rowWorkaround.is_current === 1;

      expect(rowWorkaround).toBeDefined();
      expect(isValid).toBe(false); // entity-2 has is_current = 0
    });

    it('should demonstrate the recommended pattern', () => {
      // RECOMMENDED: Use INTEGER literal
      const stmtRecommended = db.prepare(`
        SELECT * FROM entities
        WHERE id = ? AND is_current = 1
      `);

      const row = stmtRecommended.get('entity-2');

      expect(row).toBeNull(); // Should be filtered by SQL (better-sqlite3 returns null)
    });

    it('should demonstrate parameterized pattern with INTEGER', () => {
      // RECOMMENDED: Use INTEGER parameter
      const stmtParam = db.prepare(`
        SELECT * FROM entities
        WHERE id = ? AND is_current = ?
      `);

      const row = stmtParam.get('entity-2', 1); // Pass 1, not true

      expect(row).toBeNull(); // Should be filtered by SQL (better-sqlite3 returns null)
    });
  });

  describe('Test 6: Type Coercion Edge Cases', () => {
    it('should test number 1 vs boolean true', () => {
      const stmt = db.prepare(`SELECT * FROM entities WHERE is_current = ?`);

      const rowsInt = stmt.all(1);
      const rowsBool = stmt.all(true);

      // These should be equivalent if SQLite coerces boolean → integer
      expect(rowsInt.length).toBe(rowsBool.length);
      expect(rowsInt.map((r: any) => r.id)).toEqual(
        rowsBool.map((r: any) => r.id)
      );
    });

    it('should test number 0 vs boolean false', () => {
      const stmt = db.prepare(`SELECT * FROM entities WHERE is_current = ?`);

      const rowsInt = stmt.all(0);
      const rowsBool = stmt.all(false);

      // These should be equivalent if SQLite coerces boolean → integer
      expect(rowsInt.length).toBe(rowsBool.length);
      expect(rowsInt.map((r: any) => r.id)).toEqual(
        rowsBool.map((r: any) => r.id)
      );
    });

    it('should test truthy/falsy values', () => {
      const stmt = db.prepare(`SELECT * FROM entities WHERE is_current = ?`);

      // Test various falsy values
      const rowsNull = stmt.all(null);
      const rowsUndefined = stmt.all(undefined);
      const rowsEmptyString = stmt.all('');

      // These might behave differently
      console.log('Null rows:', rowsNull.length);
      console.log('Undefined rows:', rowsUndefined.length);
      console.log('Empty string rows:', rowsEmptyString.length);
    });
  });

  describe('Test 7: Performance Comparison', () => {
    beforeEach(() => {
      // Insert more test data
      const insert = db.prepare(`
        INSERT INTO entities (id, type, name, is_current) VALUES (?, ?, ?, ?)
      `);

      for (let i = 5; i <= 1000; i++) {
        insert.run(
          `entity-${i}`,
          'Contact',
          `Contact ${i}`,
          i % 2 === 0 ? 1 : 0
        );
      }
    });

    it('should compare performance: literal vs parameterized', () => {
      const stmtLiteral = db.prepare(`
        SELECT * FROM entities WHERE is_current = 1
      `);

      const stmtParam = db.prepare(`
        SELECT * FROM entities WHERE is_current = ?
      `);

      const start1 = performance.now();
      const rows1 = stmtLiteral.all();
      const time1 = performance.now() - start1;

      const start2 = performance.now();
      const rows2 = stmtParam.all(1);
      const time2 = performance.now() - start2;

      expect(rows1.length).toBe(rows2.length);

      console.log(`Literal query: ${time1.toFixed(3)}ms`);
      console.log(`Parameterized query: ${time2.toFixed(3)}ms`);
    });

    it('should compare performance: SQL filter vs application filter', () => {
      const stmtSQL = db.prepare(`
        SELECT * FROM entities WHERE id LIKE ? AND is_current = 1
      `);

      const stmtApp = db.prepare(`
        SELECT * FROM entities WHERE id LIKE ?
      `);

      const pattern = 'entity-1%';

      // SQL filtering
      const start1 = performance.now();
      const rows1 = stmtSQL.all(pattern);
      const time1 = performance.now() - start1;

      // Application filtering
      const start2 = performance.now();
      const rows2All = stmtApp.all(pattern);
      const rows2 = rows2All.filter((r: any) => r.is_current === 1);
      const time2 = performance.now() - start2;

      // Performance comparison (SQL filter should be faster)
      console.log(
        `SQL filtering: ${rows1.length} rows in ${time1.toFixed(3)}ms`
      );
      console.log(
        `Application filtering: ${rows2.length} rows (from ${rows2All.length} total) in ${time2.toFixed(3)}ms`
      );
      console.log(
        `Performance difference: ${(((time2 - time1) / time1) * 100).toFixed(1)}%`
      );

      // Verify SQL filtering is faster or comparable
      expect(time1).toBeLessThanOrEqual(time2 * 1.5); // Allow 50% tolerance
    });
  });
});
