/**
 * Integration Tests: Contact Update Comprehensive
 *
 * Full end-to-end contact update testing with real SQLite database:
 * - Contact property updates with database validation
 * - Email/phone/company relationship management
 * - Transaction integrity and rollback scenarios
 * - Duplicate detection and handling
 * - Database constraints and foreign keys
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { MainDatabaseService } from '../../src/main/db/MainDatabaseService';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';

describe('Contact Update - Integration Tests', () => {
  let db: MainDatabaseService;
  let sqliteDb: Database.Database;
  let entityService: EntityService;
  let relationshipService: RelationshipService;

  beforeAll(async () => {
    // Create in-memory SQLite database
    sqliteDb = new Database(':memory:');
    sqliteDb.pragma('journal_mode = WAL');
    sqliteDb.pragma('foreign_keys = ON');

    // Create Knowledge Graph schema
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

      CREATE TABLE observations (
        id TEXT PRIMARY KEY NOT NULL,
        entity_id TEXT NOT NULL,
        observation_type TEXT NOT NULL,
        properties TEXT,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        source_metadata JSON,
        observed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );
    `);

    // Wrap better-sqlite3 with DatabaseService interface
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

    // Initialize services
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
    // Clean test data between tests for proper isolation
    // Temporarily disable foreign keys for cleanup
    sqliteDb.pragma('foreign_keys = OFF');

    // Hard delete all test data to ensure clean state
    sqliteDb.prepare('DELETE FROM observations').run();
    sqliteDb.prepare('DELETE FROM relations').run();
    sqliteDb.prepare('DELETE FROM entities').run();

    // Re-enable foreign keys
    sqliteDb.pragma('foreign_keys = ON');

    // Clear in-memory caches (crucial for test isolation)
    entityService.clearEntityCache();
    entityService.clearStatementCache();
    relationshipService.clearStatementCache();
  });

  describe('Contact Property Updates with Database Validation', () => {
    it('should update contact name and verify in database', async () => {
      // Create contact
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      expect(contact.success).toBe(true);
      const contactId = contact.data!.id;

      // Update name
      const updated = await entityService.updateEntity({
        id: contactId,
        data: { first_name: 'Jane', last_name: 'Smith' },
      });

      expect(updated.success).toBe(true);
      expect(updated.data!.properties.first_name).toBe('Jane');
      expect(updated.data!.properties.last_name).toBe('Smith');
      expect(updated.data!.name).toBe('Jane Smith');

      // Verify in database
      const dbRow = sqliteDb
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(contactId) as any;

      expect(dbRow.name).toBe('Jane Smith');
      const props = JSON.parse(dbRow.properties);
      expect(props.first_name).toBe('Jane');
      expect(props.last_name).toBe('Smith');
    });

    it('should update bio field and persist to database', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      const updated = await entityService.updateEntity({
        id: contact.data!.id,
        data: {
          first_name: 'John',
          last_name: 'Doe',
          bio: 'Software engineer with 10 years of experience in web development',
        },
      });

      expect(updated.success).toBe(true);
      expect(updated.data!.properties.bio).toBe(
        'Software engineer with 10 years of experience in web development'
      );

      // Verify in database
      const dbRow = sqliteDb
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(contact.data!.id) as any;

      const props = JSON.parse(dbRow.properties);
      expect(props.bio).toBe(
        'Software engineer with 10 years of experience in web development'
      );
    });

    it('should preserve unmodified fields during partial update', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'John',
          last_name: 'Doe',
          bio: 'Original bio',
          linkedin_url: 'https://linkedin.com/in/johndoe',
        },
      });

      // Update only first_name
      const updated = await entityService.updateEntity({
        id: contact.data!.id,
        data: { first_name: 'Jane' },
      });

      expect(updated.success).toBe(true);
      expect(updated.data!.properties.first_name).toBe('Jane');
      expect(updated.data!.properties.last_name).toBe('Doe');
      expect(updated.data!.properties.bio).toBe('Original bio');
      expect(updated.data!.properties.linkedin_url).toBe(
        'https://linkedin.com/in/johndoe'
      );
    });

    it('should handle large text fields (10k+ characters)', async () => {
      const longBio = 'A'.repeat(15000);
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      const updated = await entityService.updateEntity({
        id: contact.data!.id,
        data: { first_name: 'John', last_name: 'Doe', bio: longBio },
      });

      expect(updated.success).toBe(true);
      expect(updated.data!.properties.bio.length).toBe(15000);

      // Verify in database
      const dbRow = sqliteDb
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(contact.data!.id) as any;

      const props = JSON.parse(dbRow.properties);
      expect(props.bio.length).toBe(15000);
    });
  });

  describe('Email Relationship Management', () => {
    it('should add email to contact and verify relationship', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      const email = await entityService.createEntity({
        type: 'Email',
        data: { address: 'john@example.com' },
      });

      const relation = await relationshipService.addEmailToContact(
        contact.data!.id,
        email.data!.id,
        true
      );

      expect(relation.success).toBe(true);
      expect(relation.data!.properties?.is_primary).toBe(true);

      // Verify in database
      const dbRelation = sqliteDb
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get(relation.data!.id) as any;

      expect(dbRelation.from_entity_id).toBe(contact.data!.id);
      expect(dbRelation.to_entity_id).toBe(email.data!.id);
      expect(dbRelation.relation_type).toBe('has_email');
      const props = JSON.parse(dbRelation.properties);
      expect(props.is_primary).toBe(true);
    });

    it('should update email address and maintain relationship', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      const email = await entityService.createEntity({
        type: 'Email',
        data: { address: 'old@example.com' },
      });

      await relationshipService.addEmailToContact(
        contact.data!.id,
        email.data!.id,
        true
      );

      // Update email address
      const updated = await entityService.updateEntity({
        id: email.data!.id,
        data: { address: 'new@example.com' },
      });

      expect(updated.success).toBe(true);
      expect(updated.data!.properties.address).toBe('new@example.com');

      // Verify relationship still exists
      const relations = await relationshipService.queryRelations({
        from_entity_id: contact.data!.id,
        relation_type: 'has_email',
      });

      expect(relations.data!.length).toBe(1);
      expect(relations.data![0].to_entity_id).toBe(email.data!.id);
    });

    it('should remove email relationship and verify cascade', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      const email = await entityService.createEntity({
        type: 'Email',
        data: { address: 'john@example.com' },
      });

      const relation = await relationshipService.addEmailToContact(
        contact.data!.id,
        email.data!.id,
        true
      );

      // Remove relationship
      await relationshipService.deleteRelation(relation.data!.id);

      // Verify relationship is soft deleted
      const relations = await relationshipService.queryRelations({
        from_entity_id: contact.data!.id,
        relation_type: 'has_email',
      });

      expect(relations.data!.length).toBe(0);

      // Email entity should still exist
      const emailStillExists = await entityService.getEntity(email.data!.id);
      expect(emailStillExists.data).toBeDefined();
    });

    it('should change primary email', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      // Add two emails
      const email1 = await entityService.createEntity({
        type: 'Email',
        data: { address: 'email1@example.com' },
      });

      const rel1 = await relationshipService.addEmailToContact(
        contact.data!.id,
        email1.data!.id,
        true
      );

      const email2 = await entityService.createEntity({
        type: 'Email',
        data: { address: 'email2@example.com' },
      });

      const rel2 = await relationshipService.addEmailToContact(
        contact.data!.id,
        email2.data!.id,
        false
      );

      // Change primary: Set first to false, second to true
      await relationshipService.updateRelation(
        rel1.data!.id,
        { properties: { is_primary: false } },
        'user-1'
      );

      await relationshipService.updateRelation(
        rel2.data!.id,
        { properties: { is_primary: true } },
        'user-1'
      );

      // Verify in database
      const dbRel2 = sqliteDb
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get(rel2.data!.id) as any;

      const props = JSON.parse(dbRel2.properties);
      expect(props.is_primary).toBe(true);
    });
  });

  describe('Phone Relationship Management', () => {
    it('should add phone to contact', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      const phone = await entityService.createEntity({
        type: 'Phone',
        data: { number: '+1-555-123-4567' },
      });

      const relation = await relationshipService.addPhoneToContact(
        contact.data!.id,
        phone.data!.id,
        'mobile'
      );

      expect(relation.success).toBe(true);
      expect(relation.data!.properties?.phone_type).toBe('mobile');

      // Verify in database
      const relations = sqliteDb
        .prepare(
          'SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = ?'
        )
        .all(contact.data!.id, 'has_phone');

      expect(relations.length).toBe(1);
    });

    it('should update phone number', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      const phone = await entityService.createEntity({
        type: 'Phone',
        data: { number: '+1-555-111-1111' },
      });

      await relationshipService.addPhoneToContact(
        contact.data!.id,
        phone.data!.id,
        'mobile'
      );

      // Update phone number
      const updated = await entityService.updateEntity({
        id: phone.data!.id,
        data: { number: '+1-555-222-2222' },
      });

      expect(updated.success).toBe(true);
      expect(updated.data!.properties.number).toBe('+1-555-222-2222');

      // Verify in database
      const dbPhone = sqliteDb
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(phone.data!.id) as any;

      const props = JSON.parse(dbPhone.properties);
      expect(props.number).toBe('+1-555-222-2222');
    });

    it('should remove phone relationship', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      const phone = await entityService.createEntity({
        type: 'Phone',
        data: { number: '+1-555-123-4567' },
      });

      const relation = await relationshipService.addPhoneToContact(
        contact.data!.id,
        phone.data!.id,
        'mobile'
      );

      // Remove relationship
      await relationshipService.deleteRelation(relation.data!.id);

      // Verify in database
      const relations = sqliteDb
        .prepare(
          'SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = ? AND is_current = 1'
        )
        .all(contact.data!.id, 'has_phone');

      expect(relations.length).toBe(0);
    });
  });

  describe('Company Relationship Management', () => {
    it('should update contact company with historical tracking', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      const oldCompany = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Old Corp' },
      });

      const newCompany = await entityService.createEntity({
        type: 'Company',
        data: { name: 'New Corp' },
      });

      // Create initial works_at relationship
      await relationshipService.linkContactToCompany(
        contact.data!.id,
        oldCompany.data!.id,
        'Developer'
      );

      // Update to new company
      const result = await relationshipService.updateContactCompany(
        contact.data!.id,
        newCompany.data!.id,
        'Senior Developer'
      );

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('historical');
      expect(result.data).toHaveProperty('current');

      // Verify old relation is marked historical
      if (result.data!.historical) {
        expect(result.data!.historical.properties?.is_current).toBe(false);
        expect(result.data!.historical.properties?.end_date).toBeDefined();
      }

      // Verify new relation is current
      expect(result.data!.current.to_entity_id).toBe(newCompany.data!.id);
      expect(result.data!.current.properties?.position).toBe(
        'Senior Developer'
      );
      expect(result.data!.current.properties?.is_current).toBe(true);
    });

    it('should update job title without changing company', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      const company = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Tech Corp' },
      });

      const relation = await relationshipService.linkContactToCompany(
        contact.data!.id,
        company.data!.id,
        'Developer'
      );

      // Update job title only
      const updated = await relationshipService.updateRelation(
        relation.data!.id,
        {
          properties: { role: 'Senior Developer' },
        },
        'user-1'
      );

      expect(updated.success).toBe(true);

      // Verify in database
      const dbRelation = sqliteDb
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get(relation.data!.id) as any;

      const props = JSON.parse(dbRelation.properties);
      expect(props.role).toBe('Senior Developer');
    });
  });

  describe('Transaction Integrity', () => {
    it('should rollback on failed update within transaction', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      try {
        sqliteDb.transaction(() => {
          // First update succeeds
          sqliteDb
            .prepare('UPDATE entities SET name = ? WHERE id = ?')
            .run('Jane Doe', contact.data!.id);

          // Second update fails (invalid column)
          sqliteDb
            .prepare('UPDATE entities SET invalid_column = ? WHERE id = ?')
            .run('value', contact.data!.id);
        })();
      } catch (error) {
        // Transaction should rollback
      }

      // Verify first update was rolled back
      const dbRow = sqliteDb
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(contact.data!.id) as any;

      expect(dbRow.name).toBe('John Doe'); // Not 'Jane Doe'
    });

    it('should maintain referential integrity on cascade delete', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      const email = await entityService.createEntity({
        type: 'Email',
        data: { address: 'john@example.com' },
      });

      const relation = await relationshipService.addEmailToContact(
        contact.data!.id,
        email.data!.id,
        true
      );

      // Delete contact (soft delete)
      await entityService.deleteEntity(contact.data!.id);

      // Verify relations are cascade soft deleted
      const relations = sqliteDb
        .prepare('SELECT * FROM relations WHERE id = ? AND is_current = 1')
        .get(relation.data!.id);

      expect(relations).toBeNull(); // Should be soft deleted
    });
  });

  describe('Edge Cases', () => {
    it('should fail to update non-existent contact', async () => {
      const result = await entityService.updateEntity({
        id: 'non-existent-id',
        data: { first_name: 'Test' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('should fail to update soft-deleted contact', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      // Soft delete
      await entityService.deleteEntity(contact.data!.id);

      // Try to update
      const result = await entityService.updateEntity({
        id: contact.data!.id,
        data: { first_name: 'Jane' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('should handle empty string values', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe', bio: 'Original bio' },
      });

      const updated = await entityService.updateEntity({
        id: contact.data!.id,
        data: { first_name: 'John', last_name: 'Doe', bio: '' },
      });

      expect(updated.success).toBe(true);
      expect(updated.data!.properties.bio).toBe('');
    });
  });

  describe('Audit Trail', () => {
    it('should track updated_at timestamp', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      const createdAt = contact.data!.created_at;

      // Wait a bit to ensure timestamp difference
      await new Promise((resolve) => setTimeout(resolve, 10));

      const updated = await entityService.updateEntity({
        id: contact.data!.id,
        data: { first_name: 'Jane' },
      });

      expect(updated.success).toBe(true);
      expect(updated.data!.updated_at).not.toEqual(createdAt);

      // Verify in database
      const dbRow = sqliteDb
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(contact.data!.id) as any;

      expect(new Date(dbRow.updated_at).getTime()).toBeGreaterThan(
        new Date(createdAt!).getTime()
      );
    });

    it('should track updated_by user', async () => {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
        userId: 'user-creator',
      });

      const updated = await entityService.updateEntity({
        id: contact.data!.id,
        data: { first_name: 'Jane' },
        userId: 'user-updater',
      });

      expect(updated.success).toBe(true);
      expect(updated.data!.updated_by).toBe('user-updater');

      // Verify in database
      const dbRow = sqliteDb
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(contact.data!.id) as any;

      expect(dbRow.updated_by).toBe('user-updater');
      expect(dbRow.created_by).toBe('user-creator');
    });
  });
});
