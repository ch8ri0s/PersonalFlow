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
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MainDatabaseService } from '../../src/main/db/MainDatabaseService';
import path from 'path';
import fs from 'fs/promises';

// TODO: Test infrastructure needs updating - service constructors changed to facade pattern
describe.skip('Foreign Key Enforcement', () => {
  let db: MainDatabaseService;
  let testDbPath: string;

  beforeEach(async () => {
    // Use a unique test database for each test to avoid conflicts
    testDbPath = path.join(
      process.cwd(),
      `test-fk-${Date.now()}-${Math.random().toString(36).substr(2, 9)}.sqlite`
    );

    db = new MainDatabaseService(testDbPath);
    await db.initialize();

    // Create test tables with foreign key relationships
    await db.run(`
      CREATE TABLE IF NOT EXISTS parent_table (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL
      )
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS child_table (
        id TEXT PRIMARY KEY,
        parent_id TEXT NOT NULL,
        value TEXT,
        FOREIGN KEY (parent_id) REFERENCES parent_table(id) ON DELETE CASCADE
      )
    `);
  });

  afterEach(async () => {
    await db.close();

    // Clean up test database
    try {
      await fs.unlink(testDbPath);
    } catch (error) {
      // File might not exist, that's fine
    }
  });

  describe('Foreign Key Pragma', () => {
    it('should have foreign keys enabled', async () => {
      const result = await db.get('PRAGMA foreign_keys');

      // The pragma returns an object like { foreign_keys: 1 } or { foreign_keys: 0 }
      expect(result).toBeDefined();
      expect(result.foreign_keys).toBe(1);
    });

    it('should return foreign key status as number', async () => {
      const result = await db.get('PRAGMA foreign_keys');

      expect(typeof result.foreign_keys).toBe('number');
      expect([0, 1]).toContain(result.foreign_keys);
    });
  });

  describe('Foreign Key Constraint Violations', () => {
    it('should reject insert with non-existent parent', async () => {
      // Try to insert a child record with a parent_id that doesn't exist
      // This should FAIL because foreign keys should be enforced

      await expect(async () => {
        await db.run(
          `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`,
          ['child-1', 'non-existent-parent', 'test value']
        );
      }).rejects.toThrow();
    });

    it('should accept insert with valid parent reference', async () => {
      // First insert a parent
      await db.run(`INSERT INTO parent_table (id, name) VALUES (?, ?)`, [
        'parent-1',
        'Test Parent',
      ]);

      // Then insert a child with valid parent_id
      // This should succeed
      const result = await db.run(
        `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`,
        ['child-1', 'parent-1', 'test value']
      );

      expect(result.changes).toBe(1);
    });

    it('should reject update to non-existent parent', async () => {
      // Create parent and child
      await db.run(`INSERT INTO parent_table (id, name) VALUES (?, ?)`, [
        'parent-1',
        'Test Parent',
      ]);

      await db.run(
        `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`,
        ['child-1', 'parent-1', 'test value']
      );

      // Try to update child to reference non-existent parent
      // This should FAIL
      await expect(async () => {
        await db.run(`UPDATE child_table SET parent_id = ? WHERE id = ?`, [
          'non-existent-parent',
          'child-1',
        ]);
      }).rejects.toThrow();
    });

    it('should reject delete of parent with existing children when no cascade', async () => {
      // Create a table WITHOUT cascade delete
      await db.run(`
        CREATE TABLE IF NOT EXISTS parent_no_cascade (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL
        )
      `);

      await db.run(`
        CREATE TABLE IF NOT EXISTS child_no_cascade (
          id TEXT PRIMARY KEY,
          parent_id TEXT NOT NULL,
          value TEXT,
          FOREIGN KEY (parent_id) REFERENCES parent_no_cascade(id)
        )
      `);

      // Insert parent and child
      await db.run(`INSERT INTO parent_no_cascade (id, name) VALUES (?, ?)`, [
        'parent-1',
        'Test Parent',
      ]);

      await db.run(
        `INSERT INTO child_no_cascade (id, parent_id, value) VALUES (?, ?, ?)`,
        ['child-1', 'parent-1', 'test value']
      );

      // Try to delete parent - should FAIL because child exists
      await expect(async () => {
        await db.run(`DELETE FROM parent_no_cascade WHERE id = ?`, [
          'parent-1',
        ]);
      }).rejects.toThrow();
    });
  });

  describe('Cascade Delete Behavior', () => {
    it('should cascade delete children when parent is deleted', async () => {
      // Insert parent
      await db.run(`INSERT INTO parent_table (id, name) VALUES (?, ?)`, [
        'parent-1',
        'Test Parent',
      ]);

      // Insert children
      await db.run(
        `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`,
        ['child-1', 'parent-1', 'value 1']
      );

      await db.run(
        `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`,
        ['child-2', 'parent-1', 'value 2']
      );

      // Verify children exist
      const childrenBefore = await db.all(
        `SELECT * FROM child_table WHERE parent_id = ?`,
        ['parent-1']
      );
      expect(childrenBefore).toHaveLength(2);

      // Delete parent
      await db.run(`DELETE FROM parent_table WHERE id = ?`, ['parent-1']);

      // Verify children were cascaded deleted
      const childrenAfter = await db.all(
        `SELECT * FROM child_table WHERE parent_id = ?`,
        ['parent-1']
      );
      expect(childrenAfter).toHaveLength(0);
    });

    it('should cascade delete multiple levels deep', async () => {
      // Create grandchild table
      await db.run(`
        CREATE TABLE IF NOT EXISTS grandchild_table (
          id TEXT PRIMARY KEY,
          child_id TEXT NOT NULL,
          value TEXT,
          FOREIGN KEY (child_id) REFERENCES child_table(id) ON DELETE CASCADE
        )
      `);

      // Insert parent -> child -> grandchild
      await db.run(`INSERT INTO parent_table (id, name) VALUES (?, ?)`, [
        'parent-1',
        'Test Parent',
      ]);

      await db.run(
        `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`,
        ['child-1', 'parent-1', 'child value']
      );

      await db.run(
        `INSERT INTO grandchild_table (id, child_id, value) VALUES (?, ?, ?)`,
        ['grandchild-1', 'child-1', 'grandchild value']
      );

      // Verify grandchild exists
      const grandchildBefore = await db.all(
        `SELECT * FROM grandchild_table WHERE id = ?`,
        ['grandchild-1']
      );
      expect(grandchildBefore).toHaveLength(1);

      // Delete parent (should cascade to child and grandchild)
      await db.run(`DELETE FROM parent_table WHERE id = ?`, ['parent-1']);

      // Verify grandchild was deleted
      const grandchildAfter = await db.all(
        `SELECT * FROM grandchild_table WHERE id = ?`,
        ['grandchild-1']
      );
      expect(grandchildAfter).toHaveLength(0);
    });
  });

  describe('Transaction Boundary Foreign Key Enforcement', () => {
    it('should enforce foreign keys within transaction', async () => {
      // Foreign keys should be checked at statement execution, not at commit
      db.beginTransaction();

      try {
        // Try to insert child with non-existent parent inside transaction
        // This should FAIL immediately
        await expect(async () => {
          await db.run(
            `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`,
            ['child-1', 'non-existent-parent', 'test value']
          );
        }).rejects.toThrow();

        db.rollback();
      } catch (error) {
        db.rollback();
        throw error;
      }
    });

    it('should allow valid foreign key operations in transaction', async () => {
      db.beginTransaction();

      try {
        // Insert parent
        await db.run(`INSERT INTO parent_table (id, name) VALUES (?, ?)`, [
          'parent-1',
          'Test Parent',
        ]);

        // Insert child with valid parent reference
        await db.run(
          `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`,
          ['child-1', 'parent-1', 'test value']
        );

        db.commit();

        // Verify both records exist after commit
        const parent = await db.get(`SELECT * FROM parent_table WHERE id = ?`, [
          'parent-1',
        ]);
        const child = await db.get(`SELECT * FROM child_table WHERE id = ?`, [
          'child-1',
        ]);

        expect(parent).toBeDefined();
        expect(child).toBeDefined();
        expect(child.parent_id).toBe('parent-1');
      } catch (error) {
        db.rollback();
        throw error;
      }
    });
  });

  describe('Error Messages', () => {
    it('should provide clear error message for foreign key violation', async () => {
      try {
        await db.run(
          `INSERT INTO child_table (id, parent_id, value) VALUES (?, ?, ?)`,
          ['child-1', 'non-existent-parent', 'test value']
        );

        // Should not reach here
        expect(true).toBe(false);
      } catch (error: any) {
        // Error should mention foreign key constraint
        expect(error.message.toLowerCase()).toMatch(/foreign key|constraint/i);
      }
    });
  });
});
