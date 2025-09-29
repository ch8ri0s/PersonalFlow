import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3-multiple-ciphers';
import {
  up,
  down,
} from '../../src/database/migrations/20250927-materialized-views-performance';
import path from 'path';
import os from 'os';
import { mkdtempSync } from 'fs';

/**
 * Company Cache Performance Tests
 * Validates that the company_list_cache table provides significant performance
 * improvements over virtual views while maintaining data consistency
 */
describe('Company Cache Performance Tests', () => {
  let db: Database.Database;
  let dbPath: string;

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
        FOREIGN KEY (entity_id) REFERENCES entities(id)
      );
    `);

    // Run the migration
    await up(db);
  });

  afterEach(() => {
    db.close();
  });

  describe('Table Creation and Structure', () => {
    it('should create company_list_cache table with correct structure', () => {
      const tableInfo = db
        .prepare(
          `
        SELECT name, type FROM sqlite_master
        WHERE type='table' AND name='company_list_cache'
      `
        )
        .get();

      expect(tableInfo).toBeDefined();
      expect(tableInfo.name).toBe('company_list_cache');
    });

    it('should create all required indexes for company cache', () => {
      const indexes = db
        .prepare(
          `
        SELECT name FROM sqlite_master
        WHERE type='index' AND tbl_name='company_list_cache'
      `
        )
        .all();

      const indexNames = indexes.map((idx) => idx.name);
      expect(indexNames).toContain('idx_company_cache_name');
      expect(indexNames).toContain('idx_company_cache_domain');
      expect(indexNames).toContain('idx_company_cache_industry');
      expect(indexNames).toContain('idx_company_cache_size');
      expect(indexNames).toContain('idx_company_cache_employee_count');
    });

    it('should create all required triggers for cache maintenance', () => {
      const triggers = db
        .prepare(
          `
        SELECT name FROM sqlite_master
        WHERE type='trigger' AND name LIKE '%company_cache%'
      `
        )
        .all();

      const triggerNames = triggers.map((t) => t.name);
      expect(triggerNames).toContain('refresh_company_cache_on_entity');
      expect(triggerNames).toContain('refresh_company_cache_on_insert');
      expect(triggerNames).toContain(
        'refresh_company_cache_on_employee_change'
      );
      expect(triggerNames).toContain(
        'refresh_company_cache_on_employee_remove'
      );
    });
  });

  describe('Cache Population and Maintenance', () => {
    beforeEach(() => {
      // Insert test companies
      const insertCompany = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES (?, 'Company', ?, ?, 1, CURRENT_TIMESTAMP)
      `);

      insertCompany.run(
        'comp1',
        'Acme Corp',
        JSON.stringify({
          domain: 'acme.com',
          industry: 'Technology',
          size: 'Large',
          location: 'San Francisco',
        })
      );

      insertCompany.run(
        'comp2',
        'TechStart Inc',
        JSON.stringify({
          domain: 'techstart.io',
          industry: 'Technology',
          size: 'Startup',
          location: 'Austin',
        })
      );

      insertCompany.run(
        'comp3',
        'Global Finance',
        JSON.stringify({
          domain: 'globalfin.com',
          industry: 'Finance',
          size: 'Enterprise',
          location: 'New York',
        })
      );
    });

    it('should automatically populate cache when companies are inserted', () => {
      const cacheCount = db
        .prepare(
          `
        SELECT COUNT(*) as count FROM company_list_cache
      `
        )
        .get();

      expect(cacheCount.count).toBe(3);
    });

    it('should extract JSON properties correctly into cache columns', () => {
      const company = db
        .prepare(
          `
        SELECT name, domain, industry, size, location
        FROM company_list_cache
        WHERE name = 'Acme Corp'
      `
        )
        .get();

      expect(company).toMatchObject({
        name: 'Acme Corp',
        domain: 'acme.com',
        industry: 'Technology',
        size: 'Large',
        location: 'San Francisco',
      });
    });

    it('should update cache when company properties are modified', () => {
      // Update company properties
      const updateStmt = db.prepare(`
        UPDATE entities
        SET properties = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = 'comp1' AND type = 'Company'
      `);

      updateStmt.run(
        JSON.stringify({
          domain: 'acme-new.com',
          industry: 'Fintech',
          size: 'Enterprise',
          location: 'San Francisco',
        })
      );

      const cachedCompany = db
        .prepare(
          `
        SELECT domain, industry, size FROM company_list_cache WHERE id = 'comp1'
      `
        )
        .get();

      expect(cachedCompany).toMatchObject({
        domain: 'acme-new.com',
        industry: 'Fintech',
        size: 'Enterprise',
      });
    });

    it('should update employee count when contacts are added to company', () => {
      // Insert contacts
      const insertContact = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES (?, 'Contact', ?, '{}', 1, CURRENT_TIMESTAMP)
      `);

      insertContact.run('contact1', 'John Doe');
      insertContact.run('contact2', 'Jane Smith');

      // Link contacts to company
      const insertRelation = db.prepare(`
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, is_current, created_at)
        VALUES (?, ?, ?, 'works_at', 1, CURRENT_TIMESTAMP)
      `);

      insertRelation.run('rel1', 'contact1', 'comp1');
      insertRelation.run('rel2', 'contact2', 'comp1');

      const cachedCompany = db
        .prepare(
          `
        SELECT employee_contact_count FROM company_list_cache WHERE id = 'comp1'
      `
        )
        .get();

      expect(cachedCompany.employee_contact_count).toBe(2);
    });

    it('should update employee count when employees are removed', () => {
      // First add employees
      const insertContact = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES (?, 'Contact', ?, '{}', 1, CURRENT_TIMESTAMP)
      `);

      insertContact.run('contact1', 'John Doe');
      insertContact.run('contact2', 'Jane Smith');

      const insertRelation = db.prepare(`
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, is_current, created_at)
        VALUES (?, ?, ?, 'works_at', 1, CURRENT_TIMESTAMP)
      `);

      insertRelation.run('rel1', 'contact1', 'comp1');
      insertRelation.run('rel2', 'contact2', 'comp1');

      // Now remove one employee (soft delete)
      const removeEmployee = db.prepare(`
        UPDATE relations SET is_current = 0, updated_at = CURRENT_TIMESTAMP
        WHERE id = 'rel1'
      `);

      removeEmployee.run();

      const cachedCompany = db
        .prepare(
          `
        SELECT employee_contact_count FROM company_list_cache WHERE id = 'comp1'
      `
        )
        .get();

      expect(cachedCompany.employee_contact_count).toBe(1);
    });
  });

  describe('Performance Benchmarks', () => {
    beforeEach(() => {
      // Create a large dataset for performance testing
      const insertCompany = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES (?, 'Company', ?, ?, 1, CURRENT_TIMESTAMP)
      `);

      const insertContact = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES (?, 'Contact', ?, '{}', 1, CURRENT_TIMESTAMP)
      `);

      const insertRelation = db.prepare(`
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, is_current, created_at)
        VALUES (?, ?, ?, 'works_at', 1, CURRENT_TIMESTAMP)
      `);

      // Insert 100 companies with varying employee counts
      for (let i = 1; i <= 100; i++) {
        const companyId = `comp_${i}`;
        const companyName = `Company ${i}`;
        const properties = JSON.stringify({
          domain: `company${i}.com`,
          industry: i <= 50 ? 'Technology' : 'Finance',
          size: i <= 20 ? 'Startup' : i <= 60 ? 'Medium' : 'Large',
          location: 'San Francisco',
        });

        insertCompany.run(companyId, companyName, properties);

        // Add 1-10 employees per company
        const employeeCount = Math.floor(Math.random() * 10) + 1;
        for (let j = 1; j <= employeeCount; j++) {
          const contactId = `contact_${i}_${j}`;
          const contactName = `Employee ${j} at Company ${i}`;
          const relationId = `rel_${i}_${j}`;

          insertContact.run(contactId, contactName);
          insertRelation.run(relationId, contactId, companyId);
        }
      }
    });

    it('should provide fast access to company list with employee counts', () => {
      const start = Date.now();

      const companies = db
        .prepare(
          `
        SELECT name, domain, industry, size, employee_contact_count
        FROM company_list_cache
        ORDER BY employee_contact_count DESC
        LIMIT 20
      `
        )
        .all();

      const duration = Date.now() - start;

      expect(companies).toHaveLength(20);
      expect(companies[0].employee_contact_count).toBeGreaterThan(0);
      expect(duration).toBeLessThan(10); // Sub-10ms for cached table query

      console.log(`Company list query (cached): ${duration}ms`);
    });

    it('should demonstrate performance improvement over subquery approach', () => {
      // Test old approach (virtual view simulation)
      const startOld = Date.now();

      const oldApproach = db
        .prepare(
          `
        SELECT
          comp.name,
          comp.properties->>'$.domain' as domain,
          comp.properties->>'$.industry' as industry,
          comp.properties->>'$.size' as size,
          (
            SELECT COUNT(*)
            FROM entities c
            JOIN relations r ON r.from_entity_id = c.id
            WHERE r.to_entity_id = comp.id
              AND r.relation_type = 'works_at'
              AND c.type = 'Contact'
              AND r.is_current = 1
              AND c.is_current = 1
          ) as employee_count
        FROM entities comp
        WHERE comp.type = 'Company' AND comp.is_current = 1
        ORDER BY employee_count DESC
        LIMIT 20
      `
        )
        .all();

      const oldDuration = Date.now() - startOld;

      // Test new approach (cached table)
      const startNew = Date.now();

      const newApproach = db
        .prepare(
          `
        SELECT name, domain, industry, size, employee_contact_count as employee_count
        FROM company_list_cache
        ORDER BY employee_contact_count DESC
        LIMIT 20
      `
        )
        .all();

      const newDuration = Date.now() - startNew;

      expect(oldApproach).toHaveLength(20);
      expect(newApproach).toHaveLength(20);

      // Cached approach should be significantly faster
      const improvement = ((oldDuration - newDuration) / oldDuration) * 100;
      expect(improvement).toBeGreaterThan(50); // At least 50% improvement

      console.log(`Performance comparison:
        Old approach (subqueries): ${oldDuration}ms
        New approach (cached): ${newDuration}ms
        Improvement: ${improvement.toFixed(1)}%`);
    });

    it('should maintain consistent performance with concurrent operations', () => {
      // Simulate concurrent reads
      const iterations = 50;
      const durations: number[] = [];

      for (let i = 0; i < iterations; i++) {
        const start = Date.now();

        const result = db
          .prepare(
            `
          SELECT COUNT(*) as count FROM company_list_cache
          WHERE industry = 'Technology' AND employee_contact_count > 5
        `
          )
          .get();

        durations.push(Date.now() - start);
        expect(result.count).toBeGreaterThan(0);
      }

      const avgDuration =
        durations.reduce((a, b) => a + b, 0) / durations.length;
      const maxDuration = Math.max(...durations);

      expect(avgDuration).toBeLessThan(5); // Average under 5ms
      expect(maxDuration).toBeLessThan(20); // Max under 20ms

      console.log(`Concurrent access performance:
        Average: ${avgDuration.toFixed(2)}ms
        Max: ${maxDuration}ms`);
    });
  });

  describe('Data Consistency', () => {
    it('should maintain referential integrity with foreign key constraints', () => {
      // Insert company
      const insertCompany = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES ('test_comp', 'Company', 'Test Company', '{}', 1, CURRENT_TIMESTAMP)
      `);
      insertCompany.run();

      // Verify cache entry exists
      let cacheEntry = db
        .prepare(
          `
        SELECT id FROM company_list_cache WHERE id = 'test_comp'
      `
        )
        .get();
      expect(cacheEntry).toBeDefined();

      // Delete company (soft delete)
      const deleteCompany = db.prepare(`
        UPDATE entities SET is_current = 0 WHERE id = 'test_comp'
      `);
      deleteCompany.run();

      // Cache should still exist (soft delete doesn't trigger CASCADE)
      cacheEntry = db
        .prepare(
          `
        SELECT id FROM company_list_cache WHERE id = 'test_comp'
      `
        )
        .get();
      expect(cacheEntry).toBeDefined();

      // Hard delete company
      const hardDelete = db.prepare(`
        DELETE FROM entities WHERE id = 'test_comp'
      `);
      hardDelete.run();

      // Cache entry should be automatically removed due to CASCADE
      cacheEntry = db
        .prepare(
          `
        SELECT id FROM company_list_cache WHERE id = 'test_comp'
      `
        )
        .get();
      expect(cacheEntry).toBeUndefined();
    });

    it('should handle edge cases gracefully', () => {
      // Test with NULL values in properties
      const insertCompany = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES ('null_comp', 'Company', 'Company with NULLs', ?, 1, CURRENT_TIMESTAMP)
      `);

      insertCompany.run(
        JSON.stringify({
          domain: null,
          industry: 'Technology',
          size: null,
          location: undefined,
        })
      );

      const cachedCompany = db
        .prepare(
          `
        SELECT domain, industry, size, location FROM company_list_cache WHERE id = 'null_comp'
      `
        )
        .get();

      expect(cachedCompany.domain).toBeNull();
      expect(cachedCompany.industry).toBe('Technology');
      expect(cachedCompany.size).toBeNull();
      expect(cachedCompany.location).toBeNull();
    });

    it('should handle concurrent modifications correctly', () => {
      // Insert company
      const insertCompany = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current, created_at)
        VALUES ('concurrent_comp', 'Company', 'Concurrent Test', '{}', 1, CURRENT_TIMESTAMP)
      `);
      insertCompany.run();

      // Simulate concurrent updates (within transaction for atomicity)
      db.transaction(() => {
        // Update 1: Change domain
        db.prepare(
          `
          UPDATE entities
          SET properties = json_set(properties, '$.domain', 'new-domain.com')
          WHERE id = 'concurrent_comp'
        `
        ).run();

        // Update 2: Change industry
        db.prepare(
          `
          UPDATE entities
          SET properties = json_set(properties, '$.industry', 'Fintech')
          WHERE id = 'concurrent_comp'
        `
        ).run();
      })();

      const finalState = db
        .prepare(
          `
        SELECT domain, industry FROM company_list_cache WHERE id = 'concurrent_comp'
      `
        )
        .get();

      expect(finalState.domain).toBe('new-domain.com');
      expect(finalState.industry).toBe('Fintech');
    });
  });

  describe('Migration Rollback', () => {
    it('should completely remove all cache components when rolled back', async () => {
      // Verify cache exists
      let tableExists = db
        .prepare(
          `
        SELECT name FROM sqlite_master WHERE type='table' AND name='company_list_cache'
      `
        )
        .get();
      expect(tableExists).toBeDefined();

      // Run rollback
      await down(db);

      // Verify complete removal
      tableExists = db
        .prepare(
          `
        SELECT name FROM sqlite_master WHERE type='table' AND name='company_list_cache'
      `
        )
        .get();
      expect(tableExists).toBeUndefined();

      const triggers = db
        .prepare(
          `
        SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE '%company_cache%'
      `
        )
        .all();
      expect(triggers).toHaveLength(0);

      const indexes = db
        .prepare(
          `
        SELECT name FROM sqlite_master WHERE type='index' AND name LIKE '%company_cache%'
      `
        )
        .all();
      expect(indexes).toHaveLength(0);
    });
  });
});
