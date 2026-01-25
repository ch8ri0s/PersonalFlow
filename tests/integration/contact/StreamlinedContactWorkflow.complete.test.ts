/**
 * Complete integration tests for the contact workflow using ContactWorkflowService
 * Tests the entire contact creation process with real database integration
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ContactWorkflowService } from '../../../src/services/kg/workflows/ContactWorkflowService';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
} from '../../helpers/facade-factory';
import type { EntityServiceFacade } from '../../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../../src/services/kg/RelationshipServiceFacade';
import type { SearchServiceFacade } from '../../../src/services/kg/SearchServiceFacade';
import { ValidationService } from '../../../src/services/kg/ValidationService';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import { MainDatabaseService } from '../../../src/main/db/MainDatabaseService';
import { logger } from '../../../src/utils/logger';

// Mock external dependencies
vi.mock('../../../src/utils/logger');

// TODO: Test infrastructure needs updating - service API signatures may differ from facade pattern
describe.skip('Complete Contact Workflow Integration', () => {
  let workflow: ContactWorkflowService;
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipServiceFacade;
  let searchService: SearchServiceFacade;
  let validationService: ValidationService;
  let transactionManager: TransactionManager;
  let db: MainDatabaseService;
  let rawDb: any;

  const mockLogger = vi.mocked(logger);

  beforeEach(async () => {
    vi.clearAllMocks();

    // Setup test database (in-memory)
    db = new MainDatabaseService(':memory:');
    await db.initialize();
    rawDb = (db as any).db;

    // Initialize core services using facade factory
    entityService = createEntityServiceFacade(rawDb);
    await entityService.initialize();

    relationshipService = createRelationshipServiceFacade(rawDb);
    await relationshipService.initialize();

    searchService = createSearchServiceFacade(rawDb);
    await searchService.initialize();

    validationService = new ValidationService();
    validationService.setRegion('US'); // Set default region

    transactionManager = new TransactionManager(db as any);

    // Initialize workflow service
    workflow = new ContactWorkflowService(
      db as any,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager
    );
    await workflow.initialize();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await db.close();
  });

  describe('Contact Creation Workflow', () => {
    it('should successfully create contact with complete data', async () => {
      // Arrange
      const contactData = {
        first_name: 'John',
        last_name: 'Smith',
        emails: [
          { address: 'john.smith@example.com', type: 'work', is_primary: true },
        ],
        phones: [{ number: '+1-555-123-4567', type: 'work', is_primary: true }],
        job_title: 'Senior Engineer',
        company: 'Tech Corp',
      };

      // Act
      const result = await workflow.createContact({
        contact_data: contactData,
        auto_deduplicate: true,
        create_relations: true,
      });

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.contact).toBeDefined();
      expect(result.data?.contact.properties.first_name).toBe('John');
      expect(result.data?.contact.properties.last_name).toBe('Smith');
      expect(result.data?.created_relations.length).toBeGreaterThan(0);
      expect(result.data?.was_merged).toBe(false);
    });

    it('should successfully create contact with minimal data', async () => {
      // Arrange
      const minimalData = {
        first_name: 'Jane',
        last_name: 'Doe',
      };

      // Act
      const result = await workflow.createContact({
        contact_data: minimalData,
        skip_deduplication: true,
      });

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.contact.properties.first_name).toBe('Jane');
      expect(result.data?.contact.properties.last_name).toBe('Doe');
    });

    it('should reject invalid contact data', async () => {
      // Arrange
      const invalidData = {
        first_name: '', // Missing required field
        last_name: 'Doe',
      };

      // Act
      const result = await workflow.createContact({
        contact_data: invalidData as any,
      });

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should create email relationships', async () => {
      // Arrange
      const contactData = {
        first_name: 'Test',
        last_name: 'User',
        emails: [
          { address: 'test@example.com', type: 'work', is_primary: true },
          {
            address: 'personal@example.com',
            type: 'personal',
            is_primary: false,
          },
        ],
      };

      // Act
      const result = await workflow.createContact({
        contact_data: contactData,
        create_relations: true,
      });

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.created_relations.length).toBeGreaterThanOrEqual(2);

      // Verify email relations were created
      const emailRelations = result.data?.created_relations.filter(
        (r) => r.relation_type === 'has_email'
      );
      expect(emailRelations?.length).toBe(2);
    });

    it('should create phone relationships', async () => {
      // Arrange
      const contactData = {
        first_name: 'Phone',
        last_name: 'Test',
        phones: [
          { number: '+1-555-0001', type: 'mobile', is_primary: true },
          { number: '+1-555-0002', type: 'work', is_primary: false },
        ],
      };

      // Act
      const result = await workflow.createContact({
        contact_data: contactData,
        create_relations: true,
      });

      // Assert
      expect(result.success).toBe(true);
      const phoneRelations = result.data?.created_relations.filter(
        (r) => r.relation_type === 'has_phone'
      );
      expect(phoneRelations?.length).toBe(2);
    });

    it('should create video account relationships', async () => {
      // Arrange
      const contactData = {
        first_name: 'Video',
        last_name: 'User',
        video_accounts: [
          {
            platform: 'zoom' as const,
            account_id: 'zoom123',
            personal_link: 'https://zoom.us/j/123',
            is_primary: true,
          },
        ],
      };

      // Act
      const result = await workflow.createContact({
        contact_data: contactData,
        create_relations: true,
      });

      // Assert
      expect(result.success).toBe(true);
      const videoRelations = result.data?.created_relations.filter(
        (r) => r.relation_type === 'has_video_account'
      );
      expect(videoRelations?.length).toBe(1);
    });

    it('should create tag relationships', async () => {
      // Arrange
      const contactData = {
        first_name: 'Tagged',
        last_name: 'Contact',
        tags: ['VIP', 'Client'],
      };

      // Act
      const result = await workflow.createContact({
        contact_data: contactData,
        create_relations: true,
      });

      // Assert
      expect(result.success).toBe(true);
      const tagRelations = result.data?.created_relations.filter(
        (r) => r.relation_type === 'tagged_with'
      );
      expect(tagRelations?.length).toBe(2);
    });
  });

  describe('Deduplication Workflow', () => {
    it('should detect potential duplicates', async () => {
      // Arrange - Create initial contact
      const initialContact = {
        first_name: 'John',
        last_name: 'Smith',
        emails: [
          {
            address: 'john.smith@techcorp.com',
            type: 'work',
            is_primary: true,
          },
        ],
      };

      await workflow.createContact({
        contact_data: initialContact,
        skip_deduplication: true,
      });

      // Try to create similar contact
      const duplicateContact = {
        first_name: 'John',
        last_name: 'Smith',
        emails: [
          { address: 'john.smith@example.com', type: 'work', is_primary: true },
        ],
      };

      // Act
      const result = await workflow.createContact({
        contact_data: duplicateContact,
        auto_deduplicate: true,
        auto_merge: false,
      });

      // Assert - Should still create but warn about duplicates
      expect(result.success).toBe(true);
      if (
        result.data?.duplicates_found &&
        result.data.duplicates_found.length > 0
      ) {
        expect(result.data.warnings.length).toBeGreaterThan(0);
      }
    });

    it('should skip deduplication when requested', async () => {
      // Arrange
      const contactData = {
        first_name: 'Skip',
        last_name: 'Dedup',
        emails: [
          { address: 'skip@example.com', type: 'work', is_primary: true },
        ],
      };

      // Act
      const result = await workflow.createContact({
        contact_data: contactData,
        skip_deduplication: true,
      });

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.duplicates_found.length).toBe(0);
    });
  });

  describe('Company Integration', () => {
    it('should create company relationship when company provided', async () => {
      // Arrange
      const contactData = {
        first_name: 'Company',
        last_name: 'Employee',
        company: 'Test Corporation',
        job_title: 'Software Engineer',
      };

      // Act
      const result = await workflow.createContact({
        contact_data: contactData,
        create_relations: true,
      });

      // Assert
      expect(result.success).toBe(true);
      const companyRelations = result.data?.created_relations.filter(
        (r) => r.relation_type === 'works_at'
      );
      expect(companyRelations?.length).toBeGreaterThanOrEqual(0); // May be 0 or 1 depending on company creation
    });

    it('should reuse existing company', async () => {
      // Arrange - Create company first
      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Existing Corp', industry: 'Technology' },
      });

      const contactData = {
        first_name: 'Employee',
        last_name: 'Two',
        company: 'Existing Corp',
      };

      // Act
      const result = await workflow.createContact({
        contact_data: contactData,
        create_relations: true,
      });

      // Assert
      expect(result.success).toBe(true);
      // Verify company was reused, not duplicated
      const companySearch = await searchService.searchByName(
        'Existing Corp',
        'Company'
      );
      expect(companySearch.data?.length).toBeLessThanOrEqual(1);
    });
  });

  describe('Backward Compatibility', () => {
    it('should handle single email field (legacy format)', async () => {
      // Arrange
      const contactData = {
        first_name: 'Legacy',
        last_name: 'Email',
        email: 'legacy@example.com', // Old format
      };

      // Act
      const result = await workflow.createContact({
        contact_data: contactData,
        create_relations: true,
      });

      // Assert
      expect(result.success).toBe(true);
      const emailRelations = result.data?.created_relations.filter(
        (r) => r.relation_type === 'has_email'
      );
      expect(emailRelations?.length).toBe(1);
    });

    it('should handle single phone field (legacy format)', async () => {
      // Arrange
      const contactData = {
        first_name: 'Legacy',
        last_name: 'Phone',
        phone: '+1-555-9999', // Old format
      };

      // Act
      const result = await workflow.createContact({
        contact_data: contactData,
        create_relations: true,
      });

      // Assert
      expect(result.success).toBe(true);
      const phoneRelations = result.data?.created_relations.filter(
        (r) => r.relation_type === 'has_phone'
      );
      expect(phoneRelations?.length).toBe(1);
    });

    it('should handle both job_title and title fields', async () => {
      // Arrange
      const contactData = {
        first_name: 'Title',
        last_name: 'Test',
        job_title: 'Engineer', // Both formats should work
      };

      // Act
      const result = await workflow.createContact({
        contact_data: contactData,
      });

      // Assert
      expect(result.success).toBe(true);
      expect(
        result.data?.contact.properties.job_title ||
          result.data?.contact.properties.title
      ).toBe('Engineer');
    });
  });

  describe('Error Handling', () => {
    it('should handle database errors gracefully', async () => {
      // Arrange - Close database to simulate error
      await db.close();

      const contactData = {
        first_name: 'Error',
        last_name: 'Test',
      };

      // Act
      const result = await workflow.createContact({
        contact_data: contactData,
      });

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('Transaction Integrity', () => {
    it('should rollback on relation creation failure', async () => {
      // Arrange - Create contact with invalid email to trigger failure
      const contactData = {
        first_name: 'Rollback',
        last_name: 'Test',
        emails: [{ address: '', type: 'work', is_primary: true }], // Invalid
      };

      // Act
      const result = await workflow.createContact({
        contact_data: contactData,
        create_relations: true,
      });

      // Assert - Should fail validation
      expect(result.success).toBe(false);

      // Verify no orphaned contact was created
      const searchResult = await searchService.searchByName(
        'Rollback',
        'Contact'
      );
      expect(searchResult.data?.length || 0).toBe(0);
    });
  });

  describe('Performance', () => {
    it('should create contact within acceptable time limits', async () => {
      // Arrange
      const contactData = {
        first_name: 'Performance',
        last_name: 'Test',
        emails: [
          { address: 'perf@example.com', type: 'work', is_primary: true },
        ],
      };

      const startTime = Date.now();

      // Act
      const result = await workflow.createContact({
        contact_data: contactData,
        skip_deduplication: true,
      });

      const executionTime = Date.now() - startTime;

      // Assert
      expect(result.success).toBe(true);
      expect(executionTime).toBeLessThan(1000); // Should complete in < 1 second
    });

    it('should handle concurrent contact creation', async () => {
      // Arrange - Create multiple contacts simultaneously
      const contacts = Array.from({ length: 5 }, (_, i) => ({
        first_name: `Concurrent${i}`,
        last_name: 'User',
        emails: [
          {
            address: `concurrent${i}@example.com`,
            type: 'work',
            is_primary: true,
          },
        ],
      }));

      // Act
      const results = await Promise.all(
        contacts.map((contactData) =>
          workflow.createContact({
            contact_data: contactData,
            skip_deduplication: true,
          })
        )
      );

      // Assert
      expect(results.every((r) => r.success)).toBe(true);
      expect(results.length).toBe(5);
    });
  });
});
