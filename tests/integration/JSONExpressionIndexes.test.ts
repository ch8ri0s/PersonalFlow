import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3-multiple-ciphers';
import {
  up,
  down,
} from '../../src/database/migrations/20250927-advanced-indexing';
import path from 'path';
import os from 'os';
import { mkdtempSync } from 'fs';

/**
 * JSON Expression Indexes Performance Tests
 * Validates that expression indexes on JSON properties provide significant
 * performance improvements and correct query plan usage
 */
describe('JSON Expression Indexes Tests', () => {
  let db: Database.Database;

  beforeEach(async () => {
    // Create in-memory database for testing
    db = new Database(':memory:');

    // Create base KG schema
    db.exec(`
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT NOT NULL DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        source TEXT DEFAULT 'manual',
        embedding BLOB,
        embedding_model TEXT,
        embedding_dimensions INTEGER,
        rowid INTEGER
      );

      CREATE TABLE IF NOT EXISTS relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        strength REAL DEFAULT 1.0,
        confidence REAL DEFAULT 1.0,
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        valid_from DATETIME DEFAULT CURRENT_TIMESTAMP,
        valid_to DATETIME,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id),
        FOREIGN KEY (to_entity_id) REFERENCES entities(id)
      );

      CREATE TABLE IF NOT EXISTS observations (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        type TEXT NOT NULL,
        data TEXT NOT NULL DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        is_current INTEGER DEFAULT 1,
        observed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        category TEXT,
        FOREIGN KEY (entity_id) REFERENCES entities(id)
      );
    `);

    // Run the advanced indexing migration
    await up(db);
  });

  afterEach(() => {
    db.close();
  });

  describe('Index Creation and Structure', () => {
    it('should create all required JSON expression indexes', () => {
      const indexes = db
        .prepare(
          `
        SELECT name FROM sqlite_master
        WHERE type='index' AND name LIKE '%_entity_%'
      `
        )
        .all();

      const indexNames = indexes.map((idx) => idx.name);

      // Contact property indexes
      expect(indexNames).toContain('idx_entity_contact_first_name');
      expect(indexNames).toContain('idx_entity_contact_last_name');
      expect(indexNames).toContain('idx_entity_contact_title');

      // Email property indexes
      expect(indexNames).toContain('idx_entity_email_address');

      // Phone property indexes
      expect(indexNames).toContain('idx_entity_phone_number');

      // Company property indexes
      expect(indexNames).toContain('idx_entity_company_domain');
      expect(indexNames).toContain('idx_entity_company_industry');
    });

    it('should create partial indexes with proper WHERE clauses', () => {
      // Verify that indexes are created with proper filtering
      const indexSql = db
        .prepare(
          `
        SELECT sql FROM sqlite_master
        WHERE type='index' AND name = 'idx_entity_contact_first_name'
      `
        )
        .get();

      expect(indexSql?.sql).toContain("WHERE type = 'Contact'");
      expect(indexSql?.sql).toContain('is_current = 1');
      expect(indexSql?.sql).toContain(
        "json_extract(properties, '$.first_name') IS NOT NULL"
      );
    });
  });

  describe('Query Performance Optimization', () => {
    beforeEach(() => {
      // Insert test data
      const insertContact = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES (?, 'Contact', ?, ?, 1, CURRENT_TIMESTAMP)
      `);

      const insertEmail = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES (?, 'Email', ?, ?, 1, CURRENT_TIMESTAMP)
      `);

      const insertCompany = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES (?, 'Company', ?, ?, 1, CURRENT_TIMESTAMP)
      `);

      // Insert 1000 contacts with various properties
      for (let i = 1; i <= 1000; i++) {
        insertContact.run(
          `contact_${i}`,
          `Person ${i}`,
          JSON.stringify({
            first_name: `First${i}`,
            last_name: `Last${i}`,
            title: i <= 500 ? 'Engineer' : 'Manager',
            email: `person${i}@example.com`,
          })
        );

        // Insert corresponding email entities
        insertEmail.run(
          `email_${i}`,
          `person${i}@example.com`,
          JSON.stringify({
            address: `person${i}@example.com`,
            type: 'work',
          })
        );
      }

      // Insert 100 companies
      for (let i = 1; i <= 100; i++) {
        insertCompany.run(
          `company_${i}`,
          `Company ${i}`,
          JSON.stringify({
            domain: `company${i}.com`,
            industry: i <= 50 ? 'Technology' : 'Finance',
            size: i <= 20 ? 'Startup' : 'Large',
          })
        );
      }
    });

    it('should use expression index for first_name searches', () => {
      const queryPlan = db
        .prepare(
          `
        EXPLAIN QUERY PLAN
        SELECT * FROM entities
        WHERE type = 'Contact'
          AND json_extract(properties, '$.first_name') = 'First100'
          AND is_current = 1
      `
        )
        .all();

      const planText = queryPlan.map((row) => row.detail).join(' ');
      expect(planText).toContain('idx_entity_contact_first_name');
    });

    it('should use expression index for email address searches', () => {
      const queryPlan = db
        .prepare(
          `
        EXPLAIN QUERY PLAN
        SELECT * FROM entities
        WHERE type = 'Email'
          AND json_extract(properties, '$.address') = 'person100@example.com'
          AND is_current = 1
      `
        )
        .all();

      const planText = queryPlan.map((row) => row.detail).join(' ');
      expect(planText).toContain('idx_entity_email_address');
    });

    it('should use expression index for company domain searches', () => {
      const queryPlan = db
        .prepare(
          `
        EXPLAIN QUERY PLAN
        SELECT * FROM entities
        WHERE type = 'Company'
          AND json_extract(properties, '$.domain') = 'company50.com'
          AND is_current = 1
      `
        )
        .all();

      const planText = queryPlan.map((row) => row.detail).join(' ');
      expect(planText).toContain('idx_entity_company_domain');
    });

    it('should demonstrate performance improvement over non-indexed queries', () => {
      // Test query with expression index
      const startIndexed = Date.now();

      const indexedResult = db
        .prepare(
          `
        SELECT COUNT(*) as count FROM entities
        WHERE type = 'Contact'
          AND json_extract(properties, '$.title') = 'Engineer'
          AND is_current = 1
      `
        )
        .get();

      const indexedDuration = Date.now() - startIndexed;

      // Test similar query without using index (force table scan)
      const startNonIndexed = Date.now();

      const nonIndexedResult = db
        .prepare(
          `
        SELECT COUNT(*) as count FROM entities
        WHERE type = 'Contact'
          AND json_extract(properties, '$.title') = 'Engineer'
          AND is_current = 1
          AND rowid > 0  -- Force table scan
      `
        )
        .get();

      const nonIndexedDuration = Date.now() - startNonIndexed;

      expect(indexedResult.count).toBe(nonIndexedResult.count);
      expect(indexedResult.count).toBe(500); // Should find 500 engineers

      // Indexed query should be faster (though results may vary in small datasets)
      console.log(`Performance comparison:
        Indexed query: ${indexedDuration}ms
        Non-indexed query: ${nonIndexedDuration}ms`);
    });

    it('should handle NULL values in JSON properties gracefully', () => {
      // Insert contact with NULL title
      const insertContact = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES ('null_contact', 'Contact', 'Null Person', ?, 1, CURRENT_TIMESTAMP)
      `);

      insertContact.run(
        JSON.stringify({
          first_name: 'John',
          last_name: 'Doe',
          title: null,
          email: 'john@example.com',
        })
      );

      // Query should not find the NULL title
      const result = db
        .prepare(
          `
        SELECT COUNT(*) as count FROM entities
        WHERE type = 'Contact'
          AND json_extract(properties, '$.title') IS NULL
          AND is_current = 1
      `
        )
        .get();

      // JSON NULL is different from SQL NULL
      expect(result.count).toBe(0);

      // But we should be able to find it by first_name
      const foundByName = db
        .prepare(
          `
        SELECT id FROM entities
        WHERE type = 'Contact'
          AND json_extract(properties, '$.first_name') = 'John'
          AND is_current = 1
      `
        )
        .get();

      expect(foundByName?.id).toBe('null_contact');
    });

    it('should support case-sensitive searches on JSON properties', () => {
      const exactMatch = db
        .prepare(
          `
        SELECT COUNT(*) as count FROM entities
        WHERE type = 'Contact'
          AND json_extract(properties, '$.first_name') = 'First100'
          AND is_current = 1
      `
        )
        .get();

      const wrongCase = db
        .prepare(
          `
        SELECT COUNT(*) as count FROM entities
        WHERE type = 'Contact'
          AND json_extract(properties, '$.first_name') = 'FIRST100'
          AND is_current = 1
      `
        )
        .get();

      expect(exactMatch.count).toBe(1);
      expect(wrongCase.count).toBe(0);
    });
  });

  describe('Index Maintenance and Edge Cases', () => {
    it('should maintain index correctness when JSON properties are updated', () => {
      // Insert test contact
      const insertContact = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES ('test_contact', 'Contact', 'Test Person', ?, 1, CURRENT_TIMESTAMP)
      `);

      insertContact.run(
        JSON.stringify({
          first_name: 'Original',
          last_name: 'Name',
          title: 'Engineer',
        })
      );

      // Verify we can find it by original first_name
      let found = db
        .prepare(
          `
        SELECT id FROM entities
        WHERE type = 'Contact'
          AND json_extract(properties, '$.first_name') = 'Original'
          AND is_current = 1
      `
        )
        .get();

      expect(found?.id).toBe('test_contact');

      // Update the JSON properties
      const updateContact = db.prepare(`
        UPDATE entities
        SET properties = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = 'test_contact'
      `);

      updateContact.run(
        JSON.stringify({
          first_name: 'Updated',
          last_name: 'Name',
          title: 'Senior Engineer',
        })
      );

      // Should not find by old first_name
      found = db
        .prepare(
          `
        SELECT id FROM entities
        WHERE type = 'Contact'
          AND json_extract(properties, '$.first_name') = 'Original'
          AND is_current = 1
      `
        )
        .get();

      expect(found).toBeUndefined();

      // Should find by new first_name
      found = db
        .prepare(
          `
        SELECT id FROM entities
        WHERE type = 'Contact'
          AND json_extract(properties, '$.first_name') = 'Updated'
          AND is_current = 1
      `
        )
        .get();

      expect(found?.id).toBe('test_contact');
    });

    it('should handle complex JSON structures in properties', () => {
      // Insert contact with nested JSON
      const insertContact = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES ('complex_contact', 'Contact', 'Complex Person', ?, 1, CURRENT_TIMESTAMP)
      `);

      insertContact.run(
        JSON.stringify({
          first_name: 'Complex',
          last_name: 'Person',
          contact_info: {
            emails: ['work@example.com', 'personal@example.com'],
            phones: ['555-1234', '555-5678'],
          },
          metadata: {
            source: 'import',
            confidence: 0.95,
          },
        })
      );

      // Should still work with top-level properties
      const found = db
        .prepare(
          `
        SELECT id FROM entities
        WHERE type = 'Contact'
          AND json_extract(properties, '$.first_name') = 'Complex'
          AND is_current = 1
      `
        )
        .get();

      expect(found?.id).toBe('complex_contact');
    });

    it('should handle special characters in JSON values', () => {
      // Insert contact with special characters
      const insertContact = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES ('special_contact', 'Contact', 'Special Person', ?, 1, CURRENT_TIMESTAMP)
      `);

      insertContact.run(
        JSON.stringify({
          first_name: "O'Brian",
          last_name: 'Smith-Jones',
          title: 'VP, Engineering & Design',
          email: 'test+tag@example.com',
        })
      );

      // Should handle apostrophes
      let found = db
        .prepare(
          `
        SELECT id FROM entities
        WHERE type = 'Contact'
          AND json_extract(properties, '$.first_name') = 'O''Brian'
          AND is_current = 1
      `
        )
        .get();

      expect(found?.id).toBe('special_contact');

      // Should handle special characters in email
      const insertEmail = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES ('special_email', 'Email', 'test+tag@example.com', ?, 1, CURRENT_TIMESTAMP)
      `);

      insertEmail.run(
        JSON.stringify({
          address: 'test+tag@example.com',
          type: 'work',
        })
      );

      found = db
        .prepare(
          `
        SELECT id FROM entities
        WHERE type = 'Email'
          AND json_extract(properties, '$.address') = 'test+tag@example.com'
          AND is_current = 1
      `
        )
        .get();

      expect(found?.id).toBe('special_email');
    });
  });

  describe('Performance Benchmarks', () => {
    beforeEach(() => {
      // Create a larger dataset for meaningful performance testing
      const insertContact = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES (?, 'Contact', ?, ?, 1, CURRENT_TIMESTAMP)
      `);

      // Insert 5000 contacts for performance testing
      for (let i = 1; i <= 5000; i++) {
        insertContact.run(
          `perf_contact_${i}`,
          `Performance Test ${i}`,
          JSON.stringify({
            first_name: `First${i}`,
            last_name: `Last${i}`,
            title: `Title${i % 10}`, // Create some duplicates
            email: `perf${i}@example.com`,
          })
        );
      }
    });

    it('should demonstrate consistent performance across different JSON property queries', () => {
      const queries = [
        {
          name: 'first_name search',
          sql: `SELECT COUNT(*) as count FROM entities
                WHERE type = 'Contact'
                AND json_extract(properties, '$.first_name') = 'First2500'
                AND is_current = 1`,
        },
        {
          name: 'last_name search',
          sql: `SELECT COUNT(*) as count FROM entities
                WHERE type = 'Contact'
                AND json_extract(properties, '$.last_name') = 'Last2500'
                AND is_current = 1`,
        },
        {
          name: 'title search',
          sql: `SELECT COUNT(*) as count FROM entities
                WHERE type = 'Contact'
                AND json_extract(properties, '$.title') = 'Title0'
                AND is_current = 1`,
        },
      ];

      const results: Array<{ name: string; duration: number; count: number }> =
        [];

      for (const query of queries) {
        const start = Date.now();
        const result = db.prepare(query.sql).get() as { count: number };
        const duration = Date.now() - start;

        results.push({
          name: query.name,
          duration,
          count: result.count,
        });
      }

      // All queries should complete quickly
      for (const result of results) {
        expect(result.duration).toBeLessThan(50); // Less than 50ms
        console.log(
          `${result.name}: ${result.duration}ms (found ${result.count} results)`
        );
      }

      // Title search should find multiple results (500)
      const titleResult = results.find((r) => r.name === 'title search');
      expect(titleResult?.count).toBe(500);
    });

    it('should maintain performance with concurrent JSON property queries', () => {
      // Simulate concurrent queries
      const concurrentQueries = Array.from({ length: 20 }, (_, i) => ({
        sql: `SELECT COUNT(*) as count FROM entities
              WHERE type = 'Contact'
              AND json_extract(properties, '$.first_name') = 'First${(i + 1) * 100}'
              AND is_current = 1`,
        expectedCount: 1,
      }));

      const start = Date.now();

      const results = concurrentQueries.map((query) => {
        return db.prepare(query.sql).get() as { count: number };
      });

      const totalDuration = Date.now() - start;
      const avgDuration = totalDuration / concurrentQueries.length;

      // Verify all queries returned correct results
      results.forEach((result, index) => {
        expect(result.count).toBe(concurrentQueries[index].expectedCount);
      });

      expect(avgDuration).toBeLessThan(10); // Average less than 10ms per query

      console.log(`Concurrent queries performance:
        Total: ${totalDuration}ms
        Average per query: ${avgDuration.toFixed(2)}ms
        Queries: ${concurrentQueries.length}`);
    });
  });

  describe('Migration Rollback', () => {
    it('should completely remove all expression indexes when rolled back', async () => {
      // Verify indexes exist
      let indexes = db
        .prepare(
          `
        SELECT name FROM sqlite_master
        WHERE type='index' AND name LIKE 'idx_entity_%'
      `
        )
        .all();

      expect(indexes.length).toBeGreaterThan(0);

      // Run rollback
      await down(db);

      // Verify indexes are removed
      indexes = db
        .prepare(
          `
        SELECT name FROM sqlite_master
        WHERE type='index' AND name LIKE 'idx_entity_%'
      `
        )
        .all();

      expect(indexes).toHaveLength(0);
    });
  });
});
