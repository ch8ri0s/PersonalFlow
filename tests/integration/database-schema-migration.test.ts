import { jest } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import os from 'os';
import Database from 'better-sqlite3';
import { createMigrator } from '../../src/database/migrationConfig';

describe('Database Schema Migration Tests', () => {
  let tempDbPath: string;
  let db: Database.Database;
  let migrator: any;

  beforeEach(() => {
    // Create a temporary database for each test
    tempDbPath = path.join(os.tmpdir(), `test-migration-${Date.now()}.db`);
    db = new Database(tempDbPath);
    db.exec('PRAGMA foreign_keys = ON');
    migrator = createMigrator(db);
  });

  afterEach(() => {
    if (db) {
      db.close();
    }
    if (fs.existsSync(tempDbPath)) {
      fs.unlinkSync(tempDbPath);
    }
  });

  describe('Initial Schema Migration', () => {
    test('should run initial migration successfully', async () => {
      const pending = await migrator.pending();
      expect(pending.length).toBe(1);
      expect(pending[0].name).toBe('20250731000000-initial-graph-schema.ts');

      // Run the migration
      await migrator.up();

      // Verify no pending migrations
      const remainingPending = await migrator.pending();
      expect(remainingPending.length).toBe(0);

      // Verify executed migrations
      const executed = await migrator.executed();
      expect(executed.length).toBe(1);
      expect(executed[0]).toBe('20250731000000-initial-graph-schema.ts');
    });

    test('should create all required tables', async () => {
      await migrator.up();

      const tables = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != 'migrations'
        ORDER BY name
      `).all() as { name: string }[];

      const expectedTables = [
        'companies',
        'company_tags',
        'contact_methods',
        'contact_tags',
        'contacts',
        'employments',
        'entities',
        'positions',
        'relations',
        'relationships',
        'tags',
        'users'
      ];

      const actualTables = tables.map(t => t.name);
      expect(actualTables).toEqual(expectedTables);
    });

    test('should create all required indexes', async () => {
      await migrator.up();

      const indexes = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='index' AND name NOT LIKE 'sqlite_%'
        ORDER BY name
      `).all() as { name: string }[];

      const expectedIndexes = [
        'idx_companies_domain',
        'idx_companies_industry',
        'idx_companies_name',
        'idx_contact_methods_contact_id',
        'idx_contact_methods_method_type',
        'idx_contact_methods_primary',
        'idx_contact_methods_value',
        'idx_contact_tags_contact_id',
        'idx_contact_tags_tag_id',
        'idx_contact_tags_unique',
        'idx_contacts_created_at',
        'idx_contacts_last_contacted',
        'idx_contacts_name',
        'idx_company_tags_company_id',
        'idx_company_tags_tag_id',
        'idx_company_tags_unique',
        'idx_employments_company_id',
        'idx_employments_contact_id',
        'idx_employments_current',
        'idx_employments_position_id',
        'idx_employments_primary_current',
        'idx_employments_start_date',
        'idx_entities_name',
        'idx_entities_type',
        'idx_positions_category',
        'idx_positions_level',
        'idx_positions_title',
        'idx_relations_from',
        'idx_relations_to',
        'idx_relations_type',
        'idx_relations_unique',
        'idx_relationships_from',
        'idx_relationships_to',
        'idx_relationships_type',
        'idx_relationships_unique',
        'idx_tags_category',
        'idx_tags_name',
        'idx_users_email'
      ];

      const actualIndexes = indexes.map(i => i.name);
      expectedIndexes.forEach(expectedIndex => {
        expect(actualIndexes).toContain(expectedIndex);
      });
    });

    test('should enforce foreign key constraints', async () => {
      await migrator.up();

      // Test foreign key constraint on contact_methods -> contacts
      expect(() => {
        db.prepare('INSERT INTO contact_methods (id, contact_id, method_type, value) VALUES (?, ?, ?, ?)')
          .run('cm1', 'non-existent-contact', 'email', 'test@example.com');
      }).toThrow();

      // Test foreign key constraint on employments -> contacts and companies
      expect(() => {
        db.prepare('INSERT INTO employments (id, contact_id, company_id, start_date) VALUES (?, ?, ?, ?)')
          .run('emp1', 'non-existent-contact', 'non-existent-company', '2023-01-01');
      }).toThrow();
    });

    test('should enforce unique constraints', async () => {
      await migrator.up();

      // Test unique constraint on companies.name
      db.prepare('INSERT INTO companies (id, name) VALUES (?, ?)').run('comp1', 'Test Company');
      
      expect(() => {
        db.prepare('INSERT INTO companies (id, name) VALUES (?, ?)').run('comp2', 'Test Company');
      }).toThrow();

      // Test unique constraint on tags.name
      db.prepare('INSERT INTO tags (id, name, slug) VALUES (?, ?, ?)').run('tag1', 'Test Tag', 'test-tag');
      
      expect(() => {
        db.prepare('INSERT INTO tags (id, name, slug) VALUES (?, ?, ?)').run('tag2', 'Test Tag', 'test-tag-2');
      }).toThrow();
    });
  });

  describe('Schema Structure Validation', () => {
    beforeEach(async () => {
      await migrator.up();
    });

    test('contacts table should have correct structure', () => {
      const tableInfo = db.prepare('PRAGMA table_info(contacts)').all() as any[];
      
      const expectedColumns = [
        { name: 'id', type: 'TEXT', notnull: 1, pk: 1 },
        { name: 'first_name', type: 'TEXT', notnull: 1, pk: 0 },
        { name: 'last_name', type: 'TEXT', notnull: 1, pk: 0 },
        { name: 'display_name', type: 'TEXT', notnull: 0, pk: 0 },
        { name: 'notes', type: 'TEXT', notnull: 0, pk: 0 },
        { name: 'bio', type: 'TEXT', notnull: 0, pk: 0 },
        { name: 'last_contacted', type: 'DATETIME', notnull: 0, pk: 0 },
        { name: 'created_at', type: 'DATETIME', notnull: 0, pk: 0 },
        { name: 'updated_at', type: 'DATETIME', notnull: 0, pk: 0 }
      ];

      expectedColumns.forEach(expectedCol => {
        const actualCol = tableInfo.find(col => col.name === expectedCol.name);
        expect(actualCol).toBeDefined();
        expect(actualCol.type).toBe(expectedCol.type);
        expect(actualCol.notnull).toBe(expectedCol.notnull);
        expect(actualCol.pk).toBe(expectedCol.pk);
      });
    });

    test('contact_methods table should have correct structure', () => {
      const tableInfo = db.prepare('PRAGMA table_info(contact_methods)').all() as any[];
      
      const requiredColumns = ['id', 'contact_id', 'method_type', 'value', 'is_primary', 'is_verified', 'metadata'];
      
      requiredColumns.forEach(colName => {
        const column = tableInfo.find(col => col.name === colName);
        expect(column).toBeDefined();
      });

      // Check foreign key constraints
      const foreignKeys = db.prepare('PRAGMA foreign_key_list(contact_methods)').all() as any[];
      expect(foreignKeys.length).toBe(1);
      expect(foreignKeys[0].table).toBe('contacts');
      expect(foreignKeys[0].from).toBe('contact_id');
      expect(foreignKeys[0].to).toBe('id');
    });

    test('employments table should have correct relationships', () => {
      const foreignKeys = db.prepare('PRAGMA foreign_key_list(employments)').all() as any[];
      
      expect(foreignKeys.length).toBe(3); // contacts, companies, positions
      
      const contactFK = foreignKeys.find(fk => fk.table === 'contacts');
      const companyFK = foreignKeys.find(fk => fk.table === 'companies');
      const positionFK = foreignKeys.find(fk => fk.table === 'positions');
      
      expect(contactFK).toBeDefined();
      expect(companyFK).toBeDefined();
      expect(positionFK).toBeDefined();
    });

    test('graph entities and relations should be properly linked', () => {
      const relationsFKs = db.prepare('PRAGMA foreign_key_list(relations)').all() as any[];
      
      expect(relationsFKs.length).toBe(2);
      expect(relationsFKs.every(fk => fk.table === 'entities')).toBe(true);
      
      const fromFK = relationsFKs.find(fk => fk.from === 'from_entity_id');
      const toFK = relationsFKs.find(fk => fk.from === 'to_entity_id');
      
      expect(fromFK).toBeDefined();
      expect(toFK).toBeDefined();
    });
  });

  describe('Data Operations', () => {
    beforeEach(async () => {
      await migrator.up();
    });

    test('should support complete contact workflow', () => {
      // Create a user
      const userId = 'user-1';
      db.prepare('INSERT INTO users (id, email, encrypted_master_key) VALUES (?, ?, ?)')
        .run(userId, 'test@example.com', 'encrypted-key');

      // Create a company
      const companyId = 'company-1';
      db.prepare('INSERT INTO companies (id, name, domain) VALUES (?, ?, ?)')
        .run(companyId, 'Test Company', 'test.com');

      // Create a contact
      const contactId = 'contact-1';
      db.prepare('INSERT INTO contacts (id, first_name, last_name) VALUES (?, ?, ?)')
        .run(contactId, 'John', 'Doe');

      // Add contact methods
      db.prepare('INSERT INTO contact_methods (id, contact_id, method_type, value, is_primary) VALUES (?, ?, ?, ?, ?)')
        .run('cm-1', contactId, 'email', 'john@test.com', true);
      
      db.prepare('INSERT INTO contact_methods (id, contact_id, method_type, value) VALUES (?, ?, ?, ?)')
        .run('cm-2', contactId, 'phone', '+1234567890');

      // Create a position
      const positionId = 'pos-1';
      db.prepare('INSERT INTO positions (id, title, category, level) VALUES (?, ?, ?, ?)')
        .run(positionId, 'Software Engineer', 'Individual Contributor', 'Senior');

      // Add employment
      db.prepare(`INSERT INTO employments 
        (id, contact_id, company_id, position_id, custom_title, is_current, start_date) 
        VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run('emp-1', contactId, companyId, positionId, 'Senior Software Engineer', true, '2023-01-01');

      // Create tags
      const tagId = 'tag-1';
      db.prepare('INSERT INTO tags (id, name, slug, category) VALUES (?, ?, ?, ?)')
        .run(tagId, 'Tech', 'tech', 'skill');

      // Tag the contact
      db.prepare('INSERT INTO contact_tags (id, contact_id, tag_id, added_by, source) VALUES (?, ?, ?, ?, ?)')
        .run('ct-1', contactId, tagId, userId, 'manual');

      // Verify the complete workflow
      const contact = db.prepare(`
        SELECT c.*, cm.value as primary_email, co.name as company_name, p.title as position_title
        FROM contacts c
        LEFT JOIN contact_methods cm ON c.id = cm.contact_id AND cm.method_type = 'email' AND cm.is_primary = 1
        LEFT JOIN employments e ON c.id = e.contact_id AND e.is_current = 1
        LEFT JOIN companies co ON e.company_id = co.id
        LEFT JOIN positions p ON e.position_id = p.id
        WHERE c.id = ?
      `).get(contactId) as any;

      expect(contact.first_name).toBe('John');
      expect(contact.last_name).toBe('Doe');
      expect(contact.primary_email).toBe('john@test.com');
      expect(contact.company_name).toBe('Test Company');
      expect(contact.position_title).toBe('Software Engineer');

      // Verify tags
      const tags = db.prepare(`
        SELECT t.name, t.category
        FROM tags t
        JOIN contact_tags ct ON t.id = ct.tag_id
        WHERE ct.contact_id = ?
      `).all(contactId) as any[];

      expect(tags.length).toBe(1);
      expect(tags[0].name).toBe('Tech');
      expect(tags[0].category).toBe('skill');
    });

    test('should support graph entities and relations', () => {
      // Create entities
      const personEntityId = 'entity-person-1';
      const companyEntityId = 'entity-company-1';
      
      db.prepare('INSERT INTO entities (id, type, name, description) VALUES (?, ?, ?, ?)')
        .run(personEntityId, 'Person', 'John Doe', 'Software engineer');
      
      db.prepare('INSERT INTO entities (id, type, name, description) VALUES (?, ?, ?, ?)')
        .run(companyEntityId, 'Company', 'Test Corp', 'Technology company');

      // Create relation
      db.prepare(`INSERT INTO relations 
        (id, from_entity_id, to_entity_id, relation_type, confidence, properties) 
        VALUES (?, ?, ?, ?, ?, ?)`)
        .run('rel-1', personEntityId, companyEntityId, 'WORKS_AT', 0.95, 
             JSON.stringify({ role: 'Senior Engineer', department: 'Engineering' }));

      // Query the graph
      const graphQuery = db.prepare(`
        SELECT 
          e1.name as from_name, 
          e1.type as from_type,
          r.relation_type,
          e2.name as to_name,
          e2.type as to_type,
          r.confidence,
          r.properties
        FROM relations r
        JOIN entities e1 ON r.from_entity_id = e1.id
        JOIN entities e2 ON r.to_entity_id = e2.id
        WHERE r.id = ?
      `).get('rel-1') as any;

      expect(graphQuery.from_name).toBe('John Doe');
      expect(graphQuery.from_type).toBe('Person');
      expect(graphQuery.relation_type).toBe('WORKS_AT');
      expect(graphQuery.to_name).toBe('Test Corp');
      expect(graphQuery.to_type).toBe('Company');
      expect(graphQuery.confidence).toBe(0.95);
      
      const properties = JSON.parse(graphQuery.properties);
      expect(properties.role).toBe('Senior Engineer');
      expect(properties.department).toBe('Engineering');
    });
  });

  describe('Migration Rollback', () => {
    test('should rollback migration successfully', async () => {
      // Run the migration first
      await migrator.up();
      
      // Verify tables exist
      const tablesAfterUp = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != 'migrations'
      `).all();
      expect(tablesAfterUp.length).toBeGreaterThan(10);

      // Rollback the migration
      await migrator.down();

      // Verify tables are gone
      const tablesAfterDown = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != 'migrations'
      `).all();
      expect(tablesAfterDown.length).toBe(0);

      // Verify migration is no longer executed
      const executed = await migrator.executed();
      expect(executed.length).toBe(0);
    });
  });
});