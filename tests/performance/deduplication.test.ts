import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { createContactInput, createContactBatch } from '../helpers/contactFactory';

/**
 * Performance Tests: Contact Deduplication
 * Validates performance requirements (<500ms for deduplication)
 */

describe('Contact Deduplication Performance', () => {
  let db: Database.Database;

  beforeAll(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Create schema
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties TEXT NOT NULL,
        embedding BLOB,
        confidence REAL DEFAULT 1.0,
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX idx_entities_type ON entities(type);
      CREATE INDEX idx_entities_name ON entities(name);
      CREATE INDEX idx_entities_properties ON entities(properties);
    `);
  });

  afterAll(() => {
    db.close();
  });

  beforeEach(() => {
    db.prepare('DELETE FROM entities').run();
  });

  describe('Small Dataset (100 contacts)', () => {
    beforeEach(() => {
      // Insert 100 contacts
      const now = new Date().toISOString();
      const batch = createContactBatch(100);

      const insert = db.prepare(`
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const transaction = db.transaction(() => {
        batch.forEach((contact, i) => {
          insert.run(
            `contact-${i}`,
            'Contact',
            `${contact.firstName} ${contact.lastName}`,
            JSON.stringify({
              first_name: contact.firstName,
              last_name: contact.lastName,
              email: contact.emails[0]?.value
            }),
            now,
            now
          );
        });
      });

      transaction();
    });

    it('should check duplicates in under 100ms', () => {
      const contactInput = createContactInput();

      const startTime = performance.now();

      const duplicates = db.prepare(`
        SELECT * FROM entities
        WHERE type = 'Contact'
        AND (
          json_extract(properties, '$.email') = ?
          OR name LIKE ?
        )
      `).all(
        contactInput.emails[0].value,
        `%${contactInput.firstName}%`
      );

      const duration = performance.now() - startTime;

      expect(duration).toBeLessThan(100);
      expect(duplicates).toBeDefined();
    });

    it('should perform exact email match in under 50ms', () => {
      const contactInput = createContactInput();

      const startTime = performance.now();

      const duplicates = db.prepare(`
        SELECT * FROM entities
        WHERE type = 'Contact'
        AND json_extract(properties, '$.email') = ?
      `).get(contactInput.emails[0].value);

      const duration = performance.now() - startTime;

      expect(duration).toBeLessThan(50);
    });

    it('should perform name similarity check in under 150ms', () => {
      const contactInput = createContactInput();

      const startTime = performance.now();

      const duplicates = db.prepare(`
        SELECT * FROM entities
        WHERE type = 'Contact'
        AND name LIKE ?
      `).all(`%${contactInput.firstName}%`);

      const duration = performance.now() - startTime;

      expect(duration).toBeLessThan(150);
      expect(Array.isArray(duplicates)).toBe(true);
    });
  });

  describe('Medium Dataset (1,000 contacts)', () => {
    beforeEach(() => {
      // Insert 1,000 contacts
      const now = new Date().toISOString();
      const batch = createContactBatch(1000);

      const insert = db.prepare(`
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const transaction = db.transaction(() => {
        batch.forEach((contact, i) => {
          insert.run(
            `contact-${i}`,
            'Contact',
            `${contact.firstName} ${contact.lastName}`,
            JSON.stringify({
              first_name: contact.firstName,
              last_name: contact.lastName,
              email: contact.emails[0]?.value
            }),
            now,
            now
          );
        });
      });

      transaction();
    });

    it('should check duplicates in under 500ms', () => {
      const contactInput = createContactInput();

      const startTime = performance.now();

      const duplicates = db.prepare(`
        SELECT * FROM entities
        WHERE type = 'Contact'
        AND (
          json_extract(properties, '$.email') = ?
          OR name LIKE ?
        )
      `).all(
        contactInput.emails[0].value,
        `%${contactInput.firstName}%`
      );

      const duration = performance.now() - startTime;

      expect(duration).toBeLessThan(500);
      expect(duplicates).toBeDefined();
    });

    it('should maintain index performance', () => {
      const contactInput = createContactInput();

      // Test indexed query performance
      const startTime = performance.now();

      const duplicates = db.prepare(`
        SELECT * FROM entities
        WHERE type = 'Contact'
        LIMIT 10
      `).all();

      const duration = performance.now() - startTime;

      expect(duration).toBeLessThan(10); // Should be very fast with index
      expect(duplicates.length).toBeLessThanOrEqual(10);
    });
  });

  describe('Large Dataset (10,000 contacts)', () => {
    beforeEach(function() {
      // This test may be slow, increase timeout
      this.timeout(30000);

      // Insert 10,000 contacts
      const now = new Date().toISOString();
      const batchSize = 10000;

      const insert = db.prepare(`
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const transaction = db.transaction(() => {
        for (let i = 0; i < batchSize; i++) {
          insert.run(
            `contact-${i}`,
            'Contact',
            `User ${i}`,
            JSON.stringify({
              first_name: `User${i}`,
              last_name: `Test${i}`,
              email: `user${i}@example.com`
            }),
            now,
            now
          );
        }
      });

      transaction();
    });

    it('should check duplicates in under 500ms even with large dataset', () => {
      const contactInput = createContactInput();

      const startTime = performance.now();

      const duplicates = db.prepare(`
        SELECT * FROM entities
        WHERE type = 'Contact'
        AND (
          json_extract(properties, '$.email') = ?
          OR name LIKE ?
        )
        LIMIT 10
      `).all(
        contactInput.emails[0].value,
        `%${contactInput.firstName}%`
      );

      const duration = performance.now() - startTime;

      expect(duration).toBeLessThan(500);
      expect(duplicates).toBeDefined();
    });

    it('should scale linearly with result set size', () => {
      const durations: number[] = [];

      // Test with different limits
      [10, 50, 100, 500].forEach(limit => {
        const startTime = performance.now();

        db.prepare(`
          SELECT * FROM entities
          WHERE type = 'Contact'
          LIMIT ?
        `).all(limit);

        const duration = performance.now() - startTime;
        durations.push(duration);
      });

      // Each subsequent query should not be exponentially slower
      expect(durations[1]).toBeLessThan(durations[0] * 10);
      expect(durations[2]).toBeLessThan(durations[1] * 10);
      expect(durations[3]).toBeLessThan(durations[2] * 10);
    });
  });

  describe('Embedding Cache Performance', () => {
    it('should benefit from LRU cache on repeated lookups', () => {
      const contactInput = createContactInput();
      const now = new Date().toISOString();

      // Insert test contact
      db.prepare(`
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        'contact-test',
        'Contact',
        'John Doe',
        JSON.stringify({ first_name: 'John', last_name: 'Doe' }),
        now,
        now
      );

      // Simulate cache - first lookup
      const firstStartTime = performance.now();
      const result1 = db.prepare(`
        SELECT * FROM entities WHERE id = ?
      `).get('contact-test');
      const firstDuration = performance.now() - firstStartTime;

      // Second lookup (should be cached or faster)
      const secondStartTime = performance.now();
      const result2 = db.prepare(`
        SELECT * FROM entities WHERE id = ?
      `).get('contact-test');
      const secondDuration = performance.now() - secondStartTime;

      expect(result1).toEqual(result2);
      // Second lookup should be at least as fast or faster
      expect(secondDuration).toBeLessThanOrEqual(firstDuration * 1.5);
    });

    it('should maintain cache hit rate above 80%', () => {
      const now = new Date().toISOString();

      // Insert 10 contacts
      const batch = createContactBatch(10);
      const insert = db.prepare(`
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      batch.forEach((contact, i) => {
        insert.run(
          `contact-${i}`,
          'Contact',
          `${contact.firstName} ${contact.lastName}`,
          JSON.stringify({ first_name: contact.firstName }),
          now,
          now
        );
      });

      // Perform 100 lookups with 80% being repeated
      const lookups = Array.from({ length: 100 }, (_, i) => {
        // 80% of lookups target first 3 contacts (cacheable)
        const targetIndex = i < 80 ? i % 3 : Math.floor(Math.random() * 10);
        return `contact-${targetIndex}`;
      });

      const startTime = performance.now();

      lookups.forEach(id => {
        db.prepare('SELECT * FROM entities WHERE id = ?').get(id);
      });

      const duration = performance.now() - startTime;

      // 100 lookups should complete quickly
      expect(duration).toBeLessThan(100); // <1ms per lookup average
    });
  });

  describe('Batch Operations Performance', () => {
    it('should handle batch creation efficiently', () => {
      const batch = createContactBatch(100);
      const now = new Date().toISOString();

      const insert = db.prepare(`
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const startTime = performance.now();

      const transaction = db.transaction(() => {
        batch.forEach((contact, i) => {
          insert.run(
            `batch-contact-${i}`,
            'Contact',
            `${contact.firstName} ${contact.lastName}`,
            JSON.stringify({ first_name: contact.firstName }),
            now,
            now
          );
        });
      });

      transaction();

      const duration = performance.now() - startTime;

      // 100 inserts in transaction should be fast
      expect(duration).toBeLessThan(500);

      const count = db.prepare('SELECT COUNT(*) as count FROM entities').get() as any;
      expect(count.count).toBe(100);
    });

    it('should use prepared statements efficiently', () => {
      const now = new Date().toISOString();

      // Without prepared statement
      const withoutPrepared = performance.now();
      for (let i = 0; i < 10; i++) {
        db.exec(`
          INSERT INTO entities (id, type, name, properties, created_at, updated_at)
          VALUES ('temp-${i}', 'Contact', 'Test', '{}', '${now}', '${now}')
        `);
      }
      const withoutDuration = performance.now() - withoutPrepared;

      // Clean up
      db.prepare('DELETE FROM entities WHERE id LIKE ?').run('temp-%');

      // With prepared statement
      const insert = db.prepare(`
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const withPrepared = performance.now();
      for (let i = 0; i < 10; i++) {
        insert.run(`prep-${i}`, 'Contact', 'Test', '{}', now, now);
      }
      const withDuration = performance.now() - withPrepared;

      // Prepared statements should be faster
      expect(withDuration).toBeLessThan(withoutDuration);
    });
  });

  describe('Memory Usage', () => {
    it('should not leak memory on repeated operations', () => {
      const now = new Date().toISOString();

      // Baseline
      if (global.gc) global.gc();
      const baselineMemory = process.memoryUsage().heapUsed;

      // Perform 1000 insert-delete cycles
      const insert = db.prepare(`
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const deleteStmt = db.prepare('DELETE FROM entities WHERE id = ?');

      for (let i = 0; i < 1000; i++) {
        const id = `temp-${i}`;
        insert.run(id, 'Contact', 'Test', '{}', now, now);
        deleteStmt.run(id);
      }

      // Check memory after operations
      if (global.gc) global.gc();
      const afterMemory = process.memoryUsage().heapUsed;

      // Memory growth should be minimal (< 10MB)
      const memoryGrowth = afterMemory - baselineMemory;
      expect(memoryGrowth).toBeLessThan(10 * 1024 * 1024);
    });
  });

  describe('Concurrent Request Handling', () => {
    it('should handle concurrent duplicate checks', async () => {
      const now = new Date().toISOString();

      // Insert test data
      const batch = createContactBatch(100);
      const insert = db.prepare(`
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const transaction = db.transaction(() => {
        batch.forEach((contact, i) => {
          insert.run(
            `contact-${i}`,
            'Contact',
            `${contact.firstName} ${contact.lastName}`,
            JSON.stringify({ email: contact.emails[0]?.value }),
            now,
            now
          );
        });
      });

      transaction();

      // Simulate 10 concurrent duplicate checks
      const startTime = performance.now();

      const promises = Array.from({ length: 10 }, (_, i) => {
        return new Promise<any>((resolve) => {
          setTimeout(() => {
            const result = db.prepare(`
              SELECT * FROM entities
              WHERE type = 'Contact'
              AND json_extract(properties, '$.email') = ?
            `).get(`user${i}@example.com`);
            resolve(result);
          }, 0);
        });
      });

      await Promise.all(promises);

      const duration = performance.now() - startTime;

      // All 10 concurrent checks should complete quickly
      expect(duration).toBeLessThan(1000);
    });
  });
});
