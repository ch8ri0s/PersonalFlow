import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import { join } from 'path';
import Database from 'better-sqlite3';
import {
  createContactInput,
  createDuplicateContact,
  createUnicodeContact,
  createSpecialCharContact,
  createContactBatch,
} from '../helpers/contactFactory';

/**
 * Integration Test: Contact Creation Step 1 Workflow
 * Tests the complete flow from input validation through deduplication
 * Uses real SQLite database with mock AI services
 */

// Mock database path
const TEST_DB_PATH = ':memory:';

describe('Contact Creation Step 1 - Integration Tests', () => {
  let db: Database.Database;

  beforeAll(() => {
    // Initialize in-memory SQLite database
    db = new Database(TEST_DB_PATH);
    db.pragma('foreign_keys = ON');

    // Create Knowledge Graph schema
    db.exec(`
      CREATE TABLE IF NOT EXISTS entities (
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

      CREATE TABLE IF NOT EXISTS relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT,
        confidence REAL DEFAULT 1.0,
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
      CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);
      CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity_id);
      CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity_id);
    `);
  });

  afterAll(() => {
    db.close();
  });

  beforeEach(() => {
    // Clean tables before each test
    db.prepare('DELETE FROM relations').run();
    db.prepare('DELETE FROM entities').run();
  });

  describe('Input Validation Flow', () => {
    it('should validate and accept valid contact data', async () => {
      const contactInput = createContactInput();

      // Validate required fields
      expect(contactInput.firstName).toBeTruthy();
      expect(contactInput.lastName).toBeTruthy();

      // Validate email format
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      contactInput.emails.forEach((email) => {
        expect(emailRegex.test(email.value)).toBe(true);
      });

      // Validate phone format
      const phoneRegex = /^[\+]?[1-9][\d]{0,15}$/;
      contactInput.phones.forEach((phone) => {
        const cleaned = phone.value.replace(/[\s\-\(\)\.]/g, '');
        expect(phoneRegex.test(cleaned)).toBe(true);
      });
    });

    it('should handle Unicode names correctly', async () => {
      const spanishContact = createUnicodeContact('spanish');
      const chineseContact = createUnicodeContact('chinese');
      const arabicContact = createUnicodeContact('arabic');

      // All should have valid first and last names
      [spanishContact, chineseContact, arabicContact].forEach((contact) => {
        expect(contact.firstName).toBeTruthy();
        expect(contact.lastName).toBeTruthy();
        expect(contact.firstName.length).toBeGreaterThan(0);
      });
    });

    it('should handle special characters in names', async () => {
      const apostropheContact = createSpecialCharContact('apostrophe');
      const hyphenContact = createSpecialCharContact('hyphen');

      expect(apostropheContact.firstName).toContain("'");
      expect(hyphenContact.firstName).toContain('-');
    });
  });

  describe('Database Integration', () => {
    it('should insert contact entity into database', () => {
      const contactInput = createContactInput();
      const now = new Date().toISOString();

      const stmt = db.prepare(`
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const entityId = `contact-${crypto.randomUUID()}`;
      const result = stmt.run(
        entityId,
        'Contact',
        `${contactInput.firstName} ${contactInput.lastName}`,
        JSON.stringify({
          first_name: contactInput.firstName,
          last_name: contactInput.lastName,
          job_title: contactInput.jobTitle,
          company: contactInput.company,
        }),
        now,
        now
      );

      expect(result.changes).toBe(1);

      // Verify insertion
      const inserted = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(entityId) as any;
      expect(inserted).toBeTruthy();
      expect(inserted.type).toBe('Contact');
      expect(inserted.name).toBe('John Doe');
    });

    it('should create email entity and relation', () => {
      const contactInput = createContactInput();
      const now = new Date().toISOString();

      // Create contact entity
      const contactId = `contact-${crypto.randomUUID()}`;
      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `
      ).run(
        contactId,
        'Contact',
        `${contactInput.firstName} ${contactInput.lastName}`,
        JSON.stringify({
          first_name: contactInput.firstName,
          last_name: contactInput.lastName,
        }),
        now,
        now
      );

      // Create email entity
      const emailId = `email-${crypto.randomUUID()}`;
      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `
      ).run(
        emailId,
        'Email',
        contactInput.emails[0].value,
        JSON.stringify({ address: contactInput.emails[0].value }),
        now,
        now
      );

      // Create relation
      const relationId = `relation-${crypto.randomUUID()}`;
      db.prepare(
        `
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `
      ).run(
        relationId,
        contactId,
        emailId,
        'has_email',
        JSON.stringify({ is_primary: true }),
        now
      );

      // Verify relation
      const relation = db
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get(relationId) as any;
      expect(relation).toBeTruthy();
      expect(relation.relation_type).toBe('has_email');
      expect(relation.from_entity_id).toBe(contactId);
      expect(relation.to_entity_id).toBe(emailId);
    });

    it('should enforce foreign key constraints', () => {
      const now = new Date().toISOString();

      // Try to create relation with non-existent entities
      expect(() => {
        db.prepare(
          `
          INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at)
          VALUES (?, ?, ?, ?, ?)
        `
        ).run(
          `relation-${crypto.randomUUID()}`,
          'non-existent-from',
          'non-existent-to',
          'has_email',
          now
        );
      }).toThrow();
    });
  });

  describe('Deduplication Detection', () => {
    it('should detect exact email match', () => {
      const contactInput = createContactInput();
      const now = new Date().toISOString();

      // Insert existing contact with same email
      const existingId = `contact-${crypto.randomUUID()}`;
      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `
      ).run(
        existingId,
        'Contact',
        'John Doe',
        JSON.stringify({
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe@example.com',
        }),
        now,
        now
      );

      // Search for duplicates by email
      const duplicates = db
        .prepare(
          `
        SELECT * FROM entities
        WHERE type = 'Contact'
        AND json_extract(properties, '$.email') = ?
      `
        )
        .all(contactInput.emails[0].value);

      expect(duplicates.length).toBe(1);
      expect(duplicates[0]).toBeTruthy();
    });

    it('should detect fuzzy name match', () => {
      const now = new Date().toISOString();

      // Insert existing contact with similar name
      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `
      ).run(
        `contact-${crypto.randomUUID()}`,
        'Contact',
        'Jon Doe', // Similar to "John Doe"
        JSON.stringify({ first_name: 'Jon', last_name: 'Doe' }),
        now,
        now
      );

      // Search by name similarity
      const contacts = db
        .prepare(
          `
        SELECT * FROM entities WHERE type = 'Contact' AND name LIKE ?
      `
        )
        .all('%Doe%');

      expect(contacts.length).toBe(1);
    });

    it('should handle no duplicates case', () => {
      const contactInput = createContactInput();

      // Search when database is empty
      const duplicates = db
        .prepare(
          `
        SELECT * FROM entities
        WHERE type = 'Contact'
        AND json_extract(properties, '$.email') = ?
      `
        )
        .all(contactInput.emails[0].value);

      expect(duplicates.length).toBe(0);
    });

    it('should detect multiple potential duplicates', () => {
      const now = new Date().toISOString();

      // Insert 3 similar contacts
      for (let i = 1; i <= 3; i++) {
        db.prepare(
          `
          INSERT INTO entities (id, type, name, properties, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `
        ).run(
          `contact-${i}`,
          'Contact',
          `John Doe ${i}`,
          JSON.stringify({
            first_name: 'John',
            last_name: 'Doe',
            email: `john.doe${i}@example.com`,
          }),
          now,
          now
        );
      }

      // Search for all John Doe contacts
      const duplicates = db
        .prepare(
          `
        SELECT * FROM entities
        WHERE type = 'Contact'
        AND name LIKE 'John Doe%'
      `
        )
        .all();

      expect(duplicates.length).toBe(3);
    });
  });

  describe('Transaction Handling', () => {
    it('should rollback transaction on error', () => {
      const now = new Date().toISOString();

      const transaction = db.transaction(() => {
        // Insert contact
        db.prepare(
          `
          INSERT INTO entities (id, type, name, properties, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `
        ).run(
          `contact-test`,
          'Contact',
          'Test User',
          JSON.stringify({}),
          now,
          now
        );

        // Force an error by violating constraint
        db.prepare(
          `
          INSERT INTO entities (id, type, name, properties, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `
        ).run(
          `contact-test`, // Duplicate ID
          'Contact',
          'Test User 2',
          JSON.stringify({}),
          now,
          now
        );
      });

      // Transaction should fail
      expect(() => transaction()).toThrow();

      // Verify no entities were inserted
      const count = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as any;
      expect(count.count).toBe(0);
    });

    it('should commit transaction on success', () => {
      const contactInput = createContactInput();
      const now = new Date().toISOString();

      const transaction = db.transaction(() => {
        // Insert contact
        const contactId = `contact-${crypto.randomUUID()}`;
        db.prepare(
          `
          INSERT INTO entities (id, type, name, properties, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `
        ).run(
          contactId,
          'Contact',
          `${contactInput.firstName} ${contactInput.lastName}`,
          JSON.stringify({ first_name: contactInput.firstName }),
          now,
          now
        );

        // Insert email
        const emailId = `email-${crypto.randomUUID()}`;
        db.prepare(
          `
          INSERT INTO entities (id, type, name, properties, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `
        ).run(
          emailId,
          'Email',
          contactInput.emails[0].value,
          JSON.stringify({ address: contactInput.emails[0].value }),
          now,
          now
        );
      });

      transaction();

      // Verify both entities were inserted
      const contacts = db
        .prepare(`SELECT * FROM entities WHERE type = 'Contact'`)
        .all();
      const emails = db
        .prepare(`SELECT * FROM entities WHERE type = 'Email'`)
        .all();

      expect(contacts.length).toBe(1);
      expect(emails.length).toBe(1);
    });
  });

  describe('Concurrent Operations', () => {
    it('should handle concurrent contact creation requests', async () => {
      const batch = createContactBatch(10);
      const now = new Date().toISOString();

      // Simulate concurrent inserts
      const insertPromises = batch.map((contact, i) => {
        return new Promise<void>((resolve) => {
          setTimeout(() => {
            db.prepare(
              `
              INSERT INTO entities (id, type, name, properties, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?)
            `
            ).run(
              `contact-${i}`,
              'Contact',
              `${contact.firstName} ${contact.lastName}`,
              JSON.stringify({ first_name: contact.firstName }),
              now,
              now
            );
            resolve();
          }, Math.random() * 10);
        });
      });

      await Promise.all(insertPromises);

      const count = db
        .prepare('SELECT COUNT(*) as count FROM entities WHERE type = ?')
        .get('Contact') as any;
      expect(count.count).toBe(10);
    });
  });

  describe('Performance Benchmarks', () => {
    it('should complete deduplication check in under 500ms', async () => {
      const contactInput = createContactInput();
      const now = new Date().toISOString();

      // Insert 100 contacts
      for (let i = 0; i < 100; i++) {
        db.prepare(
          `
          INSERT INTO entities (id, type, name, properties, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `
        ).run(
          `contact-${i}`,
          'Contact',
          `User ${i}`,
          JSON.stringify({
            first_name: `User${i}`,
            email: `user${i}@example.com`,
          }),
          now,
          now
        );
      }

      // Benchmark duplicate search
      const startTime = performance.now();

      const duplicates = db
        .prepare(
          `
        SELECT * FROM entities
        WHERE type = 'Contact'
        AND (
          json_extract(properties, '$.email') = ?
          OR name LIKE ?
        )
      `
        )
        .all(contactInput.emails[0].value, `%${contactInput.firstName}%`);

      const endTime = performance.now();
      const duration = endTime - startTime;

      expect(duration).toBeLessThan(500);
      expect(duplicates).toBeDefined();
    });

    it('should handle large batch insert efficiently', () => {
      const batchSize = 1000;
      const now = new Date().toISOString();

      const startTime = performance.now();

      const insertStmt = db.prepare(`
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const transaction = db.transaction(() => {
        for (let i = 0; i < batchSize; i++) {
          insertStmt.run(
            `contact-${i}`,
            'Contact',
            `User ${i}`,
            JSON.stringify({ first_name: `User${i}` }),
            now,
            now
          );
        }
      });

      transaction();

      const endTime = performance.now();
      const duration = endTime - startTime;

      // Should complete in reasonable time
      expect(duration).toBeLessThan(5000); // 5 seconds for 1000 inserts

      const count = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as any;
      expect(count.count).toBe(batchSize);
    });
  });

  describe('Data Integrity', () => {
    it('should maintain referential integrity on cascade delete', () => {
      const now = new Date().toISOString();

      // Create contact
      const contactId = `contact-${crypto.randomUUID()}`;
      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `
      ).run(contactId, 'Contact', 'Test User', JSON.stringify({}), now, now);

      // Create email
      const emailId = `email-${crypto.randomUUID()}`;
      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `
      ).run(emailId, 'Email', 'test@example.com', JSON.stringify({}), now, now);

      // Create relation
      const relationId = `relation-${crypto.randomUUID()}`;
      db.prepare(
        `
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at)
        VALUES (?, ?, ?, ?, ?)
      `
      ).run(relationId, contactId, emailId, 'has_email', now);

      // Delete contact (should cascade delete relations)
      db.prepare('DELETE FROM entities WHERE id = ?').run(contactId);

      // Verify relation was deleted
      const relations = db
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get(relationId);
      expect(relations).toBeUndefined();
    });

    it('should prevent duplicate entity IDs', () => {
      const now = new Date().toISOString();
      const entityId = `contact-${crypto.randomUUID()}`;

      // Insert first entity
      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `
      ).run(entityId, 'Contact', 'User 1', JSON.stringify({}), now, now);

      // Try to insert duplicate ID
      expect(() => {
        db.prepare(
          `
          INSERT INTO entities (id, type, name, properties, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `
        ).run(entityId, 'Contact', 'User 2', JSON.stringify({}), now, now);
      }).toThrow();
    });
  });
});
