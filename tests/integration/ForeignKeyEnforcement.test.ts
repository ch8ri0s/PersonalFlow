/**
 * Foreign Key Enforcement Tests
 * Verifies that SQLite foreign key constraints are properly enabled and enforced
 *
 * This test suite ensures data integrity by testing:
 * 1. Foreign key constraints are enabled
 * 2. Invalid foreign key references are rejected
 * 3. Cascading deletes work correctly
 * 4. Foreign key violations throw appropriate errors
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
import Database from 'better-sqlite3';

describe('Foreign Key Enforcement', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Create test tables with foreign key relationships
    db.exec(`
      CREATE TABLE IF NOT EXISTS parent_table (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL
      )
    `);

    db.exec(`
      CREATE TABLE IF NOT EXISTS child_table (
        id TEXT PRIMARY KEY,
        parent_id TEXT NOT NULL,
        value TEXT,
        FOREIGN KEY (parent_id) REFERENCES parent_table(id) ON DELETE CASCADE
      )
    `);
  });

  afterEach(() => {
    db?.close();
  });

  describe('Foreign Key Pragma', () => {
    it('should have foreign keys enabled', () => {
      const result = db.pragma('foreign_keys', { simple: true });
      expect(result).toBe(1);
    });

    it('should return foreign key status as number', () => {
      const result = db.pragma('foreign_keys', { simple: true });
      expect(typeof result).toBe('number');
      expect([0, 1]).toContain(result);
    });
  });

  describe('Foreign Key Constraint Violations', () => {
    it('should reject insert with non-existent parent', () => {
      expect(() => {
        db.prepare(
          `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`
        ).run('child-1', 'non-existent-parent', 'test value');
      }).toThrow();
    });

    it('should accept insert with valid parent reference', () => {
      db.prepare(`INSERT INTO parent_table (id, name) VALUES (?, ?)`).run(
        'parent-1',
        'Test Parent'
      );

      const result = db
        .prepare(
          `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`
        )
        .run('child-1', 'parent-1', 'test value');

      expect(result.changes).toBe(1);
    });

    it('should reject update to non-existent parent', () => {
      db.prepare(`INSERT INTO parent_table (id, name) VALUES (?, ?)`).run(
        'parent-1',
        'Test Parent'
      );

      db.prepare(
        `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`
      ).run('child-1', 'parent-1', 'test value');

      expect(() => {
        db.prepare(`UPDATE child_table SET parent_id = ? WHERE id = ?`).run(
          'non-existent-parent',
          'child-1'
        );
      }).toThrow();
    });

    it('should reject delete of parent with existing children when no cascade', () => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS parent_no_cascade (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL
        )
      `);

      db.exec(`
        CREATE TABLE IF NOT EXISTS child_no_cascade (
          id TEXT PRIMARY KEY,
          parent_id TEXT NOT NULL,
          value TEXT,
          FOREIGN KEY (parent_id) REFERENCES parent_no_cascade(id)
        )
      `);

      db.prepare(
        `INSERT INTO parent_no_cascade (id, name) VALUES (?, ?)`
      ).run('parent-1', 'Test Parent');

      db.prepare(
        `INSERT INTO child_no_cascade (id, parent_id, value) VALUES (?, ?, ?)`
      ).run('child-1', 'parent-1', 'test value');

      expect(() => {
        db.prepare(`DELETE FROM parent_no_cascade WHERE id = ?`).run(
          'parent-1'
        );
      }).toThrow();
    });
  });

  describe('Cascade Delete Behavior', () => {
    it('should cascade delete children when parent is deleted', () => {
      db.prepare(`INSERT INTO parent_table (id, name) VALUES (?, ?)`).run(
        'parent-1',
        'Test Parent'
      );

      db.prepare(
        `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`
      ).run('child-1', 'parent-1', 'value 1');

      db.prepare(
        `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`
      ).run('child-2', 'parent-1', 'value 2');

      const childrenBefore = db
        .prepare(`SELECT * FROM child_table WHERE parent_id = ?`)
        .all('parent-1');
      expect(childrenBefore).toHaveLength(2);

      db.prepare(`DELETE FROM parent_table WHERE id = ?`).run('parent-1');

      const childrenAfter = db
        .prepare(`SELECT * FROM child_table WHERE parent_id = ?`)
        .all('parent-1');
      expect(childrenAfter).toHaveLength(0);
    });

    it('should cascade delete multiple levels deep', () => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS grandchild_table (
          id TEXT PRIMARY KEY,
          child_id TEXT NOT NULL,
          value TEXT,
          FOREIGN KEY (child_id) REFERENCES child_table(id) ON DELETE CASCADE
        )
      `);

      db.prepare(`INSERT INTO parent_table (id, name) VALUES (?, ?)`).run(
        'parent-1',
        'Test Parent'
      );

      db.prepare(
        `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`
      ).run('child-1', 'parent-1', 'child value');

      db.prepare(
        `INSERT INTO grandchild_table (id, child_id, value) VALUES (?, ?, ?)`
      ).run('grandchild-1', 'child-1', 'grandchild value');

      const grandchildBefore = db
        .prepare(`SELECT * FROM grandchild_table WHERE id = ?`)
        .all('grandchild-1');
      expect(grandchildBefore).toHaveLength(1);

      db.prepare(`DELETE FROM parent_table WHERE id = ?`).run('parent-1');

      const grandchildAfter = db
        .prepare(`SELECT * FROM grandchild_table WHERE id = ?`)
        .all('grandchild-1');
      expect(grandchildAfter).toHaveLength(0);
    });
  });

  describe('Transaction Boundary Foreign Key Enforcement', () => {
    it('should enforce foreign keys within transaction', () => {
      const trx = db.transaction(() => {
        expect(() => {
          db.prepare(
            `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`
          ).run('child-1', 'non-existent-parent', 'test value');
        }).toThrow();
      });

      trx();
    });

    it('should allow valid foreign key operations in transaction', () => {
      const trx = db.transaction(() => {
        db.prepare(`INSERT INTO parent_table (id, name) VALUES (?, ?)`).run(
          'parent-1',
          'Test Parent'
        );

        db.prepare(
          `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`
        ).run('child-1', 'parent-1', 'test value');
      });

      trx();

      const parent = db
        .prepare(`SELECT * FROM parent_table WHERE id = ?`)
        .get('parent-1');
      const child = db
        .prepare(`SELECT * FROM child_table WHERE id = ?`)
        .get('child-1') as any;

      expect(parent).toBeDefined();
      expect(child).toBeDefined();
      expect(child.parent_id).toBe('parent-1');
    });
  });

  describe('Error Messages', () => {
    it('should provide clear error message for foreign key violation', () => {
      try {
        db.prepare(
          `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`
        ).run('child-1', 'non-existent-parent', 'test value');

        // Should not reach here
        expect(true).toBe(false);
      } catch (error: any) {
        expect(error.message.toLowerCase()).toMatch(/foreign key|constraint/i);
      }
    });
  });
});
