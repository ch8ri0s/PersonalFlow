import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ContactWorkflowOrchestrator } from '../../src/services/contact-simplified/ContactWorkflowOrchestrator';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../src/services/kg/SearchServiceFacade';
import { DatabaseService } from '../../src/services/database';
import { ErrorFactory } from '../../src/utils/ErrorFactory';

describe('Contact Creation KG Workflow Validation', () => {
  let workflowOrchestrator: ContactWorkflowOrchestrator;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let db: DatabaseService;

  beforeEach(() => {
    // Initialize services
    db = new DatabaseService();
    const errorFactory = new ErrorFactory();

    entityService = new EntityService(db, errorFactory);
    relationshipService = new RelationshipService(db, errorFactory);
    searchService = new SearchService(db, errorFactory);

    // Create workflow orchestrator with KG services
    workflowOrchestrator = new ContactWorkflowOrchestrator(
      entityService,
      relationshipService,
      searchService,
      null, // intelligenceService
      null, // workflowService
      null, // settingsService
      null // userService
    );
  });

  describe('KG Entity Creation', () => {
    it('should create Contact entity with proper type and properties', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        job_title: 'Software Engineer',
        notes: 'Test contact',
      };

      const createEntitySpy = vi.spyOn(entityService, 'createEntity');

      const result = await workflowOrchestrator.createContact(contactData);

      expect(createEntitySpy).toHaveBeenCalledWith({
        type: 'Contact',
        data: expect.objectContaining({
          first_name: 'John',
          last_name: 'Doe',
          job_title: 'Software Engineer',
          notes: 'Test contact',
        }),
      });

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBeDefined();
    });

    it('should create Email entity when email is provided', async () => {
      const contactData = {
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane.smith@example.com',
      };

      const createEntitySpy = vi.spyOn(entityService, 'createEntity');

      await workflowOrchestrator.createContact(contactData);

      // Verify Email entity creation
      expect(createEntitySpy).toHaveBeenCalledWith({
        type: 'Email',
        data: {
          address: 'jane.smith@example.com',
        },
      });
    });

    it('should create Phone entity when phone is provided', async () => {
      const contactData = {
        first_name: 'Bob',
        last_name: 'Johnson',
        phone: '+1-555-0123',
      };

      const createEntitySpy = vi.spyOn(entityService, 'createEntity');

      await workflowOrchestrator.createContact(contactData);

      // Verify Phone entity creation
      expect(createEntitySpy).toHaveBeenCalledWith({
        type: 'Phone',
        data: {
          number: '+1-555-0123',
        },
      });
    });

    it('should create multiple Email and Phone entities', async () => {
      const contactData = {
        first_name: 'Alice',
        last_name: 'Brown',
        emails: [
          { address: 'alice.work@company.com', type: 'work', is_primary: true },
          { address: 'alice@personal.com', type: 'personal' },
        ],
        phones: [
          { number: '+1-555-1234', type: 'mobile', is_primary: true },
          { number: '+1-555-5678', type: 'work' },
        ],
      };

      const createEntitySpy = vi.spyOn(entityService, 'createEntity');

      await workflowOrchestrator.createContact(contactData);

      // Verify multiple Email entities
      expect(createEntitySpy).toHaveBeenCalledWith({
        type: 'Email',
        data: { address: 'alice.work@company.com' },
      });
      expect(createEntitySpy).toHaveBeenCalledWith({
        type: 'Email',
        data: { address: 'alice@personal.com' },
      });

      // Verify multiple Phone entities
      expect(createEntitySpy).toHaveBeenCalledWith({
        type: 'Phone',
        data: { number: '+1-555-1234' },
      });
      expect(createEntitySpy).toHaveBeenCalledWith({
        type: 'Phone',
        data: { number: '+1-555-5678' },
      });
    });
  });

  describe('KG Relationship Creation', () => {
    it('should create has_email relationship', async () => {
      const contactData = {
        first_name: 'Test',
        last_name: 'User',
        email: 'test@example.com',
      };

      const addEmailSpy = vi.spyOn(relationshipService, 'addEmailToContact');

      await workflowOrchestrator.createContact(contactData);

      expect(addEmailSpy).toHaveBeenCalled();
    });

    it('should create has_phone relationship', async () => {
      const contactData = {
        first_name: 'Test',
        last_name: 'User',
        phone: '+1-555-9999',
      };

      const addPhoneSpy = vi.spyOn(relationshipService, 'addPhoneToContact');

      await workflowOrchestrator.createContact(contactData);

      expect(addPhoneSpy).toHaveBeenCalled();
    });

    it('should create works_at relationship when company is provided', async () => {
      const contactData = {
        first_name: 'Employee',
        last_name: 'Test',
        company: {
          name: 'Tech Corp',
          domain: 'techcorp.com',
        },
        job_title: 'Senior Developer',
      };

      const linkCompanySpy = vi.spyOn(
        relationshipService,
        'linkContactToCompany'
      );

      await workflowOrchestrator.createContact(contactData);

      expect(linkCompanySpy).toHaveBeenCalled();
    });
  });

  describe('KG Duplicate Detection', () => {
    it('should use SearchService for duplicate detection', async () => {
      const contactData = {
        first_name: 'Duplicate',
        last_name: 'Test',
        email: 'duplicate@example.com',
      };

      const findDuplicatesSpy = vi
        .spyOn(searchService, 'findDuplicates')
        .mockResolvedValue({
          success: true,
          data: [],
        });

      await workflowOrchestrator.createContact(contactData);

      expect(findDuplicatesSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          first_name: 'Duplicate',
          last_name: 'Test',
          email: 'duplicate@example.com',
        })
      );
    });

    it('should handle duplicate contacts properly', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      };

      // Mock duplicate found
      vi.spyOn(searchService, 'findDuplicates').mockResolvedValue({
        success: true,
        data: [
          {
            entity: {
              id: 'existing-contact-id',
              type: 'Contact',
              name: 'John Doe',
              properties: contactData,
            },
            score: 0.95,
          },
        ],
      });

      const result = await workflowOrchestrator.createContact(contactData);

      // Should return duplicate indication
      expect(result.data?.hasDuplicates).toBe(true);
      expect(result.data?.duplicates).toHaveLength(1);
    });
  });

  describe('Complete Workflow Validation', () => {
    it('should execute complete contact creation workflow', async () => {
      const contactData = {
        first_name: 'Complete',
        last_name: 'Test',
        email: 'complete@example.com',
        phone: '+1-555-COMP',
        company: {
          name: 'Complete Corp',
          domain: 'complete.com',
        },
        job_title: 'CEO',
        notes: 'Complete workflow test',
      };

      // Spy on all KG services
      const createEntitySpy = vi.spyOn(entityService, 'createEntity');
      const addEmailSpy = vi.spyOn(relationshipService, 'addEmailToContact');
      const addPhoneSpy = vi.spyOn(relationshipService, 'addPhoneToContact');
      const linkCompanySpy = vi.spyOn(
        relationshipService,
        'linkContactToCompany'
      );
      const findDuplicatesSpy = vi.spyOn(searchService, 'findDuplicates');

      const result = await workflowOrchestrator.createContact(contactData);

      // Verify all steps executed
      expect(findDuplicatesSpy).toHaveBeenCalled(); // Step 1: Check duplicates
      expect(createEntitySpy).toHaveBeenCalledTimes(4); // Contact, Email, Phone, Company
      expect(addEmailSpy).toHaveBeenCalled(); // Email relationship
      expect(addPhoneSpy).toHaveBeenCalled(); // Phone relationship
      expect(linkCompanySpy).toHaveBeenCalled(); // Company relationship

      // Verify result structure
      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBeDefined();
      expect(result.data?.isNewContact).toBe(true);
      expect(result.data?.relationshipIds).toBeInstanceOf(Array);
    });

    it('should handle errors gracefully', async () => {
      const contactData = {
        first_name: 'Error',
        last_name: 'Test',
      };

      // Mock service error
      vi.spyOn(entityService, 'createEntity').mockRejectedValue(
        new Error('Database error')
      );

      const result = await workflowOrchestrator.createContact(contactData);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error?.message).toContain('Database error');
    });
  });

  describe('KG Architecture Validation', () => {
    it('should NOT use legacy ContactCoreService', () => {
      // Verify no references to old services
      const orchestratorCode = workflowOrchestrator.toString();
      expect(orchestratorCode).not.toContain('ContactCoreService');
      expect(orchestratorCode).not.toContain('this.contactCore');
    });

    it('should use KG services exclusively', () => {
      // Verify KG service usage
      expect(workflowOrchestrator).toHaveProperty('entityService');
      expect(workflowOrchestrator).toHaveProperty('relationshipService');
      expect(workflowOrchestrator).toHaveProperty('searchService');
    });

    it('should follow entity-relationship pattern', async () => {
      const contactData = {
        first_name: 'Pattern',
        last_name: 'Test',
        email: 'pattern@test.com',
      };

      const entities: any[] = [];
      const relationships: any[] = [];

      // Track entity creation
      vi.spyOn(entityService, 'createEntity').mockImplementation(
        async (options) => {
          const entity = {
            id: `entity-${entities.length}`,
            type: options.type,
            properties: options.data,
          };
          entities.push(entity);
          return { success: true, data: entity };
        }
      );

      // Track relationship creation
      vi.spyOn(relationshipService, 'createRelation').mockImplementation(
        async (options) => {
          relationships.push(options);
          return { success: true, data: { id: `rel-${relationships.length}` } };
        }
      );

      await workflowOrchestrator.createContact(contactData);

      // Verify entities created
      expect(entities).toHaveLength(2); // Contact + Email
      expect(entities[0].type).toBe('Contact');
      expect(entities[1].type).toBe('Email');

      // Verify relationship created
      expect(relationships).toHaveLength(1);
      expect(relationships[0].relation_type).toBe('has_email');
    });
  });
});
