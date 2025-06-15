import { jest } from '@jest/globals';

// Ensure we use REAL better-sqlite3 for integration tests, not mocks
jest.unmock('better-sqlite3');

import fs from 'fs';
import path from 'path';
import os from 'os';
import TestDatabaseService from '../utils/TestDatabaseService';

describe('DatabaseService Integration Tests', () => {
  let dbService: TestDatabaseService;
  let tempDbPath: string;

  beforeEach(async () => {
    // Use temporary file for each test so we can test file operations
    tempDbPath = path.join(os.tmpdir(), `test-db-${Date.now()}.sqlite`);
    dbService = new TestDatabaseService(tempDbPath);
    await dbService.initialize();
  });

  afterEach(async () => {
    // Clean up after each test
    if (dbService && dbService.isConnected()) {
      await dbService.shutdown();
    }
    // Clean up temp file
    if (fs.existsSync(tempDbPath)) {
      fs.unlinkSync(tempDbPath);
    }
  });

  describe('Initialization and Connection', () => {
    test('should initialize successfully with real database', async () => {
      expect(dbService.isConnected()).toBe(true);
      expect(fs.existsSync(tempDbPath)).toBe(true);
    });

    test('should handle database file creation', async () => {
      const newDbPath = path.join(os.tmpdir(), 'new-test.db');
      const newDbService = new TestDatabaseService(newDbPath);
      
      await newDbService.initialize();
      
      expect(newDbService.isConnected()).toBe(true);
      expect(fs.existsSync(newDbPath)).toBe(true);
      
      await newDbService.shutdown();
      fs.unlinkSync(newDbPath);
    });

    test('should connect to existing database file', async () => {
      // Close current connection
      await dbService.shutdown();
      
      // Verify file still exists
      expect(fs.existsSync(tempDbPath)).toBe(true);
      
      // Reconnect to same database
      const reconnectedService = new TestDatabaseService(tempDbPath);
      await reconnectedService.initialize();
      
      expect(reconnectedService.isConnected()).toBe(true);
      
      await reconnectedService.shutdown();
    });
  });

  describe('Basic Database Operations', () => {
    test('should execute CREATE TABLE and INSERT statements', async () => {
      // Create a test table
      await dbService.dbExec(`
        CREATE TABLE test_users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT UNIQUE,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Insert test data
      const insertResult = await dbService.dbRun(
        'INSERT INTO test_users (name, email) VALUES (?, ?)',
        ['John Doe', 'john@example.com']
      );

      expect(insertResult.changes).toBe(1);
      expect(insertResult.lastID).toBeDefined();
      expect(typeof insertResult.lastID).toBe('number');
    });

    test('should fetch single record with dbGet', async () => {
      // Setup test table and data
      await dbService.dbExec(`
        CREATE TABLE test_contacts (
          id INTEGER PRIMARY KEY,
          first_name TEXT,
          last_name TEXT,
          email TEXT
        )
      `);

      await dbService.dbRun(
        'INSERT INTO test_contacts (first_name, last_name, email) VALUES (?, ?, ?)',
        ['Jane', 'Smith', 'jane@example.com']
      );

      // Fetch the record
      const contact = await dbService.dbGet(
        'SELECT * FROM test_contacts WHERE email = ?',
        ['jane@example.com']
      );

      expect(contact).toBeDefined();
      expect(contact.first_name).toBe('Jane');
      expect(contact.last_name).toBe('Smith');
      expect(contact.email).toBe('jane@example.com');
    });

    test('should fetch multiple records with dbAll', async () => {
      // Setup test table
      await dbService.dbExec(`
        CREATE TABLE test_items (
          id INTEGER PRIMARY KEY,
          category TEXT,
          name TEXT
        )
      `);

      // Insert multiple records
      const categories = ['work', 'personal', 'work', 'hobby'];
      for (let i = 0; i < categories.length; i++) {
        await dbService.dbRun(
          'INSERT INTO test_items (category, name) VALUES (?, ?)',
          [categories[i], `Item ${i + 1}`]
        );
      }

      // Fetch all records
      const allItems = await dbService.dbAll('SELECT * FROM test_items ORDER BY id');
      expect(allItems).toHaveLength(4);

      // Fetch filtered records
      const workItems = await dbService.dbAll(
        'SELECT * FROM test_items WHERE category = ? ORDER BY id',
        ['work']
      );
      expect(workItems).toHaveLength(2);
      expect(workItems[0].category).toBe('work');
    });

    test('should handle UPDATE operations correctly', async () => {
      // Setup
      await dbService.dbExec(`
        CREATE TABLE test_products (
          id INTEGER PRIMARY KEY,
          name TEXT,
          price DECIMAL(10,2),
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      const insertResult = await dbService.dbRun(
        'INSERT INTO test_products (name, price) VALUES (?, ?)',
        ['Widget', 19.99]
      );

      const productId = insertResult.lastID;

      // Update the product
      const updateResult = await dbService.dbRun(
        'UPDATE test_products SET price = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [24.99, productId]
      );

      expect(updateResult.changes).toBe(1);

      // Verify the update
      const updatedProduct = await dbService.dbGet(
        'SELECT * FROM test_products WHERE id = ?',
        [productId]
      );

      expect(updatedProduct.price).toBe(24.99);
      expect(updatedProduct.name).toBe('Widget');
    });

    test('should handle DELETE operations correctly', async () => {
      // Setup
      await dbService.dbExec(`
        CREATE TABLE test_logs (
          id INTEGER PRIMARY KEY,
          message TEXT,
          level TEXT
        )
      `);

      // Insert test data
      await dbService.dbRun('INSERT INTO test_logs (message, level) VALUES (?, ?)', ['Info message', 'INFO']);
      await dbService.dbRun('INSERT INTO test_logs (message, level) VALUES (?, ?)', ['Error message', 'ERROR']);
      await dbService.dbRun('INSERT INTO test_logs (message, level) VALUES (?, ?)', ['Debug message', 'DEBUG']);

      // Delete specific records
      const deleteResult = await dbService.dbRun(
        'DELETE FROM test_logs WHERE level = ?',
        ['DEBUG']
      );

      expect(deleteResult.changes).toBe(1);

      // Verify deletion
      const remainingLogs = await dbService.dbAll('SELECT * FROM test_logs');
      expect(remainingLogs).toHaveLength(2);
      expect(remainingLogs.every(log => log.level !== 'DEBUG')).toBe(true);
    });
  });

  describe('Transaction Management', () => {
    beforeEach(async () => {
      await dbService.dbExec(`
        CREATE TABLE test_accounts (
          id INTEGER PRIMARY KEY,
          name TEXT,
          balance DECIMAL(10,2)
        )
      `);

      // Insert initial test data
      await dbService.dbRun('INSERT INTO test_accounts (name, balance) VALUES (?, ?)', ['Account A', 100.00]);
      await dbService.dbRun('INSERT INTO test_accounts (name, balance) VALUES (?, ?)', ['Account B', 50.00]);
    });

    test('should commit successful transactions', async () => {
      await dbService.beginTransaction();

      try {
        // Transfer money between accounts
        await dbService.dbRun('UPDATE test_accounts SET balance = balance - 25 WHERE name = ?', ['Account A']);
        await dbService.dbRun('UPDATE test_accounts SET balance = balance + 25 WHERE name = ?', ['Account B']);

        await dbService.commitTransaction();

        // Verify the transaction was committed
        const accountA = await dbService.dbGet('SELECT balance FROM test_accounts WHERE name = ?', ['Account A']);
        const accountB = await dbService.dbGet('SELECT balance FROM test_accounts WHERE name = ?', ['Account B']);

        expect(accountA.balance).toBe(75.00);
        expect(accountB.balance).toBe(75.00);
      } catch (error) {
        await dbService.rollbackTransaction();
        throw error;
      }
    });

    test('should rollback failed transactions', async () => {
      await dbService.beginTransaction();

      try {
        // Valid operation
        await dbService.dbRun('UPDATE test_accounts SET balance = balance - 25 WHERE name = ?', ['Account A']);

        // Invalid operation (this should fail if we have constraints)
        await dbService.dbRun('UPDATE test_accounts SET balance = ? WHERE name = ?', ['invalid_balance', 'Account B']);

        await dbService.commitTransaction();
      } catch (error) {
        await dbService.rollbackTransaction();

        // Verify the rollback - Account A should still have original balance
        const accountA = await dbService.dbGet('SELECT balance FROM test_accounts WHERE name = ?', ['Account A']);
        expect(accountA.balance).toBe(100.00);
      }
    });

    test('should handle nested transactions correctly', async () => {
      // Start outer transaction
      await dbService.beginTransaction();

      await dbService.dbRun('UPDATE test_accounts SET balance = balance - 10 WHERE name = ?', ['Account A']);

      // SQLite doesn't support true nested transactions
      // The implementation should either:
      // 1. Use savepoints for nested transactions, or
      // 2. Throw an error for nested transactions
      try {
        // Attempt nested transaction - this should either work with savepoints or throw
        await dbService.beginTransaction();
        await dbService.dbRun('UPDATE test_accounts SET balance = balance + 5 WHERE name = ?', ['Account B']);

        // If we get here, the implementation supports nested transactions (via savepoints)
        await dbService.commitTransaction(); // Commit nested
        await dbService.commitTransaction(); // Commit outer

        // Verify both operations were applied
        const accountA = await dbService.dbGet('SELECT balance FROM test_accounts WHERE name = ?', ['Account A']);
        const accountB = await dbService.dbGet('SELECT balance FROM test_accounts WHERE name = ?', ['Account B']);

        expect(accountA.balance).toBe(90.00);
        expect(accountB.balance).toBe(55.00);
      } catch (error) {
        // If nested transactions aren't supported, that's also valid behavior
        // Just commit the outer transaction and verify the first operation
        try {
          await dbService.commitTransaction();
        } catch (commitError) {
          // If commit also fails, rollback
          await dbService.rollbackTransaction();
        }

        const accountA = await dbService.dbGet('SELECT balance FROM test_accounts WHERE name = ?', ['Account A']);
        // Account A should either be updated (if commit worked) or unchanged (if rollback)
        expect([90.00, 100.00]).toContain(accountA.balance);
        
        // The error should be about nested transactions
        expect(error.message).toMatch(/transaction/i);
      }
    });
  });

  describe('Error Handling', () => {
    test('should handle SQL syntax errors gracefully', async () => {
      await expect(
        dbService.dbRun('INVALID SQL STATEMENT')
      ).rejects.toThrow();
    });

    test('should handle constraint violations', async () => {
      await dbService.dbExec(`
        CREATE TABLE test_unique (
          id INTEGER PRIMARY KEY,
          email TEXT UNIQUE NOT NULL
        )
      `);

      // First insert should succeed
      await dbService.dbRun('INSERT INTO test_unique (email) VALUES (?)', ['test@example.com']);

      // Second insert with same email should fail
      await expect(
        dbService.dbRun('INSERT INTO test_unique (email) VALUES (?)', ['test@example.com'])
      ).rejects.toThrow();
    });

    test('should handle foreign key constraint violations', async () => {
      await dbService.dbExec('PRAGMA foreign_keys = ON');
      
      await dbService.dbExec(`
        CREATE TABLE test_parents (
          id INTEGER PRIMARY KEY,
          name TEXT
        )
      `);

      await dbService.dbExec(`
        CREATE TABLE test_children (
          id INTEGER PRIMARY KEY,
          parent_id INTEGER,
          name TEXT,
          FOREIGN KEY (parent_id) REFERENCES test_parents(id)
        )
      `);

      // Insert with non-existent parent should fail
      await expect(
        dbService.dbRun('INSERT INTO test_children (parent_id, name) VALUES (?, ?)', [999, 'Child'])
      ).rejects.toThrow();
    });

    test('should handle concurrent access gracefully', async () => {
      // Create another database connection to simulate concurrent access
      const tempDbPath2 = path.join(os.tmpdir(), 'concurrent-test.db');
      const dbService2 = new TestDatabaseService(tempDbPath2);
      await dbService2.initialize();

      try {
        await dbService.dbExec(`
          CREATE TABLE test_concurrent (
            id INTEGER PRIMARY KEY,
            counter INTEGER DEFAULT 0
          )
        `);

        await dbService2.dbExec(`
          CREATE TABLE test_concurrent (
            id INTEGER PRIMARY KEY,
            counter INTEGER DEFAULT 0
          )
        `);

        // Both connections should be able to operate independently
        await dbService.dbRun('INSERT INTO test_concurrent (counter) VALUES (?)', [1]);
        await dbService2.dbRun('INSERT INTO test_concurrent (counter) VALUES (?)', [2]);

        const result1 = await dbService.dbGet('SELECT counter FROM test_concurrent');
        const result2 = await dbService2.dbGet('SELECT counter FROM test_concurrent');

        expect(result1.counter).toBe(1);
        expect(result2.counter).toBe(2);
      } finally {
        await dbService2.shutdown();
        if (fs.existsSync(tempDbPath2)) {
          fs.unlinkSync(tempDbPath2);
        }
      }
    });
  });

  describe('Data Types and Encoding', () => {
    beforeEach(async () => {
      await dbService.dbExec(`
        CREATE TABLE test_data_types (
          id INTEGER PRIMARY KEY,
          text_field TEXT,
          integer_field INTEGER,
          real_field REAL,
          blob_field BLOB,
          json_field TEXT,
          datetime_field DATETIME
        )
      `);
    });

    test('should handle various data types correctly', async () => {
      const testData = {
        text_field: 'Hello, World! 🌍',
        integer_field: 42,
        real_field: 3.14159,
        blob_field: Buffer.from('binary data'),
        json_field: JSON.stringify({ key: 'value', array: [1, 2, 3] }),
        datetime_field: new Date().toISOString(),
      };

      await dbService.dbRun(
        `INSERT INTO test_data_types 
         (text_field, integer_field, real_field, blob_field, json_field, datetime_field) 
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          testData.text_field,
          testData.integer_field,
          testData.real_field,
          testData.blob_field,
          testData.json_field,
          testData.datetime_field,
        ]
      );

      const retrieved = await dbService.dbGet('SELECT * FROM test_data_types WHERE id = 1');

      expect(retrieved.text_field).toBe(testData.text_field);
      expect(retrieved.integer_field).toBe(testData.integer_field);
      expect(retrieved.real_field).toBeCloseTo(testData.real_field, 5);
      expect(retrieved.json_field).toBe(testData.json_field);
      expect(retrieved.datetime_field).toBe(testData.datetime_field);
    });

    test('should handle NULL values correctly', async () => {
      await dbService.dbRun(
        'INSERT INTO test_data_types (text_field, integer_field) VALUES (?, ?)',
        ['Some text', null]
      );

      const result = await dbService.dbGet('SELECT * FROM test_data_types WHERE text_field = ?', ['Some text']);

      expect(result.text_field).toBe('Some text');
      expect(result.integer_field).toBeNull();
      expect(result.real_field).toBeNull();
    });

    test('should handle Unicode characters correctly', async () => {
      const unicodeText = '你好世界 🚀 Emoji test ñáéíóú àèùò äöüß';

      await dbService.dbRun(
        'INSERT INTO test_data_types (text_field) VALUES (?)',
        [unicodeText]
      );

      const result = await dbService.dbGet('SELECT text_field FROM test_data_types WHERE id = 1');

      expect(result.text_field).toBe(unicodeText);
    });
  });

  describe('Performance and Optimization', () => {
    test('should handle large datasets efficiently', async () => {
      await dbService.dbExec(`
        CREATE TABLE test_performance (
          id INTEGER PRIMARY KEY,
          data TEXT,
          value INTEGER
        )
      `);

      const startTime = Date.now();
      
      // Insert 1000 records
      await dbService.beginTransaction();
      try {
        for (let i = 0; i < 1000; i++) {
          await dbService.dbRun(
            'INSERT INTO test_performance (data, value) VALUES (?, ?)',
            [`Record ${i}`, i]
          );
        }
        await dbService.commitTransaction();
      } catch (error) {
        await dbService.rollbackTransaction();
        throw error;
      }

      const insertTime = Date.now() - startTime;

      // Query the data
      const queryStart = Date.now();
      const results = await dbService.dbAll('SELECT COUNT(*) as count FROM test_performance');
      const queryTime = Date.now() - queryStart;

      expect(results[0].count).toBe(1000);
      expect(insertTime).toBeLessThan(5000); // Should complete in less than 5 seconds
      expect(queryTime).toBeLessThan(100); // Query should be very fast
    });

    test('should handle prepared statements efficiently', async () => {
      await dbService.dbExec(`
        CREATE TABLE test_prepared (
          id INTEGER PRIMARY KEY,
          name TEXT
        )
      `);

      const startTime = Date.now();

      // Use the same query pattern multiple times (should benefit from statement caching)
      for (let i = 0; i < 100; i++) {
        await dbService.dbRun('INSERT INTO test_prepared (name) VALUES (?)', [`Name ${i}`]);
      }

      const executionTime = Date.now() - startTime;

      const count = await dbService.dbGet('SELECT COUNT(*) as count FROM test_prepared');
      expect(count.count).toBe(100);
      expect(executionTime).toBeLessThan(2000); // Should be efficient with statement reuse
    });
  });

  describe('Database Maintenance', () => {
    test('should provide database statistics', async () => {
      // Create some test data
      await dbService.dbExec(`
        CREATE TABLE test_stats (
          id INTEGER PRIMARY KEY,
          data TEXT
        )
      `);

      await dbService.dbRun('INSERT INTO test_stats (data) VALUES (?)', ['test data']);

      const stats = await dbService.getDatabaseStats();

      expect(stats).toBeDefined();
      expect(typeof stats.page_count).toBe('number');
      expect(typeof stats.page_size).toBe('number');
      expect(stats.page_count).toBeGreaterThan(0);
    });

    test('should check database integrity', async () => {
      const integrityCheck = await dbService.checkIntegrity();

      expect(typeof integrityCheck).toBe('boolean');
      expect(integrityCheck).toBe(true); // New database should be intact
    });

    test('should handle database vacuum operation', async () => {
      // Create and delete some data to create space that can be vacuumed
      await dbService.dbExec(`
        CREATE TABLE test_vacuum (
          id INTEGER PRIMARY KEY,
          large_data TEXT
        )
      `);

      // Insert some data
      for (let i = 0; i < 10; i++) {
        await dbService.dbRun(
          'INSERT INTO test_vacuum (large_data) VALUES (?)',
          ['x'.repeat(1000)] // 1KB of data per row
        );
      }

      // Delete half the data
      await dbService.dbRun('DELETE FROM test_vacuum WHERE id % 2 = 0');

      // Vacuum should not throw
      await expect(dbService.vacuum()).resolves.not.toThrow();
    });
  });
});
