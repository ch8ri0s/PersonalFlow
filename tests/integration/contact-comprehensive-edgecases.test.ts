/**
 * Integration Tests: Contact Comprehensive Edge Cases
 *
 * Tests for edge cases, boundary conditions, and error scenarios:
 * - Maximum entity limits (5 emails, 5 phones, 5 video accounts, 10 tags)
 * - Unicode and special characters in all fields
 * - Empty/null/undefined handling
 * - Concurrent operations
 * - Data integrity constraints
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { MainDatabaseService } from '../../src/main/db/MainDatabaseService';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';

describe('Contact Comprehensive Edge Cases', () => {
  let db: MainDatabaseService;
  let sqliteDb: Database.Database;
  let entityService: EntityService;
  let relationshipService: RelationshipService;

  beforeAll(async () => {
    sqliteDb = new Database(':memory:');
    sqliteDb.pragma('journal_mode = WAL');
    sqliteDb.pragma('foreign_keys = ON');

    sqliteDb.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY NOT NULL,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        properties TEXT,
        embedding BLOB,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        source_metadata JSON,
        is_encrypted BOOLEAN DEFAULT 0,
        encryption_key_id TEXT,
        encrypted_properties BLOB,
        valid_from DATETIME,
        valid_to DATETIME,
        is_current BOOLEAN DEFAULT 1,
        created_by TEXT,
        updated_by TEXT
      );

      CREATE INDEX idx_entities_type ON entities(type);
      CREATE INDEX idx_entities_name ON entities(name);
      CREATE INDEX idx_entities_is_current ON entities(is_current);

      CREATE TABLE relations (
        id TEXT PRIMARY KEY NOT NULL,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT,
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        source_metadata JSON,
        valid_from DATETIME,
        valid_to DATETIME,
        is_current BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_by TEXT,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );

      CREATE INDEX idx_relations_from ON relations(from_entity_id);
      CREATE INDEX idx_relations_to ON relations(to_entity_id);
      CREATE INDEX idx_relations_type ON relations(relation_type);
      CREATE INDEX idx_relations_is_current ON relations(is_current);
    `);

    db = {
      db: sqliteDb,
      async initialize() {
        return Promise.resolve();
      },
      isConnected() {
        return true;
      },
      async dbGet(sql: string) {
        return sqliteDb.prepare(sql).get();
      },
      async close() {
        if (sqliteDb) {
          sqliteDb.close();
        }
      },
    } as any;

    entityService = new EntityService(db as any);
    await entityService.initialize();

    relationshipService = new RelationshipService(db as any);
    await relationshipService.initialize();
  });

  afterAll(() => {
    if (sqliteDb) {
      sqliteDb.close();
    }
  });

  beforeEach(() => {
    // Clear all service caches first
    entityService.clearEntityCache();
    entityService.clearStatementCache();
    relationshipService.clearStatementCache();

    // Clear database
    sqliteDb.pragma('foreign_keys = OFF');
    sqliteDb.prepare('DELETE FROM relations').run();
    sqliteDb.prepare('DELETE FROM entities').run();
    sqliteDb.pragma('foreign_keys = ON');

    // Force WAL checkpoint to ensure deletes are committed
    sqliteDb.pragma('wal_checkpoint(TRUNCATE)');

    // Verification: cleanup should result in empty database
    const entitiesResult = sqliteDb.prepare('SELECT COUNT(*) as count FROM entities').get() as any;
    const relationsResult = sqliteDb.prepare('SELECT COUNT(*) as count FROM relations').get() as any;
    const entitiesCount = entitiesResult?.count || 0;
    const relationsCount = relationsResult?.count || 0;

    if (entitiesCount !== 0 || relationsCount !== 0) {
      throw new Error(`beforeEach cleanup failed: entities=${entitiesCount}, relations=${relationsCount}`);
    }
  });

  describe('Maximum Entity Limits', () => {
    it('should handle contact with 5 emails (max limit)', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Max', last_name: 'Emails' },
      });

      for (let i = 1; i <= 5; i++) {
        const email = await entityService.createEntity({
          type: 'Email',
          data: { address: `email${i}@test.com` },
        });

        await relationshipService.addEmailToContact(
          contact.data!.id,
          email.data!.id,
          i === 1
        );
      }

      const relations = await relationshipService.queryRelations({
        from_entity_id: contact.data!.id,
        relation_type: 'has_email',
      });

      expect(relations.success).toBe(true);
      expect(relations.data!.length).toBe(5);
    });

    it('should handle contact with 5 phones (max limit)', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Max', last_name: 'Phones' },
      });

      for (let i = 1; i <= 5; i++) {
        const phone = await entityService.createEntity({
          type: 'Phone',
          data: { number: `+41 79 ${100 + i}-0000` },
        });

        await relationshipService.addPhoneToContact(
          contact.data!.id,
          phone.data!.id,
          'mobile'
        );
      }

      const relations = await relationshipService.queryRelations({
        from_entity_id: contact.data!.id,
        relation_type: 'has_phone',
      });

      expect(relations.success).toBe(true);
      expect(relations.data!.length).toBe(5);
    });

    it('should handle contact with 10 tags (max limit)', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Max', last_name: 'Tags' },
      });

      for (let i = 1; i <= 10; i++) {
        const tag = await entityService.createEntity({
          type: 'Tag',
          data: { name: `Tag${i}` },
        });

        await relationshipService.tagEntity(contact.data!.id, tag.data!.id);
      }

      const relations = await relationshipService.queryRelations({
        from_entity_id: contact.data!.id,
        relation_type: 'tagged_with',
      });

      expect(relations.success).toBe(true);
      expect(relations.data!.length).toBe(10);
    });

    it('should handle contact with max of everything (5+5+10)', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Max', last_name: 'Everything' },
      });

      // 5 emails
      for (let i = 1; i <= 5; i++) {
        const email = await entityService.createEntity({
          type: 'Email',
          data: { address: `email${i}@test.com` },
        });
        await relationshipService.addEmailToContact(
          contact.data!.id,
          email.data!.id,
          i === 1
        );
      }

      // 5 phones
      for (let i = 1; i <= 5; i++) {
        const phone = await entityService.createEntity({
          type: 'Phone',
          data: { number: `+41 79 ${100 + i}-0000` },
        });
        await relationshipService.addPhoneToContact(
          contact.data!.id,
          phone.data!.id,
          'mobile'
        );
      }

      // 10 tags
      for (let i = 1; i <= 10; i++) {
        const tag = await entityService.createEntity({
          type: 'Tag',
          data: { name: `Tag${i}` },
        });
        await relationshipService.tagEntity(contact.data!.id, tag.data!.id);
      }

      const emailRelations = await relationshipService.queryRelations({
        from_entity_id: contact.data!.id,
        relation_type: 'has_email',
      });
      expect(emailRelations.data!.length).toBe(5);

      const phoneRelations = await relationshipService.queryRelations({
        from_entity_id: contact.data!.id,
        relation_type: 'has_phone',
      });
      expect(phoneRelations.data!.length).toBe(5);

      const tagRelations = await relationshipService.queryRelations({
        from_entity_id: contact.data!.id,
        relation_type: 'tagged_with',
      });
      expect(tagRelations.data!.length).toBe(10);
    });
  });

  describe('Unicode and Special Characters', () => {
    it('should handle Unicode names correctly', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: '李',
          last_name: '明',
        },
      });

      expect(contact.success).toBe(true);
      expect(contact.data!.properties.first_name).toBe('李');
      expect(contact.data!.properties.last_name).toBe('明');
      expect(contact.data!.name).toBe('李 明');
    });

    it('should handle emoji in names and notes', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'John 🎉',
          last_name: 'Doe 🚀',
          bio: 'Software engineer 👨‍💻 loves coffee ☕',
        },
      });

      expect(contact.success).toBe(true);
      expect(contact.data!.properties.first_name).toBe('John 🎉');
      expect(contact.data!.properties.bio).toContain('👨‍💻');
    });

    it('should handle special characters in all fields', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: "O'Brien",
          last_name: 'Müller-Schmidt',
          company: 'Acme & Co.',
          jobTitle: 'VP of Sales & Marketing',
          bio: 'Expert in C++, Node.js, and @mentions #tags',
        },
      });

      expect(contact.success).toBe(true);
      expect(contact.data!.properties.first_name).toBe("O'Brien");
      expect(contact.data!.properties.last_name).toBe('Müller-Schmidt');
      expect(contact.data!.properties.company).toBe('Acme & Co.');
    });

    it('should handle RTL (Right-to-Left) text', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'محمد',
          last_name: 'الأحمد',
          bio: 'مهندس برمجيات',
        },
      });

      expect(contact.success).toBe(true);
      expect(contact.data!.properties.first_name).toBe('محمد');
    });

    it('should handle very long strings (2000+ characters)', async () => {
      const longBio = 'A'.repeat(2000);

      const contact = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Long',
          last_name: 'Bio',
          bio: longBio,
        },
      });

      expect(contact.success).toBe(true);
      expect(contact.data!.properties.bio.length).toBe(2000);
    });
  });

  describe('Empty, Null, and Undefined Handling', () => {
    it('should handle empty string values', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Empty',
          last_name: 'Fields',
          bio: '',
          company: '',
          jobTitle: '',
        },
      });

      expect(contact.success).toBe(true);
      expect(contact.data!.properties.bio).toBe('');
      expect(contact.data!.properties.company).toBe('');
    });

    it('should reject whitespace-only values through validation', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: '   ',
          last_name: 'Whitespace',
        },
      });

      // ValidationService correctly rejects whitespace-only first_name
      expect(contact.success).toBe(false);
      expect(contact.error).toMatch(/first_name/i);
    });

    it('should accept omitted optional fields with valid required fields', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Optional',
          last_name: 'Fields',
          // bio, company, job_title omitted - should be allowed
        },
      });

      // Valid when only required fields (first_name, last_name) are provided
      expect(contact.success).toBe(true);
      expect(contact.data!.properties.first_name).toBe('Optional');
      expect(contact.data!.properties.last_name).toBe('Fields');
    });
  });

  describe('Concurrent Operations', () => {
    it('should handle 10 concurrent contact creations', async () => {
      const promises = [];
      for (let i = 0; i < 10; i++) {
        promises.push(
          entityService.createEntity({
            type: 'Contact',
            data: { first_name: `Concurrent${i}`, last_name: 'Test' },
          })
        );
      }

      const results = await Promise.all(promises);

      expect(results.every((r) => r.success)).toBe(true);
      expect(results.map((r) => r.data!.id)).toHaveLength(10);

      const contacts = sqliteDb
        .prepare('SELECT * FROM entities WHERE type = ? AND is_current = 1')
        .all('Contact') as any[];

      expect(contacts.length).toBe(10);
    });

    it('should handle concurrent email additions to same contact', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Concurrent', last_name: 'Emails' },
      });

      const promises = [];
      for (let i = 0; i < 5; i++) {
        promises.push(
          (async () => {
            const email = await entityService.createEntity({
              type: 'Email',
              data: { address: `email${i}@concurrent.com` },
            });
            return relationshipService.addEmailToContact(
              contact.data!.id,
              email.data!.id,
              i === 0
            );
          })()
        );
      }

      const results = await Promise.all(promises);

      expect(results.every((r) => r.success)).toBe(true);

      const relations = await relationshipService.queryRelations({
        from_entity_id: contact.data!.id,
        relation_type: 'has_email',
      });

      expect(relations.data!.length).toBe(5);
    });

    it('should handle concurrent updates to same contact', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Concurrent', last_name: 'Updates' },
      });

      const promises = [];
      for (let i = 0; i < 5; i++) {
        promises.push(
          entityService.updateEntity({
            id: contact.data!.id,
            data: {
              first_name: 'Concurrent',
              last_name: 'Updates',
              bio: `Update ${i}`,
            },
          })
        );
      }

      const results = await Promise.all(promises);

      // All should complete, last one wins
      expect(results.some((r) => r.success)).toBe(true);

      const updated = await entityService.getEntity(contact.data!.id);
      expect(updated.data!.properties.bio).toMatch(/Update \d/);
    });
  });

  describe('Data Integrity Constraints', () => {
    it('should generate unique IDs for all entities', async () => {
      const contact1 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'First', last_name: 'Contact' },
      });

      const contact2 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Second', last_name: 'Contact' },
      });

      const contact3 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Third', last_name: 'Contact' },
      });

      expect(contact1.success).toBe(true);
      expect(contact2.success).toBe(true);
      expect(contact3.success).toBe(true);

      // All IDs should be unique
      const ids = [contact1.data!.id, contact2.data!.id, contact3.data!.id];
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(3);
    });

    it('should create valid relations between existing entities', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Valid', last_name: 'Relations' },
      });

      const email = await entityService.createEntity({
        type: 'Email',
        data: { address: 'valid@test.com' },
      });

      // Create relation through service (validates entities exist)
      const result = await relationshipService.addEmailToContact(
        contact.data!.id,
        email.data!.id,
        true
      );

      expect(result.success).toBe(true);
    });

    it('should maintain referential integrity on cascade delete', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Cascade', last_name: 'Test' },
      });

      const email = await entityService.createEntity({
        type: 'Email',
        data: { address: 'cascade@test.com' },
      });

      await relationshipService.addEmailToContact(
        contact.data!.id,
        email.data!.id,
        true
      );

      // Check relations for this specific contact
      const relationsBefore = sqliteDb
        .prepare('SELECT * FROM relations WHERE from_entity_id = ?')
        .all(contact.data!.id).length;

      expect(relationsBefore).toBe(1);

      // Delete contact (should cascade delete its relations due to FK constraint)
      sqliteDb.prepare('DELETE FROM entities WHERE id = ?').run(contact.data!.id);

      // Verify cascade delete removed this contact's relations
      const relationsAfter = sqliteDb
        .prepare('SELECT * FROM relations WHERE from_entity_id = ?')
        .all(contact.data!.id).length;

      expect(relationsAfter).toBe(0);
    });

    it('should handle is_current flag correctly', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Current', last_name: 'Flag' },
      });

      // Soft delete
      await entityService.deleteEntity(contact.data!.id);

      // Should not be found with is_current filter
      const notFound = await entityService.getEntity(contact.data!.id);
      expect(notFound.data).toBeNull();

      // But should exist in database
      const dbRow = sqliteDb
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(contact.data!.id) as any;

      expect(dbRow).toBeDefined();
      expect(dbRow.is_current).toBe(0);
    });
  });

  describe('Performance and Stress Tests', () => {
    it('should handle 100 contact creations efficiently', async () => {
      const startTime = Date.now();

      const promises = [];
      for (let i = 0; i < 100; i++) {
        promises.push(
          entityService.createEntity({
            type: 'Contact',
            data: { first_name: `Stress${i}`, last_name: 'Test' },
          })
        );
      }

      const results = await Promise.all(promises);

      const duration = Date.now() - startTime;

      expect(results.every((r) => r.success)).toBe(true);
      expect(duration).toBeLessThan(5000); // Should complete in < 5 seconds
    });

    it('should handle contact with complex nested JSON properties', async () => {
      const complexData = {
        first_name: 'Complex',
        last_name: 'JSON',
        custom_fields: {
          level1: {
            level2: {
              level3: {
                deeply_nested: 'value',
                array: [1, 2, 3, 4, 5],
              },
            },
          },
        },
        metadata: {
          source: 'import',
          tags: ['a', 'b', 'c'],
          confidence_scores: {
            name: 0.95,
            email: 0.87,
            phone: 0.72,
          },
        },
      };

      const contact = await entityService.createEntity({
        type: 'Contact',
        data: complexData,
      });

      expect(contact.success).toBe(true);
      expect(contact.data!.properties.custom_fields).toBeDefined();
      expect(
        contact.data!.properties.custom_fields.level1.level2.level3.deeply_nested
      ).toBe('value');
    });
  });
});
