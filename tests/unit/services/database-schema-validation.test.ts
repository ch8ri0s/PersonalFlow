import { jest } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import os from 'os';
import Database from 'better-sqlite3';

describe('Database Schema Validation Tests', () => {
  let tempDbPath: string;
  let db: Database.Database;

  beforeAll(async () => {
    // Create a database with the schema applied
    tempDbPath = path.join(os.tmpdir(), `test-schema-validation-${Date.now()}.db`);
    db = new Database(tempDbPath);
    db.exec('PRAGMA foreign_keys = ON');
    
    // Read and execute the migration SQL directly
    const migrationPath = path.join(__dirname, '../../../src/database/migrations/20250731000000-initial-graph-schema.ts');
    const migrationContent = fs.readFileSync(migrationPath, 'utf8');
    
    // Extract SQL from the migration file - more robust extraction
    const sqlMatch = migrationContent.match(/db\.exec\(\s*`([\s\S]*?)(?:`\s*\))/);
    if (sqlMatch) {
      const sql = sqlMatch[1];
      console.log('🔧 Executing migration SQL...');
      db.exec(sql);
      console.log('✅ Migration SQL executed successfully');
      
      // Verify tables were created
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
      console.log('📊 Created tables:', tables.map((t: any) => t.name).join(', '));
    } else {
      console.error('❌ Could not extract SQL from migration file');
      console.log('Migration content preview:', migrationContent.substring(0, 500));
    }
  });

  afterAll(() => {
    if (db) {
      db.close();
    }
    if (fs.existsSync(tempDbPath)) {
      fs.unlinkSync(tempDbPath);
    }
  });

  describe('DBML Specification Compliance', () => {
    test('should match DBML core entities specification', () => {
      const users = db.prepare('PRAGMA table_info(users)').all() as any[];
      const contacts = db.prepare('PRAGMA table_info(contacts)').all() as any[];
      const companies = db.prepare('PRAGMA table_info(companies)').all() as any[];

      // Users table validation
      const expectedUserColumns = [
        'id', 'email', 'name', 'role', 'avatar_url', 'language', 
        'timezone', 'theme', 'encrypted_master_key', 'biometric_enabled',
        'last_login_at', 'is_active', 'created_at', 'updated_at'
      ];
      
      expectedUserColumns.forEach(col => {
        expect(users.find(c => c.name === col)).toBeDefined();
      });

      // Contacts table validation
      const expectedContactColumns = [
        'id', 'first_name', 'last_name', 'display_name', 'notes', 
        'bio', 'last_contacted', 'created_at', 'updated_at'
      ];
      
      expectedContactColumns.forEach(col => {
        expect(contacts.find(c => c.name === col)).toBeDefined();
      });

      // Companies table validation
      const expectedCompanyColumns = [
        'id', 'name', 'display_name', 'description', 'domain', 'website',
        'industry', 'sector', 'size_range', 'founded_year', 'headquarters_location',
        'logo_url', 'linkedin_url', 'is_active', 'created_at', 'updated_at'
      ];
      
      expectedCompanyColumns.forEach(col => {
        expect(companies.find(c => c.name === col)).toBeDefined();
      });
    });

    test('should have correct contact methods unified structure', () => {
      const contactMethods = db.prepare('PRAGMA table_info(contact_methods)').all() as any[];
      
      const expectedColumns = [
        'id', 'contact_id', 'method_type', 'subtype', 'value',
        'label', 'is_primary', 'is_verified', 'metadata',
        'created_at', 'updated_at'
      ];
      
      expectedColumns.forEach(col => {
        expect(contactMethods.find(c => c.name === col)).toBeDefined();
      });

      // Verify foreign key to contacts
      const foreignKeys = db.prepare('PRAGMA foreign_key_list(contact_methods)').all() as any[];
      expect(foreignKeys.length).toBe(1);
      expect(foreignKeys[0].table).toBe('contacts');
    });

    test('should have employment history with positions normalization', () => {
      const positions = db.prepare('PRAGMA table_info(positions)').all() as any[];
      const employments = db.prepare('PRAGMA table_info(employments)').all() as any[];

      // Positions table
      const expectedPositionColumns = [
        'id', 'title', 'category', 'level', 'function', 'alternative_titles', 'created_at'
      ];
      
      expectedPositionColumns.forEach(col => {
        expect(positions.find(c => c.name === col)).toBeDefined();
      });

      // Employments table
      const expectedEmploymentColumns = [
        'id', 'contact_id', 'company_id', 'position_id', 'custom_title',
        'department', 'location', 'employment_type', 'start_date', 'end_date',
        'is_current', 'is_primary', 'description', 'achievements',
        'reason_for_leaving', 'verified_source', 'confidence_score',
        'created_at', 'updated_at'
      ];
      
      expectedEmploymentColumns.forEach(col => {
        expect(employments.find(c => c.name === col)).toBeDefined();
      });

      // Verify foreign keys
      const employmentFKs = db.prepare('PRAGMA foreign_key_list(employments)').all() as any[];
      expect(employmentFKs.length).toBe(3); // contacts, companies, positions
    });

    test('should have flexible tagging system', () => {
      const tags = db.prepare('PRAGMA table_info(tags)').all() as any[];
      const contactTags = db.prepare('PRAGMA table_info(contact_tags)').all() as any[];
      const companyTags = db.prepare('PRAGMA table_info(company_tags)').all() as any[];

      // Tags table
      const expectedTagColumns = [
        'id', 'name', 'slug', 'category', 'color', 'description',
        'is_system', 'created_at', 'updated_at'
      ];
      
      expectedTagColumns.forEach(col => {
        expect(tags.find(c => c.name === col)).toBeDefined();
      });

      // Contact tags junction
      const expectedContactTagColumns = [
        'id', 'contact_id', 'tag_id', 'added_by', 'confidence_score',
        'source', 'created_at'
      ];
      
      expectedContactTagColumns.forEach(col => {
        expect(contactTags.find(c => c.name === col)).toBeDefined();
      });

      // Company tags junction  
      const expectedCompanyTagColumns = [
        'id', 'company_id', 'tag_id', 'added_by', 'confidence_score',
        'source', 'created_at'
      ];
      
      expectedCompanyTagColumns.forEach(col => {
        expect(companyTags.find(c => c.name === col)).toBeDefined();
      });
    });

    test('should have graph entities and relations for advanced queries', () => {
      const entities = db.prepare('PRAGMA table_info(entities)').all() as any[];
      const relations = db.prepare('PRAGMA table_info(relations)').all() as any[];

      // Entities table
      const expectedEntityColumns = [
        'id', 'type', 'name', 'description', 'properties', 'embedding',
        'created_at', 'updated_at'
      ];
      
      expectedEntityColumns.forEach(col => {
        expect(entities.find(c => c.name === col)).toBeDefined();
      });

      // Relations table
      const expectedRelationColumns = [
        'id', 'from_entity_id', 'to_entity_id', 'relation_type',
        'properties', 'confidence', 'start_date', 'end_date', 'created_at'
      ];
      
      expectedRelationColumns.forEach(col => {
        expect(relations.find(c => c.name === col)).toBeDefined();
      });

      // Verify self-referential foreign keys on entities
      const relationFKs = db.prepare('PRAGMA foreign_key_list(relations)').all() as any[];
      expect(relationFKs.length).toBe(2);
      expect(relationFKs.every(fk => fk.table === 'entities')).toBe(true);
    });

    test('should have contact-to-contact relationships', () => {
      const relationships = db.prepare('PRAGMA table_info(relationships)').all() as any[];

      const expectedColumns = [
        'id', 'from_contact_id', 'to_contact_id', 'relationship_type',
        'strength', 'context', 'start_date', 'end_date', 'is_active',
        'metadata', 'created_at', 'updated_at'
      ];
      
      expectedColumns.forEach(col => {
        expect(relationships.find(c => c.name === col)).toBeDefined();
      });

      // Verify foreign keys to contacts table
      const relationshipFKs = db.prepare('PRAGMA foreign_key_list(relationships)').all() as any[];
      expect(relationshipFKs.length).toBe(2);
      expect(relationshipFKs.every(fk => fk.table === 'contacts')).toBe(true);
    });
  });

  describe('Performance Index Validation', () => {
    test('should have all essential indexes for optimal performance', () => {
      const indexes = db.prepare(`
        SELECT name, tbl_name, sql FROM sqlite_master 
        WHERE type='index' AND name NOT LIKE 'sqlite_%'
        ORDER BY name
      `).all() as any[];

      // Core entity indexes
      expect(indexes.find(i => i.name === 'idx_contacts_name')).toBeDefined();
      expect(indexes.find(i => i.name === 'idx_contacts_created_at')).toBeDefined();
      expect(indexes.find(i => i.name === 'idx_contacts_last_contacted')).toBeDefined();
      
      expect(indexes.find(i => i.name === 'idx_companies_name')).toBeDefined();
      expect(indexes.find(i => i.name === 'idx_companies_domain')).toBeDefined();
      expect(indexes.find(i => i.name === 'idx_companies_industry')).toBeDefined();
      
      expect(indexes.find(i => i.name === 'idx_users_email')).toBeDefined();

      // Contact methods indexes
      expect(indexes.find(i => i.name === 'idx_contact_methods_contact_id')).toBeDefined();
      expect(indexes.find(i => i.name === 'idx_contact_methods_method_type')).toBeDefined();
      expect(indexes.find(i => i.name === 'idx_contact_methods_value')).toBeDefined();
      expect(indexes.find(i => i.name === 'idx_contact_methods_primary')).toBeDefined();

      // Employment indexes
      expect(indexes.find(i => i.name === 'idx_employments_contact_id')).toBeDefined();
      expect(indexes.find(i => i.name === 'idx_employments_company_id')).toBeDefined();
      expect(indexes.find(i => i.name === 'idx_employments_current')).toBeDefined();
      expect(indexes.find(i => i.name === 'idx_employments_primary_current')).toBeDefined();

      // Graph indexes
      expect(indexes.find(i => i.name === 'idx_entities_type')).toBeDefined();
      expect(indexes.find(i => i.name === 'idx_entities_name')).toBeDefined();
      expect(indexes.find(i => i.name === 'idx_relations_from')).toBeDefined();
      expect(indexes.find(i => i.name === 'idx_relations_to')).toBeDefined();
      expect(indexes.find(i => i.name === 'idx_relations_type')).toBeDefined();

      // Tag indexes
      expect(indexes.find(i => i.name === 'idx_tags_name')).toBeDefined();
      expect(indexes.find(i => i.name === 'idx_contact_tags_contact_id')).toBeDefined();
      expect(indexes.find(i => i.name === 'idx_contact_tags_tag_id')).toBeDefined();
    });

    test('should have composite indexes for complex queries', () => {
      const indexes = db.prepare(`
        SELECT name, sql FROM sqlite_master 
        WHERE type='index' AND name NOT LIKE 'sqlite_%'
      `).all() as any[];

      // Find composite indexes
      const compositeIndexes = indexes.filter(i => 
        i.sql && i.sql.includes(',')
      );

      expect(compositeIndexes.length).toBeGreaterThan(0);

      // Verify specific composite indexes
      const nameIndex = indexes.find(i => i.name === 'idx_contacts_name');
      expect(nameIndex.sql).toContain('first_name');
      expect(nameIndex.sql).toContain('last_name');

      const primaryCurrentIndex = indexes.find(i => i.name === 'idx_employments_primary_current');
      expect(primaryCurrentIndex.sql).toContain('contact_id');
      expect(primaryCurrentIndex.sql).toContain('is_current');
      expect(primaryCurrentIndex.sql).toContain('is_primary');
    });
  });

  describe('Data Integrity Constraints', () => {
    test('should enforce unique constraints correctly', () => {
      // Test companies.name uniqueness
      db.prepare('INSERT INTO companies (id, name) VALUES (?, ?)').run('comp1', 'Unique Company');
      
      expect(() => {
        db.prepare('INSERT INTO companies (id, name) VALUES (?, ?)').run('comp2', 'Unique Company');
      }).toThrow(/UNIQUE constraint failed/);

      // Test tags.name uniqueness
      db.prepare('INSERT INTO tags (id, name, slug) VALUES (?, ?, ?)').run('tag1', 'Unique Tag', 'unique-tag');
      
      expect(() => {
        db.prepare('INSERT INTO tags (id, name, slug) VALUES (?, ?, ?)').run('tag2', 'Unique Tag', 'unique-tag-2');
      }).toThrow(/UNIQUE constraint failed/);

      // Test tags.slug uniqueness
      expect(() => {
        db.prepare('INSERT INTO tags (id, name, slug) VALUES (?, ?, ?)').run('tag3', 'Another Tag', 'unique-tag');
      }).toThrow(/UNIQUE constraint failed/);
    });

    test('should enforce junction table unique constraints', () => {
      // Setup test data
      const contactId = 'test-contact-1';
      const tagId = 'test-tag-1';
      
      db.prepare('INSERT INTO contacts (id, first_name, last_name) VALUES (?, ?, ?)')
        .run(contactId, 'Test', 'Contact');
      
      db.prepare('INSERT INTO tags (id, name, slug) VALUES (?, ?, ?)')
        .run(tagId, 'Test Tag', 'test-tag');

      // First tag assignment should work
      db.prepare('INSERT INTO contact_tags (id, contact_id, tag_id) VALUES (?, ?, ?)')
        .run('ct1', contactId, tagId);

      // Duplicate tag assignment should fail
      expect(() => {
        db.prepare('INSERT INTO contact_tags (id, contact_id, tag_id) VALUES (?, ?, ?)')
          .run('ct2', contactId, tagId);
      }).toThrow(/UNIQUE constraint failed/);
    });

    test('should enforce cascade deletes correctly', () => {
      // Setup test data
      const contactId = 'cascade-contact-1';
      const companyId = 'cascade-company-1';
      
      db.prepare('INSERT INTO contacts (id, first_name, last_name) VALUES (?, ?, ?)')
        .run(contactId, 'Cascade', 'Test');
      
      db.prepare('INSERT INTO companies (id, name) VALUES (?, ?)')
        .run(companyId, 'Cascade Company');

      // Add contact method
      db.prepare('INSERT INTO contact_methods (id, contact_id, method_type, value) VALUES (?, ?, ?, ?)')
        .run('cm-cascade-1', contactId, 'email', 'cascade@test.com');

      // Add employment
      db.prepare('INSERT INTO employments (id, contact_id, company_id, start_date) VALUES (?, ?, ?, ?)')
        .run('emp-cascade-1', contactId, companyId, '2023-01-01');

      // Verify related records exist
      const contactMethods = db.prepare('SELECT COUNT(*) as count FROM contact_methods WHERE contact_id = ?')
        .get(contactId) as any;
      expect(contactMethods.count).toBe(1);

      const employments = db.prepare('SELECT COUNT(*) as count FROM employments WHERE contact_id = ?')
        .get(contactId) as any;
      expect(employments.count).toBe(1);

      // Delete contact - should cascade
      db.prepare('DELETE FROM contacts WHERE id = ?').run(contactId);

      // Verify cascaded deletes
      const remainingContactMethods = db.prepare('SELECT COUNT(*) as count FROM contact_methods WHERE contact_id = ?')
        .get(contactId) as any;
      expect(remainingContactMethods.count).toBe(0);

      const remainingEmployments = db.prepare('SELECT COUNT(*) as count FROM employments WHERE contact_id = ?')
        .get(contactId) as any;
      expect(remainingEmployments.count).toBe(0);
    });
  });

  describe('JSON Field Support', () => {
    test('should support JSON in metadata fields', () => {
      const contactId = 'json-test-contact';
      const metadata = {
        source: 'linkedin',
        confidence: 0.95,
        extracted_fields: ['title', 'company'],
        last_updated: new Date().toISOString()
      };

      db.prepare('INSERT INTO contacts (id, first_name, last_name) VALUES (?, ?, ?)')
        .run(contactId, 'JSON', 'Test');

      db.prepare('INSERT INTO contact_methods (id, contact_id, method_type, value, metadata) VALUES (?, ?, ?, ?, ?)')
        .run('cm-json-1', contactId, 'email', 'json@test.com', JSON.stringify(metadata));

      const result = db.prepare('SELECT metadata FROM contact_methods WHERE id = ?')
        .get('cm-json-1') as any;

      const parsedMetadata = JSON.parse(result.metadata);
      expect(parsedMetadata.source).toBe('linkedin');
      expect(parsedMetadata.confidence).toBe(0.95);
      expect(parsedMetadata.extracted_fields).toEqual(['title', 'company']);
    });

    test('should support JSON in entity properties', () => {
      const entityId = 'json-entity-1';
      const properties = {
        location: 'San Francisco, CA',
        skills: ['JavaScript', 'Python', 'React'],
        experience_years: 5,
        certifications: [
          { name: 'AWS Certified', year: 2023 },
          { name: 'React Expert', year: 2022 }
        ]
      };

      db.prepare('INSERT INTO entities (id, type, name, properties) VALUES (?, ?, ?, ?)')
        .run(entityId, 'Person', 'JSON Entity Test', JSON.stringify(properties));

      const result = db.prepare('SELECT properties FROM entities WHERE id = ?')
        .get(entityId) as any;

      const parsedProperties = JSON.parse(result.properties);
      expect(parsedProperties.location).toBe('San Francisco, CA');
      expect(parsedProperties.skills).toEqual(['JavaScript', 'Python', 'React']);
      expect(parsedProperties.certifications).toHaveLength(2);
    });
  });

  describe('Graph Query Capabilities', () => {
    beforeEach(() => {
      // Clean up for each test
      db.prepare('DELETE FROM relations').run();
      db.prepare('DELETE FROM entities').run();
    });

    test('should support complex graph traversal queries', () => {
      // Create a small graph: Person -> Company -> Industry
      const personId = 'person-1';
      const companyId = 'company-1';
      const industryId = 'industry-1';

      db.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)')
        .run(personId, 'Person', 'Alice Johnson');
      
      db.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)')
        .run(companyId, 'Company', 'TechCorp');
      
      db.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)')
        .run(industryId, 'Industry', 'Technology');

      // Create relations
      db.prepare('INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, confidence) VALUES (?, ?, ?, ?, ?)')
        .run('rel-1', personId, companyId, 'WORKS_AT', 0.9);
      
      db.prepare('INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, confidence) VALUES (?, ?, ?, ?, ?)')
        .run('rel-2', companyId, industryId, 'OPERATES_IN', 0.95);

      // Query for 2-hop relationships
      const twoHopQuery = db.prepare(`
        SELECT DISTINCT
          e1.name as person_name,
          e3.name as industry_name,
          r1.relation_type as first_relation,
          r2.relation_type as second_relation
        FROM entities e1
        JOIN relations r1 ON e1.id = r1.from_entity_id
        JOIN entities e2 ON r1.to_entity_id = e2.id
        JOIN relations r2 ON e2.id = r2.from_entity_id
        JOIN entities e3 ON r2.to_entity_id = e3.id
        WHERE e1.type = 'Person' AND e3.type = 'Industry'
      `).all() as any[];

      expect(twoHopQuery.length).toBe(1);
      expect(twoHopQuery[0].person_name).toBe('Alice Johnson');
      expect(twoHopQuery[0].industry_name).toBe('Technology');
      expect(twoHopQuery[0].first_relation).toBe('WORKS_AT');
      expect(twoHopQuery[0].second_relation).toBe('OPERATES_IN');
    });
  });
});