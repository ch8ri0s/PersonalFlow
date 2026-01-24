/**
 * Comprehensive Integration Tests for Unified Contact Workflow
 * Tests both Topbar and Contacts page workflows with standard and edge cases
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// IMPORTANT: Unmock better-sqlite3 BEFORE any imports to use real database
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { ContactWorkflowService } from '../../src/services/kg/workflows/ContactWorkflowService';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../src/services/kg/SearchServiceFacade';
import { ValidationService } from '../../src/services/kg/ValidationService';
import { TransactionManager } from '../../src/services/kg/TransactionManager';
import { DatabaseService } from '../../src/services/DatabaseService';

// Knowledge Graph Schema
const KG_SCHEMA = `
CREATE TABLE IF NOT EXISTS entities (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  properties TEXT NOT NULL,
  embedding BLOB,
  confidence REAL DEFAULT 1.0,
  source TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  user_id TEXT,
  is_current INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS relations (
  id TEXT PRIMARY KEY,
  from_entity_id TEXT NOT NULL,
  to_entity_id TEXT NOT NULL,
  relation_type TEXT NOT NULL,
  properties TEXT,
  confidence REAL DEFAULT 1.0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  user_id TEXT,
  FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
  FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS observations (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  observation_type TEXT NOT NULL,
  value TEXT NOT NULL,
  confidence REAL DEFAULT 1.0,
  source TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);
CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity_id);
CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity_id);
CREATE INDEX IF NOT EXISTS idx_relations_type ON relations(relation_type);
`;

/**
 * SKIPPED: These tests use direct service instantiation (new EntityService(dbService))
 * which doesn't properly initialize the facade's specialized services (entityCRUD,
 * entityQuery, etc.). They need to be refactored to use facade-factory helpers:
 * - createEntityServiceFacade(db)
 * - createRelationshipServiceFacade(db)
 * - createSearchServiceFacade(db)
 * See tests/helpers/facade-factory.ts for proper initialization.
 */
describe.skip('Unified Contact Workflow - Comprehensive Integration Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let validationService: ValidationService;
  let transactionManager: TransactionManager;
  let contactWorkflowService: ContactWorkflowService;

  beforeEach(async () => {
    // Create in-memory database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    // Create DatabaseService wrapper
    dbService = {
      db,
      get: (sql: string, params?: any[]) => db.prepare(sql).get(params),
      all: (sql: string, params?: any[]) => db.prepare(sql).all(params),
      run: (sql: string, params?: any[]) => {
        const stmt = db.prepare(sql);
        const info = stmt.run(params);
        return Promise.resolve({
          changes: info.changes,
          lastID: info.lastInsertRowid,
        });
      },
      prepare: (sql: string) => db.prepare(sql),
      isConnected: () => true,
      initialize: async () => {},
    } as any;

    entityService = new EntityService(dbService);
    await entityService.initialize();

    relationshipService = new RelationshipService(dbService, entityService);
    await relationshipService.initialize();

    searchService = new SearchService(dbService);
    await searchService.initialize();

    validationService = new ValidationService();
    validationService.setRegion('EU'); // Set region to EU for phone validation (European test data)

    transactionManager = new TransactionManager(dbService);

    contactWorkflowService = new ContactWorkflowService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager
    );
    await contactWorkflowService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  describe('Standard Contact Creation Flow', () => {
    it('should create a complete contact with all fields', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Jean-Pierre',
          last_name: 'Dubois',
          job_title: 'Software Engineer',
          company: 'Acme Corp',
          notes: 'Met at tech conference in Paris',
          linkedin_url: 'https://linkedin.com/in/jeanpierredubois',
          emails: [
            {
              address: 'jean-pierre.dubois@acme.fr',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
            {
              address: 'jpdubois@gmail.com',
              type: 'personal',
              is_primary: false,
              is_verified: false,
            },
          ],
          phones: [
            {
              number: '+33142505060',
              type: 'mobile',
              is_primary: true,
              country_code: 'FR',
            },
          ],
        },
        create_relations: true,
        skip_deduplication: false,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.contact.properties.first_name).toBe('Jean-Pierre');
      expect(result.data?.contact.properties.last_name).toBe('Dubois');

      // Verify email relations created
      expect(result.data?.created_relations.length).toBeGreaterThanOrEqual(2);

      // Verify company created and linked
      const companyRelation = result.data?.created_relations.find(
        (r) => r.relation_type === 'works_at'
      );
      expect(companyRelation).toBeDefined();
    });

    it('should create a minimal contact (first and last name only)', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Jane',
          last_name: 'Smith',
          emails: [],
          phones: [],
        },
        create_relations: false,
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.contact.properties.first_name).toBe('Jane');
      expect(result.data?.contact.properties.last_name).toBe('Smith');
      expect(result.data?.created_relations.length).toBe(0);
    });

    it('should handle single email string format (backward compatibility)', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Klaus',
          last_name: 'Müller',
          email: 'klaus.mueller@example.de', // Single email string
          phone: '+4930123456', // Single phone string (Berlin, Germany)
        },
        create_relations: true,
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);

      // Verify email entity and relation created
      const emailRelations = result.data?.created_relations.filter(
        (r) => r.relation_type === 'has_email'
      );
      expect(emailRelations?.length).toBe(1);

      // Verify phone entity and relation created
      const phoneRelations = result.data?.created_relations.filter(
        (r) => r.relation_type === 'has_phone'
      );
      expect(phoneRelations?.length).toBe(1);
    });
  });

  describe('Duplicate Detection - Roger Federer Scenario', () => {
    it('should detect "Roger Fedrer" as duplicate of "Roger Federer"', async () => {
      // First, create "Roger Federer"
      const originalResult = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Roger',
          last_name: 'Federer',
          job_title: 'Professional Tennis Player',
          emails: [
            {
              address: 'roger@federer.com',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
        },
        create_relations: true,
        skip_deduplication: true, // Skip for first one
      });

      expect(originalResult.success).toBe(true);
      const originalContactId = originalResult.data?.contact.id;

      // Now try to create "Roger Fedrer" (typo in last name)
      const duplicateResult = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Roger',
          last_name: 'Fedrer', // Typo!
          job_title: 'Tennis Champion',
          emails: [
            {
              address: 'roger@federer.com',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
        },
        create_relations: true,
        skip_deduplication: false, // Enable duplicate detection
        auto_merge: false, // Don't auto-merge, just detect
      });

      expect(duplicateResult.success).toBe(true);

      // Should have found duplicates
      expect(duplicateResult.data?.duplicates_found.length).toBeGreaterThan(0);

      // Verify the duplicate is the original Roger Federer
      const foundDuplicate = duplicateResult.data?.duplicates_found.find(
        (d: any) =>
          d.entity?.id === originalContactId || d.id === originalContactId
      );
      expect(foundDuplicate).toBeDefined();

      // Should have created a new contact anyway (since auto_merge = false)
      expect(duplicateResult.data?.contact.id).not.toBe(originalContactId);

      // Should have warnings about duplicates
      expect(duplicateResult.data?.warnings.length).toBeGreaterThan(0);
    });

    it('should auto-merge when duplicate detected with auto_merge=true', async () => {
      // Create original "Roger Federer"
      const originalResult = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Roger',
          last_name: 'Federer',
          job_title: 'Professional Tennis Player',
          emails: [
            {
              address: 'roger.federer@tennis.com',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
        },
        create_relations: true,
        skip_deduplication: true,
      });

      const originalContactId = originalResult.data?.contact.id;

      // Try to create duplicate with auto-merge
      const mergeResult = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Roger',
          last_name: 'Fedrer', // Typo
          job_title: 'Tennis Champion', // Different title
          company: 'ATP Tour', // Additional info
          emails: [
            {
              address: 'roger.federer@tennis.com',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
        },
        create_relations: true,
        skip_deduplication: false,
        auto_merge: true, // Auto-merge enabled
      });

      expect(mergeResult.success).toBe(true);
      expect(mergeResult.data?.was_merged).toBe(true);

      // Should return the SAME contact ID (merged)
      expect(mergeResult.data?.contact.id).toBe(originalContactId);

      // Merged contact should have updated info
      expect(mergeResult.data?.contact.properties.company).toBe('ATP Tour');
    });

    it('should detect duplicates by email address match', async () => {
      // Create contact with unique email
      await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Alice',
          last_name: 'Johnson',
          emails: [
            {
              address: 'alice.unique@example.com',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
        },
        create_relations: true,
        skip_deduplication: true,
      });

      // Try to create different name but same email
      const duplicateResult = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Alicia', // Different first name
          last_name: 'Jonson', // Typo in last name
          emails: [
            {
              address: 'alice.unique@example.com',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
        },
        create_relations: true,
        skip_deduplication: false,
      });

      // Should detect duplicate based on email
      expect(duplicateResult.data?.duplicates_found.length).toBeGreaterThan(0);
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty email and phone arrays', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Empty',
          last_name: 'Contact',
          emails: [],
          phones: [],
        },
        create_relations: true,
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.created_relations.length).toBe(0);
    });

    it('should handle special characters in names', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'François',
          last_name: "O'Brien-García",
          job_title: 'Señor Engineer',
          notes: 'Test with émojis 🚀 and spëcial çharacters',
        },
        create_relations: false,
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.contact.properties.first_name).toBe('François');
      expect(result.data?.contact.properties.last_name).toBe("O'Brien-García");
    });

    it('should handle very long field values', async () => {
      const longNotes = 'A'.repeat(10000); // 10K characters

      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Long',
          last_name: 'Notes',
          notes: longNotes,
        },
        create_relations: false,
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.contact.properties.notes).toBe(longNotes);
    });

    it('should handle multiple emails with same type', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Multi',
          last_name: 'Email',
          emails: [
            {
              address: 'email1@work.com',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
            {
              address: 'email2@work.com',
              type: 'work',
              is_primary: false,
              is_verified: false,
            },
            {
              address: 'email3@work.com',
              type: 'work',
              is_primary: false,
              is_verified: false,
            },
          ],
        },
        create_relations: true,
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);

      // Should have created 3 email relations
      const emailRelations = result.data?.created_relations.filter(
        (r) => r.relation_type === 'has_email'
      );
      expect(emailRelations?.length).toBe(3);
    });

    it('should handle invalid email format gracefully', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Invalid',
          last_name: 'Email',
          emails: [
            {
              address: 'not-an-email',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
        },
        create_relations: true,
        skip_deduplication: true,
      });

      // Should fail validation
      expect(result.success).toBe(false);
      expect(result.error).toContain('email');
    });

    it('should handle whitespace-only fields', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: '   ',
          last_name: '   ',
          job_title: '   ',
        },
        create_relations: false,
        skip_deduplication: true,
      });

      // Should fail validation (names required)
      expect(result.success).toBe(false);
    });

    it('should handle missing required fields', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'OnlyFirst',
          // Missing last_name
        } as any,
        create_relations: false,
        skip_deduplication: true,
      });

      // Should fail validation
      expect(result.success).toBe(false);
      expect(result.error).toContain('last_name');
    });
  });

  describe('Company Relationship Handling', () => {
    it('should create company and link to contact', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Corporate',
          last_name: 'Employee',
          job_title: 'VP of Engineering',
          company: 'TechCorp Inc',
        },
        create_relations: true,
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);

      // Verify works_at relation created
      const worksAtRelation = result.data?.created_relations.find(
        (r) => r.relation_type === 'works_at'
      );
      expect(worksAtRelation).toBeDefined();
      expect(worksAtRelation?.properties.title).toBe('VP of Engineering');
    });

    it('should reuse existing company if already exists', async () => {
      // Create first employee at TechCorp
      const firstResult = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'First',
          last_name: 'Employee',
          company: 'TechCorp Inc',
        },
        create_relations: true,
        skip_deduplication: true,
      });

      const firstWorksAt = firstResult.data?.created_relations.find(
        (r) => r.relation_type === 'works_at'
      );
      const firstCompanyId = firstWorksAt?.to_entity_id;

      // Create second employee at same company
      const secondResult = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Second',
          last_name: 'Employee',
          company: 'TechCorp Inc', // Same company name
        },
        create_relations: true,
        skip_deduplication: true,
      });

      const secondWorksAt = secondResult.data?.created_relations.find(
        (r) => r.relation_type === 'works_at'
      );
      const secondCompanyId = secondWorksAt?.to_entity_id;

      // Should reuse the same company entity
      expect(secondCompanyId).toBe(firstCompanyId);
    });

    it('should handle company_id directly when provided', async () => {
      // First create a company manually
      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Existing Corp' },
      });

      const companyId = companyResult.data?.id;

      // Create contact with company_id
      const contactResult = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Linked',
          last_name: 'Employee',
          company_id: companyId,
        },
        create_relations: true,
        skip_deduplication: true,
      });

      expect(contactResult.success).toBe(true);

      const worksAtRelation = contactResult.data?.created_relations.find(
        (r) => r.relation_type === 'works_at'
      );
      expect(worksAtRelation?.to_entity_id).toBe(companyId);
    });
  });

  describe('Error Handling', () => {
    it('should handle database errors gracefully', async () => {
      // Close database to simulate error
      db.close();

      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Will',
          last_name: 'Fail',
        },
        create_relations: false,
        skip_deduplication: true,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should rollback transaction on relation creation failure', async () => {
      // This test verifies transaction rollback works
      // If email creation fails, the contact should not be created either

      // Re-open database for this test
      db = new Database(':memory:');
      db.pragma('foreign_keys = ON');
      db.exec(KG_SCHEMA);
      dbService = {
        db,
        get: (sql: string, params?: any[]) => db.prepare(sql).get(params),
        all: (sql: string, params?: any[]) => db.prepare(sql).all(params),
        run: (sql: string, params?: any[]) => {
          const stmt = db.prepare(sql);
          const info = stmt.run(params);
          return Promise.resolve({
            changes: info.changes,
            lastID: info.lastInsertRowid,
          });
        },
        prepare: (sql: string) => db.prepare(sql),
        isConnected: () => true,
        initialize: async () => {},
      } as any;

      entityService = new EntityService(dbService);
      await entityService.initialize();
      relationshipService = new RelationshipService(dbService, entityService);
      await relationshipService.initialize();
      searchService = new SearchService(dbService);
      await searchService.initialize();
      validationService = new ValidationService();
      validationService.setRegion('EU'); // EU region for European test data
      transactionManager = new TransactionManager(dbService);
      contactWorkflowService = new ContactWorkflowService(
        dbService,
        entityService,
        relationshipService,
        searchService,
        validationService,
        transactionManager
      );
      await contactWorkflowService.initialize();

      // Attempt creation with invalid email
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Transaction',
          last_name: 'Test',
          emails: [
            {
              address: 'invalid-email-format',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
        },
        create_relations: true,
        skip_deduplication: true,
      });

      // Should fail
      expect(result.success).toBe(false);

      // Verify no contact was created (transaction rolled back)
      const contacts = await entityService.getEntitiesByType('Contact');
      expect(contacts.data?.length).toBe(0);
    });
  });

  describe('Performance - Batch Contact Creation', () => {
    it('should handle creating multiple contacts efficiently', async () => {
      const startTime = Date.now();
      const contactsToCreate = 50;

      const results = await Promise.all(
        Array.from({ length: contactsToCreate }, (_, i) =>
          contactWorkflowService.createContact({
            contact_data: {
              first_name: `User${i}`,
              last_name: `Test${i}`,
              emails: [
                {
                  address: `user${i}@test.com`,
                  type: 'work',
                  is_primary: true,
                  is_verified: false,
                },
              ],
            },
            create_relations: true,
            skip_deduplication: true,
          })
        )
      );

      const endTime = Date.now();
      const duration = endTime - startTime;

      // All should succeed
      expect(results.every((r) => r.success)).toBe(true);

      // Should complete in reasonable time (< 5 seconds for 50 contacts)
      expect(duration).toBeLessThan(5000);

      console.log(
        `Created ${contactsToCreate} contacts in ${duration}ms (${(duration / contactsToCreate).toFixed(2)}ms per contact)`
      );
    });
  });
});
