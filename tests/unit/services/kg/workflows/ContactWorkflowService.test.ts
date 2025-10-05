/**
 * ContactWorkflowService Unit Tests
 *
 * Tests for contact creation workflow covering the recent bug fix where
 * emails[] and phones[] arrays weren't being saved to the database.
 *
 * Uses real SQLite database (`:memory:`) for authentic integration testing.
 *
 * Bug Fixed: contact_data.emails and contact_data.phones are now properly
 * passed to EntityService.createEntity() in ContactWorkflowService.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { ContactWorkflowService } from '../../../../../src/services/kg/workflows/ContactWorkflowService';
import { EntityService } from '../../../../../src/services/kg/EntityService';
import { RelationshipService } from '../../../../../src/services/kg/RelationshipService';
import { SearchService } from '../../../../../src/services/kg/SearchService';
import { ValidationService } from '../../../../../src/services/kg/ValidationService';
import { TransactionManager } from '../../../../../src/services/kg/TransactionManager';
import { KG_SCHEMA } from '../../../../setup/testSchema';
import type { DatabaseService } from '../../../../../src/types/services';

describe('ContactWorkflowService - Contact Creation Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let validationService: ValidationService;
  let transactionManager: TransactionManager;
  let workflowService: ContactWorkflowService;
  let mockOpikService: any;

  beforeAll(async () => {
    // Create in-memory SQLite database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
    } as DatabaseService;

    // Initialize all real services
    entityService = new EntityService(dbService);
    await entityService.initialize();

    relationshipService = new RelationshipService(dbService);
    await relationshipService.initialize();

    searchService = new SearchService(dbService);
    await searchService.initialize();

    validationService = new ValidationService();

    transactionManager = new TransactionManager(dbService);

    // Mock OpikService to avoid external dependencies
    mockOpikService = {
      startTrace: vi.fn().mockResolvedValue('trace-123'),
      endTrace: vi.fn().mockResolvedValue(undefined),
      startSpan: vi.fn().mockResolvedValue('span-123'),
      endSpan: vi.fn().mockResolvedValue(undefined),
    };

    workflowService = new ContactWorkflowService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager,
      mockOpikService
    );

    await workflowService.initialize();
  });

  afterAll(async () => {
    await entityService.shutdown();
    await relationshipService.shutdown();
    await searchService.shutdown();
    await workflowService.shutdown();
    db.close();
  });

  beforeEach(() => {
    // Clean database before each test
    db.prepare('DELETE FROM entities').run();
    db.prepare('DELETE FROM relations').run();
    db.prepare('DELETE FROM observations').run();
    vi.clearAllMocks();
  });

  describe('Email Array Storage (Bug Fix Verification)', () => {
    it('should create Contact with emails array and save Email entities', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Alice',
          last_name: 'Johnson',
          emails: [
            { value: 'alice.work@example.com', isPrimary: true, label: 'work' },
            { value: 'alice.personal@gmail.com', isPrimary: false, label: 'personal' },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      if (!result.success) {
        console.error('Validation error:', result.error);
      }
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Verify emails array was saved in Contact entity properties
      expect(result.data!.contact.properties.emails).toBeDefined();
      expect(result.data!.contact.properties.emails).toHaveLength(2);

      // Verify Email entities were created in database
      const emailRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Email') as any[];
      expect(emailRows.length).toBe(2);

      // Verify email addresses
      const addresses = emailRows
        .map((row: any) => JSON.parse(row.properties).address)
        .sort();
      expect(addresses).toEqual(['alice.personal@gmail.com', 'alice.work@example.com']);

      // Verify has_email relations were created
      const emailRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_email'
      );
      expect(emailRelations.length).toBe(2);

      // Verify primary email relation
      const primaryRelation = emailRelations.find((r) => r.properties.is_primary === true);
      expect(primaryRelation).toBeDefined();
    });

    it('should create Contact with single email in array format', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Bob',
          last_name: 'Smith',
          emails: [{ value: 'bob@example.com', isPrimary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const emailRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Email') as any[];
      expect(emailRows.length).toBe(1);
      expect(JSON.parse(emailRows[0].properties).address).toBe('bob@example.com');

      const emailRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_email'
      );
      expect(emailRelations.length).toBe(1);
    });

    it('should handle empty emails array gracefully', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Charlie',
          last_name: 'Brown',
          emails: [],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const emailRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Email') as any[];
      expect(emailRows.length).toBe(0);

      const emailRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_email'
      );
      expect(emailRelations.length).toBe(0);
    });

    it('should reuse existing Email entity when email already exists', async () => {
      // Create existing email entity
      const existingEmail = await entityService.createEntity({
        type: 'Email',
        data: { address: 'shared@company.com', type: 'work' },
      });

      expect(existingEmail.success).toBe(true);

      // Create contact with same email
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Dave',
          last_name: 'Wilson',
          emails: [{ value: 'shared@company.com', isPrimary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify only one Email entity exists
      const emailRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Email') as any[];
      expect(emailRows.length).toBe(1);

      // Verify relation was created to existing email
      const emailRelation = result.data!.created_relations.find(
        (r) => r.relation_type === 'has_email'
      );
      expect(emailRelation).toBeDefined();
      expect(emailRelation!.to_entity_id).toBe(existingEmail.data!.id);
    });
  });

  describe('Phone Array Storage (Bug Fix Verification)', () => {
    it('should create Contact with phones array and save Phone entities', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Eve',
          last_name: 'Davis',
          phones: [
            { value: '+1-555-100-2000', isPrimary: true, label: 'mobile' },
            { value: '+1-555-100-2001', isPrimary: false, label: 'work' },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Verify phones array was saved in Contact entity properties
      expect(result.data!.contact.properties.phones).toBeDefined();
      expect(result.data!.contact.properties.phones).toHaveLength(2);

      // Verify Phone entities were created in database
      const phoneRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Phone') as any[];
      expect(phoneRows.length).toBe(2);

      // Verify has_phone relations
      const phoneRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_phone'
      );
      expect(phoneRelations.length).toBe(2);

      // Verify primary phone relation
      const primaryRelation = phoneRelations.find((r) => r.properties.is_primary === true);
      expect(primaryRelation).toBeDefined();
    });

    it('should handle empty phones array gracefully', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Frank',
          last_name: 'Miller',
          phones: [],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const phoneRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Phone') as any[];
      expect(phoneRows.length).toBe(0);
    });
  });

  describe('Combined Emails and Phones', () => {
    it('should create Contact with both emails and phones arrays', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Grace',
          last_name: 'Lee',
          emails: [{ value: 'grace@example.com', isPrimary: true }],
          phones: [{ value: '+1-555-200-3000', isPrimary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify both Email and Phone entities created
      const emailRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Email') as any[];
      const phoneRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Phone') as any[];

      expect(emailRows.length).toBe(1);
      expect(phoneRows.length).toBe(1);

      // Verify both relation types
      const relations = result.data!.created_relations;
      expect(relations.some((r) => r.relation_type === 'has_email')).toBe(true);
      expect(relations.some((r) => r.relation_type === 'has_phone')).toBe(true);
    });
  });

  describe('Database Verification', () => {
    it('should verify entities are persisted correctly in database', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Henry',
          last_name: 'Ford',
          emails: [{ value: 'henry@ford.com', isPrimary: true }],
          phones: [{ value: '+1-555-300-4000', isPrimary: true }],
          company: 'Ford Motor Company',
          job_title: 'Founder',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Query database directly
      const contactRow = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result.data!.contact.id) as any;

      expect(contactRow).toBeDefined();
      expect(contactRow.type).toBe('Contact');

      const props = JSON.parse(contactRow.properties);
      expect(props.first_name).toBe('Henry');
      expect(props.last_name).toBe('Ford');
      expect(props.company).toBe('Ford Motor Company');
      expect(props.job_title).toBe('Founder');

      // Verify relations exist in database
      const relationRows = db
        .prepare('SELECT * FROM relations WHERE from_entity_id = ?')
        .all(result.data!.contact.id) as any[];

      expect(relationRows.length).toBeGreaterThan(0);

      // Verify foreign key constraints work
      for (const relation of relationRows) {
        const toEntity = db.prepare('SELECT * FROM entities WHERE id = ?').get(relation.to_entity_id);
        expect(toEntity).toBeDefined(); // All relations point to valid entities
      }
    });

    it('should enforce foreign key constraints on cascade delete', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Ivan',
          last_name: 'Petrov',
          emails: [{ value: 'ivan@example.com', isPrimary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const contactId = result.data!.contact.id;

      // Verify relations exist before delete
      const beforeDelete = db
        .prepare('SELECT COUNT(*) as count FROM relations WHERE from_entity_id = ?')
        .get(contactId) as any;
      expect(beforeDelete.count).toBeGreaterThan(0);

      // Delete contact entity (should cascade delete relations)
      db.prepare('DELETE FROM entities WHERE id = ?').run(contactId);

      // Verify relations were cascade deleted
      const afterDelete = db
        .prepare('SELECT COUNT(*) as count FROM relations WHERE from_entity_id = ?')
        .get(contactId) as any;
      expect(afterDelete.count).toBe(0);
    });
  });

  describe('Tag and Company Relations', () => {
    it('should create Tag entities and tagged_with relations', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Julia',
          last_name: 'Roberts',
          emails: [{ value: 'julia@example.com', isPrimary: true }],
          tags: ['actor', 'hollywood'],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify Tag entities created
      const tagRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Tag') as any[];
      expect(tagRows.length).toBe(2);

      const tagNames = tagRows.map((row: any) => JSON.parse(row.properties).name).sort();
      expect(tagNames).toEqual(['actor', 'hollywood']);

      // Verify tagged_with relations
      const tagRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'tagged_with'
      );
      expect(tagRelations.length).toBe(2);
    });

    it('should create Company entity and works_at relation', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Kevin',
          last_name: 'Brown',
          emails: [{ value: 'kevin@startup.com', isPrimary: true }],
          company: 'StartupCo',
          job_title: 'CTO',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify Company entity created
      const companyRows = db
        .prepare('SELECT * FROM entities WHERE type = ?')
        .all('Company') as any[];
      expect(companyRows.length).toBe(1);
      expect(JSON.parse(companyRows[0].properties).name).toBe('StartupCo');

      // Verify works_at relation
      const companyRelation = result.data!.created_relations.find(
        (r) => r.relation_type === 'works_at'
      );
      expect(companyRelation).toBeDefined();
      expect(companyRelation!.properties.title).toBe('CTO');
    });

    it('should reuse existing Tag entity', async () => {
      // Create tag first
      const existingTag = await entityService.createEntity({
        type: 'Tag',
        data: { name: 'important', color: '#FF0000' },
      });

      expect(existingTag.success).toBe(true);

      // Create contact with same tag
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Laura',
          last_name: 'Green',
          emails: [{ value: 'laura@example.com', isPrimary: true }],
          tags: ['important'],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify only one Tag entity exists
      const tagRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Tag') as any[];
      expect(tagRows.length).toBe(1);

      // Verify relation points to existing tag
      const tagRelation = result.data!.created_relations.find(
        (r) => r.relation_type === 'tagged_with'
      );
      expect(tagRelation).toBeDefined();
      expect(tagRelation!.to_entity_id).toBe(existingTag.data!.id);
    });
  });

  describe('Deduplication and Auto-Merge', () => {
    it('should detect duplicates and warn without merging', async () => {
      // Create original contact
      await workflowService.createContact({
        contact_data: {
          first_name: 'Mike',
          last_name: 'Taylor',
          emails: [{ value: 'mike@example.com', isPrimary: true }],
        },
        skip_deduplication: true,
      });

      // Try to create duplicate (with deduplication enabled)
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Mike',
          last_name: 'Taylor',
          emails: [{ value: 'mike@example.com', isPrimary: true }],
        },
        auto_deduplicate: true,
        skip_deduplication: false,
        auto_merge: false,
      });

      expect(result.success).toBe(true);
      expect(result.data!.duplicates_found.length).toBeGreaterThan(0);
      expect(result.data!.warnings.length).toBeGreaterThan(0);

      // Verify two contacts exist (no merge)
      const contactRows = db
        .prepare('SELECT * FROM entities WHERE type = ?')
        .all('Contact') as any[];
      expect(contactRows.length).toBe(2);
    });

    it('should auto-merge with existing contact', async () => {
      // Create original contact
      const original = await workflowService.createContact({
        contact_data: {
          first_name: 'Nancy',
          last_name: 'White',
          emails: [{ value: 'nancy@example.com', isPrimary: true }],
          job_title: 'Engineer',
        },
        skip_deduplication: true,
      });

      expect(original.success).toBe(true);
      const originalId = original.data!.contact.id;

      // Try to create duplicate with auto-merge
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Nancy',
          last_name: 'White',
          emails: [{ value: 'nancy@example.com', isPrimary: true }],
          company: 'TechCorp', // Additional field
        },
        auto_deduplicate: true,
        auto_merge: true,
      });

      expect(result.success).toBe(true);
      expect(result.data!.was_merged).toBe(true);
      expect(result.data!.contact.id).toBe(originalId);

      // Verify company was added
      expect(result.data!.contact.properties.company).toBe('TechCorp');

      // Verify only one contact exists
      const contactRows = db
        .prepare('SELECT * FROM entities WHERE type = ?')
        .all('Contact') as any[];
      expect(contactRows.length).toBe(1);
    });

    it('should skip deduplication when skip_deduplication is true', async () => {
      // Create original
      await workflowService.createContact({
        contact_data: {
          first_name: 'Oscar',
          last_name: 'Black',
          emails: [{ value: 'oscar@example.com', isPrimary: true }],
        },
        skip_deduplication: true,
      });

      // Create duplicate with skip flag
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Oscar',
          last_name: 'Black',
          emails: [{ value: 'oscar@example.com', isPrimary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      expect(result.data!.duplicates_found.length).toBe(0);

      // Verify two contacts exist
      const contactRows = db
        .prepare('SELECT * FROM entities WHERE type = ?')
        .all('Contact') as any[];
      expect(contactRows.length).toBe(2);
    });
  });

  describe('Relation Creation Control', () => {
    it('should skip relation creation when create_relations is false', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Paula',
          last_name: 'Clark',
          emails: [{ value: 'paula@example.com', isPrimary: true }],
          phones: [{ value: '+1-555-400-5000', isPrimary: true }],
        },
        skip_deduplication: true,
        create_relations: false,
      });

      expect(result.success).toBe(true);
      expect(result.data!.created_relations.length).toBe(0);

      // Contact created but no Email/Phone entities
      const contactRows = db
        .prepare('SELECT * FROM entities WHERE type = ?')
        .all('Contact') as any[];
      expect(contactRows.length).toBe(1);

      const emailRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Email') as any[];
      expect(emailRows.length).toBe(0);

      const phoneRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Phone') as any[];
      expect(phoneRows.length).toBe(0);
    });
  });

  describe('Validation Failures', () => {
    it('should fail validation with invalid email format', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Quinn',
          last_name: 'Smith',
          emails: [{ value: 'invalid-email', isPrimary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeTruthy();
    });

    it('should fail validation with missing required fields', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: '',
          last_name: '',
          emails: [{ value: 'test@example.com', isPrimary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeTruthy();
    });
  });

  describe('OpikService Integration', () => {
    it('should call OpikService trace methods during workflow', async () => {
      await workflowService.createContact({
        contact_data: {
          first_name: 'Rachel',
          last_name: 'Adams',
          emails: [{ value: 'rachel@example.com', isPrimary: true }],
        },
        skip_deduplication: true,
      });

      expect(mockOpikService.startTrace).toHaveBeenCalledWith(
        'contact_creation_workflow',
        expect.any(Object)
      );
      expect(mockOpikService.endTrace).toHaveBeenCalled();
      expect(mockOpikService.startSpan).toHaveBeenCalled();
      expect(mockOpikService.endSpan).toHaveBeenCalled();
    });
  });
});
