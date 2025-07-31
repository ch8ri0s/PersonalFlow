import { jest } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import os from 'os';
import Database from 'better-sqlite3';
import { DatabaseConnectionService } from '../../../src/services/database/core/DatabaseConnectionService';
import { createMigrator } from '../../../src/database/migrationConfig';

describe('DatabaseService with New Schema', () => {
  let tempDbPath: string;
  let dbService: DatabaseConnectionService;

  beforeEach(async () => {
    // Create a temporary database for each test
    tempDbPath = path.join(os.tmpdir(), `test-db-service-${Date.now()}.db`);
    
    // Initialize the service with the temp path
    dbService = new DatabaseConnectionService();
    dbService.setDatabasePaths(tempDbPath);
    
    await dbService.initialize();
    
    // Run migrations to set up the schema
    const db = dbService.getDatabase();
    const migrator = createMigrator(db);
    await migrator.up();
  });

  afterEach(async () => {
    if (dbService && dbService.isConnected()) {
      dbService.close();
    }
    if (fs.existsSync(tempDbPath)) {
      fs.unlinkSync(tempDbPath);
    }
  });

  describe('Schema Integration', () => {
    test('should work with the new contacts table structure', async () => {
      const db = dbService.getDatabase();
      
      // Insert a test contact using the new schema
      const contactId = 'test-contact-1';
      db.prepare(`
        INSERT INTO contacts (id, first_name, last_name, display_name, bio) 
        VALUES (?, ?, ?, ?, ?)
      `).run(contactId, 'John', 'Doe', 'John Doe', 'Software engineer');

      // Query the contact
      const contact = db.prepare('SELECT * FROM contacts WHERE id = ?').get(contactId) as any;
      
      expect(contact).toBeDefined();
      expect(contact.first_name).toBe('John');
      expect(contact.last_name).toBe('Doe');
      expect(contact.display_name).toBe('John Doe');
      expect(contact.bio).toBe('Software engineer');
      expect(contact.created_at).toBeDefined();
      expect(contact.updated_at).toBeDefined();
    });

    test('should work with the unified contact_methods table', async () => {
      const db = dbService.getDatabase();
      
      // First create a contact
      const contactId = 'test-contact-2';
      db.prepare('INSERT INTO contacts (id, first_name, last_name) VALUES (?, ?, ?)')
        .run(contactId, 'Jane', 'Smith');

      // Add various contact methods
      const methods = [
        { id: 'cm-1', type: 'email', subtype: 'work', value: 'jane@company.com', is_primary: true },
        { id: 'cm-2', type: 'email', subtype: 'personal', value: 'jane@gmail.com', is_primary: false },
        { id: 'cm-3', type: 'phone', subtype: 'mobile', value: '+1234567890', is_primary: true },
        { id: 'cm-4', type: 'address', subtype: 'work', value: '123 Main St, City, State', is_primary: false },
        { id: 'cm-5', type: 'social', subtype: 'linkedin', value: 'https://linkedin.com/in/janesmith', is_primary: false }
      ];

      methods.forEach(method => {
        db.prepare(`
          INSERT INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary) 
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(method.id, contactId, method.type, method.subtype, method.value, method.is_primary ? 1 : 0);
      });

      // Query contact methods
      const contactMethods = db.prepare(`
        SELECT * FROM contact_methods 
        WHERE contact_id = ? 
        ORDER BY method_type, is_primary DESC
      `).all(contactId) as any[];

      expect(contactMethods).toHaveLength(5);
      
      // Verify email methods
      const emails = contactMethods.filter(cm => cm.method_type === 'email');
      expect(emails).toHaveLength(2);
      expect(emails.find(e => e.is_primary === 1)?.value).toBe('jane@company.com');
      expect(emails.find(e => e.is_primary === 0)?.value).toBe('jane@gmail.com');

      // Verify phone method
      const phones = contactMethods.filter(cm => cm.method_type === 'phone');
      expect(phones).toHaveLength(1);
      expect(phones[0].value).toBe('+1234567890');
      expect(phones[0].subtype).toBe('mobile');

      // Verify social method
      const socials = contactMethods.filter(cm => cm.method_type === 'social');
      expect(socials).toHaveLength(1);
      expect(socials[0].subtype).toBe('linkedin');
    });

    test('should work with employment history and normalized positions', async () => {
      const db = dbService.getDatabase();
      
      // Create test entities
      const contactId = 'test-contact-3';
      const companyId = 'test-company-1';
      const positionId = 'test-position-1';

      db.prepare('INSERT INTO contacts (id, first_name, last_name) VALUES (?, ?, ?)')
        .run(contactId, 'Bob', 'Johnson');

      db.prepare('INSERT INTO companies (id, name, domain, industry) VALUES (?, ?, ?, ?)')
        .run(companyId, 'TechCorp Inc', 'techcorp.com', 'Technology');

      db.prepare('INSERT INTO positions (id, title, category, level, function) VALUES (?, ?, ?, ?, ?)')
        .run(positionId, 'Software Engineer', 'Individual Contributor', 'Senior', 'Engineering');

      // Add employment history
      const employmentId = 'test-employment-1';
      db.prepare(`
        INSERT INTO employments (
          id, contact_id, company_id, position_id, custom_title, 
          department, is_current, is_primary, start_date, 
          description, verified_source, confidence_score
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        employmentId, contactId, companyId, positionId, 'Senior Software Engineer',
        'Platform Engineering', 1, 1, '2023-01-01',
        'Leading platform development initiatives', 'linkedin', 0.95
      );

      // Query employment with joins
      const employment = db.prepare(`
        SELECT 
          e.*,
          c.name as company_name,
          c.domain as company_domain,
          p.title as position_title,
          p.category as position_category,
          p.level as position_level
        FROM employments e
        JOIN companies c ON e.company_id = c.id
        JOIN positions p ON e.position_id = p.id
        WHERE e.contact_id = ? AND e.is_current = 1
      `).get(contactId) as any;

      expect(employment).toBeDefined();
      expect(employment.company_name).toBe('TechCorp Inc');
      expect(employment.company_domain).toBe('techcorp.com');
      expect(employment.position_title).toBe('Software Engineer');
      expect(employment.custom_title).toBe('Senior Software Engineer');
      expect(employment.department).toBe('Platform Engineering');
      expect(employment.is_current).toBe(1);
      expect(employment.is_primary).toBe(1);
      expect(employment.confidence_score).toBe(0.95);
      expect(employment.verified_source).toBe('linkedin');
    });

    test('should work with the flexible tagging system', async () => {
      const db = dbService.getDatabase();
      
      // Create test entities
      const contactId = 'test-contact-4';
      const companyId = 'test-company-2';
      const userId = 'test-user-1';

      db.prepare('INSERT INTO contacts (id, first_name, last_name) VALUES (?, ?, ?)')
        .run(contactId, 'Alice', 'Wilson');

      db.prepare('INSERT INTO companies (id, name) VALUES (?, ?)')
        .run(companyId, 'StartupCorp');

      db.prepare('INSERT INTO users (id, email, encrypted_master_key) VALUES (?, ?, ?)')
        .run(userId, 'user@test.com', 'encrypted-key');

      // Create various tags
      const tags = [
        { id: 'tag-1', name: 'JavaScript', slug: 'javascript', category: 'skill', color: '#f7df1e' },
        { id: 'tag-2', name: 'React', slug: 'react', category: 'skill', color: '#61dafb' },
        { id: 'tag-3', name: 'Senior', slug: 'senior', category: 'level', color: '#28a745' },
        { id: 'tag-4', name: 'Remote', slug: 'remote', category: 'work_style', color: '#6c757d' },
        { id: 'tag-5', name: 'Startup', slug: 'startup', category: 'company_type', color: '#e83e8c' }
      ];

      tags.forEach(tag => {
        db.prepare(`
          INSERT INTO tags (id, name, slug, category, color, is_system) 
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(tag.id, tag.name, tag.slug, tag.category, tag.color, 0);
      });

      // Tag the contact
      const contactTagData = [
        { tag_id: 'tag-1', confidence: 0.9, source: 'linkedin' },
        { tag_id: 'tag-2', confidence: 0.85, source: 'manual' },
        { tag_id: 'tag-3', confidence: 1.0, source: 'manual' },
        { tag_id: 'tag-4', confidence: 0.7, source: 'ai_suggested' }
      ];

      contactTagData.forEach((ct, index) => {
        db.prepare(`
          INSERT INTO contact_tags (id, contact_id, tag_id, added_by, confidence_score, source) 
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(`ct-${index + 1}`, contactId, ct.tag_id, userId, ct.confidence, ct.source);
      });

      // Tag the company
      db.prepare(`
        INSERT INTO company_tags (id, company_id, tag_id, added_by, confidence_score, source) 
        VALUES (?, ?, ?, ?, ?, ?)
      `).run('cot-1', companyId, 'tag-5', userId, 0.95, 'manual');

      // Query tagged contact
      const contactTags = db.prepare(`
        SELECT 
          t.name as tag_name,
          t.category as tag_category,
          t.color as tag_color,
          ct.confidence_score,
          ct.source
        FROM contact_tags ct
        JOIN tags t ON ct.tag_id = t.id
        WHERE ct.contact_id = ?
        ORDER BY ct.confidence_score DESC
      `).all(contactId) as any[];

      expect(contactTags).toHaveLength(4);
      expect(contactTags[0].tag_name).toBe('Senior'); // Highest confidence
      expect(contactTags[0].confidence_score).toBe(1.0);
      expect(contactTags.find(ct => ct.tag_name === 'JavaScript')?.confidence_score).toBe(0.9);
      expect(contactTags.find(ct => ct.tag_name === 'Remote')?.source).toBe('ai_suggested');

      // Query tagged company
      const companyTags = db.prepare(`
        SELECT 
          t.name as tag_name,
          t.category as tag_category,
          cot.confidence_score,
          cot.source
        FROM company_tags cot
        JOIN tags t ON cot.tag_id = t.id
        WHERE cot.company_id = ?
      `).all(companyId) as any[];

      expect(companyTags).toHaveLength(1);
      expect(companyTags[0].tag_name).toBe('Startup');
      expect(companyTags[0].tag_category).toBe('company_type');
    });

    test('should work with graph entities and relations', async () => {
      const db = dbService.getDatabase();
      
      // Create entities
      const entities = [
        { id: 'ent-1', type: 'Person', name: 'Charlie Brown', description: 'Product Manager' },
        { id: 'ent-2', type: 'Company', name: 'InnovateCorp', description: 'AI/ML startup' },
        { id: 'ent-3', type: 'Project', name: 'ML Platform', description: 'Machine learning infrastructure' },
        { id: 'ent-4', type: 'Technology', name: 'Python', description: 'Programming language' }
      ];

      entities.forEach(entity => {
        const properties = JSON.stringify({
          source: 'manual',
          created_by: 'test-user',
          metadata: { version: 1 }
        });

        db.prepare(`
          INSERT INTO entities (id, type, name, description, properties) 
          VALUES (?, ?, ?, ?, ?)
        `).run(entity.id, entity.type, entity.name, entity.description, properties);
      });

      // Create relations
      const relations = [
        { 
          id: 'rel-1', 
          from: 'ent-1', 
          to: 'ent-2', 
          type: 'WORKS_AT', 
          confidence: 0.95,
          properties: { role: 'Product Manager', start_date: '2023-01-01' }
        },
        { 
          id: 'rel-2', 
          from: 'ent-1', 
          to: 'ent-3', 
          type: 'MANAGES', 
          confidence: 0.9,
          properties: { responsibility: 'Product roadmap' }
        },
        { 
          id: 'rel-3', 
          from: 'ent-3', 
          to: 'ent-4', 
          type: 'USES_TECHNOLOGY', 
          confidence: 0.8,
          properties: { usage_level: 'primary' }
        }
      ];

      relations.forEach(relation => {
        db.prepare(`
          INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, confidence, properties) 
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          relation.id, 
          relation.from, 
          relation.to, 
          relation.type, 
          relation.confidence, 
          JSON.stringify(relation.properties)
        );
      });

      // Query graph relationships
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
        ORDER BY r.confidence DESC
      `).all() as any[];

      expect(graphQuery).toHaveLength(3);
      
      const worksAtRelation = graphQuery.find(r => r.relation_type === 'WORKS_AT');
      expect(worksAtRelation.from_name).toBe('Charlie Brown');
      expect(worksAtRelation.to_name).toBe('InnovateCorp');
      expect(worksAtRelation.confidence).toBe(0.95);
      
      const properties = JSON.parse(worksAtRelation.properties);
      expect(properties.role).toBe('Product Manager');

      // Test graph traversal query
      const traversalQuery = db.prepare(`
        SELECT DISTINCT
          e1.name as person,
          e3.name as technology,
          r1.relation_type as person_to_project,
          r2.relation_type as project_to_tech
        FROM entities e1
        JOIN relations r1 ON e1.id = r1.from_entity_id
        JOIN entities e2 ON r1.to_entity_id = e2.id
        JOIN relations r2 ON e2.id = r2.from_entity_id
        JOIN entities e3 ON r2.to_entity_id = e3.id
        WHERE e1.type = 'Person' AND e3.type = 'Technology'
      `).all() as any[];

      expect(traversalQuery).toHaveLength(1);
      expect(traversalQuery[0].person).toBe('Charlie Brown');
      expect(traversalQuery[0].technology).toBe('Python');
      expect(traversalQuery[0].person_to_project).toBe('MANAGES');
      expect(traversalQuery[0].project_to_tech).toBe('USES_TECHNOLOGY');
    });

    test('should work with contact-to-contact relationships', async () => {
      const db = dbService.getDatabase();
      
      // Create test contacts
      const contacts = [
        { id: 'contact-rel-1', first_name: 'David', last_name: 'Manager' },
        { id: 'contact-rel-2', first_name: 'Emily', last_name: 'Developer' },
        { id: 'contact-rel-3', first_name: 'Frank', last_name: 'Analyst' }
      ];

      contacts.forEach(contact => {
        db.prepare('INSERT INTO contacts (id, first_name, last_name) VALUES (?, ?, ?)')
          .run(contact.id, contact.first_name, contact.last_name);
      });

      // Create relationships
      const relationships = [
        {
          id: 'relationship-1',
          from: 'contact-rel-1',
          to: 'contact-rel-2',
          type: 'MANAGES',
          strength: 'strong',
          context: 'Direct reporting relationship',
          metadata: { hierarchy_level: 1, frequency: 'daily' }
        },
        {
          id: 'relationship-2',
          from: 'contact-rel-1',
          to: 'contact-rel-3',
          type: 'MANAGES',
          strength: 'medium',
          context: 'Cross-functional collaboration',
          metadata: { hierarchy_level: 1, frequency: 'weekly' }
        },
        {
          id: 'relationship-3',
          from: 'contact-rel-2',
          to: 'contact-rel-3',
          type: 'COLLABORATES_WITH',
          strength: 'strong',
          context: 'Same project team',
          metadata: { project: 'ML Platform', frequency: 'daily' }
        }
      ];

      relationships.forEach(rel => {
        db.prepare(`
          INSERT INTO relationships (
            id, from_contact_id, to_contact_id, relationship_type, 
            strength, context, is_active, metadata
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          rel.id, rel.from, rel.to, rel.type, 
          rel.strength, rel.context, 1, JSON.stringify(rel.metadata)
        );
      });

      // Query relationships
      const relationshipQuery = db.prepare(`
        SELECT 
          c1.first_name || ' ' || c1.last_name as from_person,
          r.relationship_type,
          c2.first_name || ' ' || c2.last_name as to_person,
          r.strength,
          r.context,
          r.metadata
        FROM relationships r
        JOIN contacts c1 ON r.from_contact_id = c1.id
        JOIN contacts c2 ON r.to_contact_id = c2.id
        WHERE r.is_active = 1
        ORDER BY r.relationship_type, r.strength DESC
      `).all() as any[];

      expect(relationshipQuery).toHaveLength(3);
      
      const managesRelations = relationshipQuery.filter(r => r.relationship_type === 'MANAGES');
      expect(managesRelations).toHaveLength(2);
      expect(managesRelations.every(r => r.from_person === 'David Manager')).toBe(true);

      const collaboratesRelation = relationshipQuery.find(r => r.relationship_type === 'COLLABORATES_WITH');
      expect(collaboratesRelation.from_person).toBe('Emily Developer');
      expect(collaboratesRelation.to_person).toBe('Frank Analyst');
      expect(collaboratesRelation.strength).toBe('strong');
      
      const metadata = JSON.parse(collaboratesRelation.metadata);
      expect(metadata.project).toBe('ML Platform');
      expect(metadata.frequency).toBe('daily');
    });
  });

  describe('Performance with New Schema', () => {
    test('should efficiently query contacts with their primary contact methods', async () => {
      const db = dbService.getDatabase();
      
      // Create test data
      const contactCount = 100;
      for (let i = 1; i <= contactCount; i++) {
        const contactId = `perf-contact-${i}`;
        
        db.prepare('INSERT INTO contacts (id, first_name, last_name) VALUES (?, ?, ?)')
          .run(contactId, `First${i}`, `Last${i}`);

        // Add primary email and phone
        db.prepare(`
          INSERT INTO contact_methods (id, contact_id, method_type, value, is_primary) 
          VALUES (?, ?, ?, ?, ?)
        `).run(`email-${i}`, contactId, 'email', `user${i}@test.com`, 1);

        db.prepare(`
          INSERT INTO contact_methods (id, contact_id, method_type, value, is_primary) 
          VALUES (?, ?, ?, ?, ?)
        `).run(`phone-${i}`, contactId, 'phone', `+123456${i.toString().padStart(4, '0')}`, 1);
      }

      // Performance test query
      const startTime = Date.now();
      
      const results = db.prepare(`
        SELECT 
          c.id,
          c.first_name,
          c.last_name,
          email_cm.value as primary_email,
          phone_cm.value as primary_phone
        FROM contacts c
        LEFT JOIN contact_methods email_cm ON c.id = email_cm.contact_id 
          AND email_cm.method_type = 'email' AND email_cm.is_primary = 1
        LEFT JOIN contact_methods phone_cm ON c.id = phone_cm.contact_id 
          AND phone_cm.method_type = 'phone' AND phone_cm.is_primary = 1
        WHERE c.id LIKE 'perf-contact-%'
        ORDER BY c.first_name
      `).all() as any[];

      const queryTime = Date.now() - startTime;

      expect(results).toHaveLength(contactCount);
      expect(results[0].primary_email).toBe('user1@test.com');
      expect(results[0].primary_phone).toBe('+1234560001');
      
      // Should be fast even with joins
      expect(queryTime).toBeLessThan(100); // Less than 100ms for 100 contacts
    });
  });
});