import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { WorkflowService } from '../../../../src/services/kg/WorkflowService';
import type { DatabaseService } from '../../../../src/types/services';

describe('WorkflowService', () => {
  let workflowService: WorkflowService;
  let mockDb: any;
  let mockEntityService: any;
  let mockRelationshipService: any;
  let mockSearchService: any;
  let mockIntelligenceService: any;

  beforeEach(() => {
    // Mock database
    mockDb = {
      db: {
        prepare: vi.fn().mockReturnValue({
          run: vi.fn().mockReturnValue({ changes: 1 }),
          get: vi.fn(),
          all: vi.fn().mockReturnValue([]),
        }),
        exec: vi.fn(),
        transaction: vi.fn((fn) => fn),
      },
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn(),
    };

    // Mock services
    mockEntityService = {
      createEntity: vi.fn(),
      getEntity: vi.fn(),
      updateEntity: vi.fn(),
      deleteEntity: vi.fn(),
    };

    mockRelationshipService = {
      createRelation: vi.fn(),
      getEntityRelations: vi.fn(),
      relationExists: vi.fn(),
      deleteRelation: vi.fn(),
      addEmailToContact: vi.fn(),
      addPhoneToContact: vi.fn(),
      linkContactToCompany: vi.fn(),
    };

    mockSearchService = {
      findDuplicates: vi.fn(),
      search: vi.fn(),
    };

    mockIntelligenceService = {
      extractEntities: vi.fn(),
      inferRelationships: vi.fn(),
    };

    workflowService = new WorkflowService(
      mockDb as DatabaseService,
      mockEntityService,
      mockRelationshipService,
      mockSearchService,
      mockIntelligenceService
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Contact Creation Workflow', () => {
    it('should create contact with basic data', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        phone: '+1234567890',
      };

      const mockContact = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: contactData,
      };

      // Mock no duplicates found
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [],
      });

      // Mock contact creation
      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: mockContact,
      });

      // Mock relation creation responses
      const mockEmailEntity = { id: 'email-1', type: 'Email' };
      const mockPhoneEntity = { id: 'phone-1', type: 'Phone' };
      const mockEmailRelation = { id: 'rel-1', relation_type: 'has_email' };
      const mockPhoneRelation = { id: 'rel-2', relation_type: 'has_phone' };

      mockEntityService.createEntity
        .mockResolvedValueOnce({ success: true, data: mockContact }) // Contact
        .mockResolvedValueOnce({ success: true, data: mockEmailEntity }) // Email
        .mockResolvedValueOnce({ success: true, data: mockPhoneEntity }); // Phone

      mockRelationshipService.addEmailToContact.mockResolvedValue({
        success: true,
        data: mockEmailRelation,
      });

      mockRelationshipService.addPhoneToContact.mockResolvedValue({
        success: true,
        data: mockPhoneRelation,
      });

      const result = await workflowService.createContact({
        contact_data: contactData,
        auto_deduplicate: true,
        create_relations: true,
        user_id: 'user-1',
      });

      expect(result.success).toBe(true);
      expect(result.data?.contact.id).toBe('contact-1');
      expect(result.data?.was_merged).toBe(false);
      expect(result.data?.created_relations.length).toBe(2);
      expect(result.data?.duplicates_found.length).toBe(0);
    });

    it('should detect and warn about duplicates when auto-merge disabled', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      };

      const mockDuplicate = {
        id: 'contact-existing',
        type: 'Contact',
        name: 'John Doe',
        properties: contactData,
      };

      const mockContact = {
        id: 'contact-new',
        type: 'Contact',
        name: 'John Doe',
        properties: contactData,
      };

      // Mock duplicates found
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [
          {
            entity: mockDuplicate,
            similarity: 0.85,
            highlights: ['email'],
          },
        ],
      });

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: mockContact,
      });

      const result = await workflowService.createContact({
        contact_data: contactData,
        auto_deduplicate: true,
        auto_merge: false,
        create_relations: false,
      });

      expect(result.success).toBe(true);
      expect(result.data?.contact.id).toBe('contact-new');
      expect(result.data?.was_merged).toBe(false);
      expect(result.data?.duplicates_found.length).toBe(1);
      expect(result.data?.warnings.length).toBe(1);
      expect(result.data?.warnings[0]).toContain('potential duplicates');
    });

    it('should auto-merge high-similarity duplicates', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      };

      const mockExistingContact = {
        id: 'contact-existing',
        type: 'Contact',
        name: 'John Doe',
        properties: { first_name: 'John', last_name: 'Doe' },
      };

      const mockMergedContact = {
        id: 'contact-existing',
        type: 'Contact',
        name: 'John Doe',
        properties: contactData,
      };

      // Mock high-similarity duplicate found
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [
          {
            entity: mockExistingContact,
            similarity: 0.95,
            highlights: ['email', 'name'],
          },
        ],
      });

      // Mock merge operations
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: mockExistingContact,
      });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: mockMergedContact,
      });

      mockRelationshipService.getEntityRelations.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await workflowService.createContact({
        contact_data: contactData,
        auto_deduplicate: true,
        auto_merge: true,
        user_id: 'user-1',
      });

      expect(result.success).toBe(true);
      expect(result.data?.contact.id).toBe('contact-existing');
      expect(result.data?.was_merged).toBe(true);
      expect(result.data?.merged_with).toEqual(['contact-existing']);
    });

    it('should create company relation when company is specified', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        company: 'Acme Corp',
        title: 'Software Engineer',
      };

      const mockContact = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: contactData,
      };

      const mockCompany = {
        id: 'company-1',
        type: 'Company',
        name: 'Acme Corp',
        properties: { name: 'Acme Corp' },
      };

      const mockCompanyRelation = {
        id: 'rel-company',
        relation_type: 'works_at',
        properties: { role: 'Software Engineer' },
      };

      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: mockContact,
      });

      // Mock company search - not found, so create new
      mockSearchService.search.mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity
        .mockResolvedValueOnce({ success: true, data: mockContact }) // Contact
        .mockResolvedValueOnce({ success: true, data: mockCompany }); // Company

      mockRelationshipService.linkContactToCompany.mockResolvedValue({
        success: true,
        data: mockCompanyRelation,
      });

      const result = await workflowService.createContact({
        contact_data: contactData,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith({
        type: 'Company',
        data: { name: 'Acme Corp', company_name: 'Acme Corp' },
        userId: undefined,
      });
      expect(mockRelationshipService.linkContactToCompany).toHaveBeenCalledWith(
        'contact-1',
        'company-1',
        'Software Engineer'
      );
    });

    it('should link to existing company when found', async () => {
      const contactData = {
        first_name: 'Jane',
        last_name: 'Smith',
        company: 'Existing Corp',
      };

      const mockContact = {
        id: 'contact-1',
        type: 'Contact',
        name: 'Jane Smith',
        properties: contactData,
      };

      const mockExistingCompany = {
        id: 'company-existing',
        type: 'Company',
        name: 'Existing Corp',
        properties: { name: 'Existing Corp' },
      };

      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: mockContact,
      });

      // Mock company search - found existing
      mockSearchService.search.mockResolvedValue({
        success: true,
        data: [{ entity: mockExistingCompany }],
      });

      mockRelationshipService.linkContactToCompany.mockResolvedValue({
        success: true,
        data: { id: 'rel-1', relation_type: 'works_at' },
      });

      const result = await workflowService.createContact({
        contact_data: contactData,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(mockRelationshipService.linkContactToCompany).toHaveBeenCalledWith(
        'contact-1',
        'company-existing',
        undefined
      );
    });

    it('should handle validation errors', async () => {
      const invalidContactData = {
        first_name: '', // Invalid - empty required field in some contexts
        email: 'invalid-email', // Invalid format
      };

      const result = await workflowService.createContact({
        contact_data: invalidContactData,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('Entity Merging', () => {
    it('should merge entities with properties strategy', async () => {
      const primaryEntity = {
        id: 'primary-1',
        type: 'Contact',
        name: 'John Doe',
        properties: { first_name: 'John', email: 'john@example.com' },
      };

      const duplicateEntity = {
        id: 'duplicate-1',
        type: 'Contact',
        name: 'J. Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          phone: '+1234567890',
        },
      };

      const mergedEntity = {
        id: 'primary-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          phone: '+1234567890',
        },
      };

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primaryEntity })
        .mockResolvedValueOnce({ success: true, data: duplicateEntity });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: mergedEntity,
      });

      mockRelationshipService.getEntityRelations.mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      const result = await workflowService.mergeEntities({
        primary_entity_id: 'primary-1',
        duplicate_entity_ids: ['duplicate-1'],
        merge_strategy: 'properties',
        merge_relations: false,
        user_id: 'user-1',
      });

      expect(result.success).toBe(true);
      expect(result.data?.merged_entity.properties).toEqual({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        phone: '+1234567890',
      });
      expect(result.data?.archived_entities).toEqual(['duplicate-1']);
    });

    it('should merge relations when merge_relations is true', async () => {
      const primaryEntity = {
        id: 'primary-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {},
      };

      const duplicateEntity = {
        id: 'duplicate-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {},
      };

      const duplicateRelation = {
        id: 'rel-1',
        from_entity_id: 'duplicate-1',
        to_entity_id: 'email-1',
        relation_type: 'has_email',
        properties: { is_primary: true },
      };

      const newRelation = {
        id: 'rel-new',
        from_entity_id: 'primary-1',
        to_entity_id: 'email-1',
        relation_type: 'has_email',
        properties: { is_primary: true },
      };

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primaryEntity })
        .mockResolvedValueOnce({ success: true, data: duplicateEntity });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: primaryEntity,
      });

      mockRelationshipService.getEntityRelations.mockResolvedValue({
        success: true,
        data: [duplicateRelation],
      });

      mockRelationshipService.relationExists.mockResolvedValue({
        success: true,
        data: false,
      });

      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: newRelation,
      });

      mockRelationshipService.deleteRelation.mockResolvedValue({
        success: true,
      });

      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      const result = await workflowService.mergeEntities({
        primary_entity_id: 'primary-1',
        duplicate_entity_ids: ['duplicate-1'],
        merge_strategy: 'properties',
        merge_relations: true,
        user_id: 'user-1',
      });

      expect(result.success).toBe(true);
      expect(result.data?.merged_relations.length).toBe(1);
      expect(result.data?.merged_relations[0].from_entity_id).toBe('primary-1');

      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith({
        from: 'primary-1',
        to: 'email-1',
        type: 'has_email',
        properties: { is_primary: true },
        strength: undefined,
        confidence: undefined,
        userId: 'user-1',
      });
    });

    it('should skip creating duplicate relations', async () => {
      const primaryEntity = { id: 'primary-1', properties: {} };
      const duplicateEntity = { id: 'duplicate-1', properties: {} };

      const duplicateRelation = {
        id: 'rel-1',
        from_entity_id: 'duplicate-1',
        to_entity_id: 'email-1',
        relation_type: 'has_email',
      };

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primaryEntity })
        .mockResolvedValueOnce({ success: true, data: duplicateEntity });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: primaryEntity,
      });

      mockRelationshipService.getEntityRelations.mockResolvedValue({
        success: true,
        data: [duplicateRelation],
      });

      // Relation already exists
      mockRelationshipService.relationExists.mockResolvedValue({
        success: true,
        data: true,
      });

      mockRelationshipService.deleteRelation.mockResolvedValue({
        success: true,
      });

      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      const result = await workflowService.mergeEntities({
        primary_entity_id: 'primary-1',
        duplicate_entity_ids: ['duplicate-1'],
        merge_strategy: 'properties',
        merge_relations: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.merged_relations.length).toBe(0);
      expect(mockRelationshipService.createRelation).not.toHaveBeenCalled();
    });

    it('should handle merge failures gracefully', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: false,
        error: 'Entity not found',
      });

      const result = await workflowService.mergeEntities({
        primary_entity_id: 'nonexistent',
        duplicate_entity_ids: ['duplicate-1'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Primary entity');
    });
  });

  describe('Bulk Import', () => {
    it('should import multiple entities with deduplication', async () => {
      const importData = [
        {
          entity_type: 'Contact' as const,
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          },
        },
        {
          entity_type: 'Contact' as const,
          properties: {
            first_name: 'Jane',
            last_name: 'Smith',
            email: 'jane@example.com',
          },
        },
        {
          entity_type: 'Company' as const,
          properties: { name: 'Acme Corp', industry: 'Technology' },
        },
      ];

      const mockContacts = importData.slice(0, 2).map((item, index) => ({
        id: `contact-${index + 1}`,
        type: 'Contact',
        name: `${item.properties.first_name} ${item.properties.last_name}`,
        properties: item.properties,
      }));

      const mockCompany = {
        id: 'company-1',
        type: 'Company',
        name: 'Acme Corp',
        properties: importData[2].properties,
      };

      // Mock no duplicates found
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [],
      });

      // Mock entity creation
      mockEntityService.createEntity
        .mockResolvedValueOnce({ success: true, data: mockContacts[0] })
        .mockResolvedValueOnce({ success: true, data: mockContacts[1] })
        .mockResolvedValueOnce({ success: true, data: mockCompany });

      const result = await workflowService.bulkImport({
        data: importData,
        batch_size: 10,
        auto_deduplicate: true,
        create_relations: false,
        user_id: 'user-1',
      });

      expect(result.success).toBe(true);
      expect(result.data?.total_processed).toBe(3);
      expect(result.data?.created.length).toBe(3);
      expect(result.data?.updated.length).toBe(0);
      expect(result.data?.errors.length).toBe(0);
    });

    it('should update existing entities when duplicates are found', async () => {
      const importData = [
        {
          entity_type: 'Contact' as const,
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            phone: '+1234567890',
          },
        },
      ];

      const existingContact = {
        id: 'existing-contact',
        type: 'Contact',
        name: 'John Doe',
        properties: { first_name: 'John', last_name: 'Doe' },
      };

      const updatedContact = {
        id: 'existing-contact',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          phone: '+1234567890',
        },
      };

      // Mock duplicate found
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [
          {
            entity: existingContact,
            similarity: 0.9,
          },
        ],
      });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: updatedContact,
      });

      const result = await workflowService.bulkImport({
        data: importData,
        auto_deduplicate: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.total_processed).toBe(1);
      expect(result.data?.created.length).toBe(0);
      expect(result.data?.updated.length).toBe(1);
      expect(result.data?.updated[0].id).toBe('existing-contact');
    });

    it('should handle batch processing errors', async () => {
      const importData = [
        {
          entity_type: 'Contact' as const,
          properties: { first_name: 'Valid', last_name: 'Contact' },
        },
        {
          entity_type: 'Contact' as const,
          properties: { invalid_field: 'causes error' },
        },
      ];

      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'contact-1',
            type: 'Contact',
            properties: importData[0].properties,
          },
        })
        .mockRejectedValueOnce(new Error('Validation failed'));

      const result = await workflowService.bulkImport({
        data: importData,
        batch_size: 2,
      });

      expect(result.success).toBe(true);
      expect(result.data?.total_processed).toBe(2);
      expect(result.data?.created.length).toBe(1);
      expect(result.data?.errors.length).toBe(1);
      expect(result.data?.errors[0].error).toContain('Validation failed');
    });

    it('should create contact relations during bulk import', async () => {
      const importData = [
        {
          entity_type: 'Contact' as const,
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
            company: 'Acme Corp',
          },
        },
      ];

      const mockContact = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: importData[0].properties,
      };

      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: mockContact,
      });

      // Mock createContactRelations via the private method call
      const createContactRelationsSpy = vi.spyOn(
        workflowService as any,
        'createContactRelations'
      );
      createContactRelationsSpy.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await workflowService.bulkImport({
        data: importData,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(createContactRelationsSpy).toHaveBeenCalledWith(
        mockContact,
        undefined
      );
    });
  });

  describe('Custom Workflows', () => {
    it('should execute a simple workflow', async () => {
      const workflow = {
        name: 'Test Workflow',
        description: 'A test workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact',
            type: 'create_entity' as const,
            parameters: {
              type: 'Contact',
              data: { first_name: 'Test', last_name: 'User' },
            },
            required: true,
          },
          {
            id: 'step-2',
            name: 'Search Contacts',
            type: 'search' as const,
            parameters: {
              query: 'Test User',
              entity_types: ['Contact'],
              limit: 10,
            },
          },
        ],
        user_id: 'user-1',
      };

      const mockContact = {
        id: 'contact-1',
        type: 'Contact',
        name: 'Test User',
        properties: { first_name: 'Test', last_name: 'User' },
      };

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: mockContact,
      });

      mockSearchService.search.mockResolvedValue({
        success: true,
        data: [{ entity: mockContact, score: 10 }],
      });

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data?.status).toBe('completed');
      expect(result.data?.workflow_name).toBe('Test Workflow');
      expect(Object.keys(result.data?.results || {})).toEqual([
        'step-1',
        'step-2',
      ]);
    });

    it('should handle workflow step conditions', async () => {
      const workflow = {
        name: 'Conditional Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Setup',
            type: 'validate' as const,
            parameters: {},
          },
          {
            id: 'step-2',
            name: 'Conditional Step',
            type: 'create_entity' as const,
            parameters: {
              type: 'Contact',
              data: { first_name: 'Conditional' },
            },
            conditions: [
              {
                field: 'valid',
                operator: 'equals' as const,
                value: true,
              },
            ],
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data?.status).toBe('completed');
      // Step 1 sets valid: true, so step 2 should execute
      expect(result.data?.results['step-1']).toEqual({ valid: true });
    });

    it('should handle workflow execution failures', async () => {
      const workflow = {
        name: 'Failing Workflow',
        steps: [
          {
            id: 'failing-step',
            name: 'Failing Step',
            type: 'create_entity' as const,
            parameters: {
              type: 'Contact',
              data: { first_name: 'Test' },
            },
          },
        ],
      };

      mockEntityService.createEntity.mockRejectedValue(
        new Error('Creation failed')
      );

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Creation failed');
    });

    it('should evaluate different condition operators', () => {
      const workflowService_: any = workflowService;

      const context = {
        status: 'active',
        count: 5,
        description: 'contains test string',
        data: { exists: true },
        missing: undefined,
      };

      // Test equals
      expect(
        workflowService_.evaluateConditions(
          [{ field: 'status', operator: 'equals', value: 'active' }],
          context
        )
      ).toBe(true);

      // Test not_equals
      expect(
        workflowService_.evaluateConditions(
          [{ field: 'status', operator: 'not_equals', value: 'inactive' }],
          context
        )
      ).toBe(true);

      // Test contains
      expect(
        workflowService_.evaluateConditions(
          [{ field: 'description', operator: 'contains', value: 'test' }],
          context
        )
      ).toBe(true);

      // Test exists
      expect(
        workflowService_.evaluateConditions(
          [{ field: 'data', operator: 'exists', value: null }],
          context
        )
      ).toBe(true);

      expect(
        workflowService_.evaluateConditions(
          [{ field: 'missing', operator: 'exists', value: null }],
          context
        )
      ).toBe(false);

      // Test greater_than
      expect(
        workflowService_.evaluateConditions(
          [{ field: 'count', operator: 'greater_than', value: 3 }],
          context
        )
      ).toBe(true);

      // Test less_than
      expect(
        workflowService_.evaluateConditions(
          [{ field: 'count', operator: 'less_than', value: 10 }],
          context
        )
      ).toBe(true);
    });

    it('should handle unknown workflow step types', async () => {
      const workflow = {
        name: 'Invalid Workflow',
        steps: [
          {
            id: 'unknown-step',
            name: 'Unknown Step',
            type: 'unknown_type' as any,
            parameters: {},
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Unknown workflow step type');
    });
  });

  describe('Entity Extraction from Text', () => {
    it('should extract and create entities from text', async () => {
      const text =
        'John Doe works at Acme Corp as a Software Engineer. His email is john@acme.com.';

      const extractedEntities = [
        {
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', last_name: 'Doe' },
          confidence: 0.9,
        },
        {
          type: 'Company',
          name: 'Acme Corp',
          properties: { name: 'Acme Corp' },
          confidence: 0.8,
        },
      ];

      const createdContact = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: extractedEntities[0].properties,
      };

      const createdCompany = {
        id: 'company-1',
        type: 'Company',
        name: 'Acme Corp',
        properties: extractedEntities[1].properties,
      };

      const inferredRelation = {
        from_entity_id: 'contact-1',
        to_entity_id: 'company-1',
        relation_type: 'works_at',
        properties: { role: 'Software Engineer' },
        confidence: 0.8,
      };

      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: extractedEntities,
      });

      // Mock search for existing entities - none found
      mockSearchService.search.mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity
        .mockResolvedValueOnce({ success: true, data: createdContact })
        .mockResolvedValueOnce({ success: true, data: createdCompany });

      mockIntelligenceService.inferRelationships.mockResolvedValue({
        success: true,
        data: [inferredRelation],
      });

      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'rel-1', ...inferredRelation },
      });

      const result = await workflowService.extractAndCreateEntities(
        text,
        'business_context',
        'user-1'
      );

      expect(result.success).toBe(true);
      expect(result.data?.entities.length).toBe(2);
      expect(result.data?.relations.length).toBe(2); // One relation for each entity
      expect(mockIntelligenceService.extractEntities).toHaveBeenCalledWith(
        {
          text,
          context: 'business_context',
          confidence_threshold: 0.7,
        },
        {
          service: 'WorkflowService',
          operation: 'extractAndCreateEntities',
        }
      );
    });

    it('should use existing entities when found', async () => {
      const text = 'Contact existing person at known company.';

      const extractedEntities = [
        {
          type: 'Contact',
          name: 'Existing Person',
          properties: { first_name: 'Existing', last_name: 'Person' },
          confidence: 0.9,
        },
      ];

      const existingContact = {
        id: 'contact-existing',
        type: 'Contact',
        name: 'Existing Person',
        properties: { first_name: 'Existing', last_name: 'Person' },
      };

      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: true,
        data: extractedEntities,
      });

      // Mock search finding existing entity
      mockSearchService.search.mockResolvedValue({
        success: true,
        data: [{ entity: existingContact, score: 10 }],
      });

      mockIntelligenceService.inferRelationships.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await workflowService.extractAndCreateEntities(
        text,
        undefined,
        'user-1'
      );

      expect(result.success).toBe(true);
      expect(result.data?.entities.length).toBe(0); // No new entities created
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
    });

    it('should handle extraction service failures', async () => {
      const text = 'Some text to analyze.';

      mockIntelligenceService.extractEntities.mockResolvedValue({
        success: false,
        error: 'Extraction service unavailable',
      });

      const result = await workflowService.extractAndCreateEntities(text);

      expect(result.success).toBe(true);
      expect(result.data?.entities.length).toBe(0);
      expect(result.data?.relations.length).toBe(0);
    });
  });

  describe('Property Merging Strategies', () => {
    it('should merge properties using properties strategy', () => {
      const workflowService_: any = workflowService;

      const primary = { first_name: 'John', email: 'john@example.com' };
      const duplicates = [
        { properties: { last_name: 'Doe', phone: '+1234567890' } },
        { properties: { company: 'Acme Corp', email: '' } }, // Empty email should be ignored
      ];

      const result = workflowService_.mergeProperties(
        primary,
        duplicates,
        'properties'
      );

      expect(result).toEqual({
        first_name: 'John',
        email: 'john@example.com',
        last_name: 'Doe',
        phone: '+1234567890',
        company: 'Acme Corp',
      });
    });

    it('should merge properties using latest strategy', () => {
      const workflowService_: any = workflowService;

      const primary = { first_name: 'John', email: 'john@example.com' };
      const duplicates = [
        { properties: { first_name: 'Jonathan', phone: '+1234567890' } },
      ];

      const result = workflowService_.mergeProperties(
        primary,
        duplicates,
        'latest'
      );

      expect(result).toEqual({
        first_name: 'Jonathan', // Overridden by latest
        email: 'john@example.com',
        phone: '+1234567890',
      });
    });

    it('should not merge properties using manual strategy', () => {
      const workflowService_: any = workflowService;

      const primary = { first_name: 'John', email: 'john@example.com' };
      const duplicates = [
        { properties: { last_name: 'Doe', phone: '+1234567890' } },
      ];

      const result = workflowService_.mergeProperties(
        primary,
        duplicates,
        'manual'
      );

      expect(result).toEqual(primary); // No automatic merging
    });
  });

  describe('Error Handling and Edge Cases', () => {
    it('should handle database transaction failures', async () => {
      const contactData = {
        first_name: 'Test',
        last_name: 'Contact',
      };

      // Mock transaction failure
      mockEntityService.createEntity.mockRejectedValue(
        new Error('Database constraint violation')
      );

      const result = await workflowService.createContact({
        contact_data: contactData,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database constraint violation');
    });

    it('should handle workflow storage operations', async () => {
      const workflow = {
        name: 'Simple Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Validate',
            type: 'validate' as const,
            parameters: {},
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);

      // Verify workflow execution was stored
      expect(mockDb.db.prepare).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO workflow_executions')
      );
    });

    it('should handle empty bulk import data', async () => {
      const result = await workflowService.bulkImport({
        data: [],
        batch_size: 50,
      });

      expect(result.success).toBe(true);
      expect(result.data?.total_processed).toBe(0);
      expect(result.data?.created.length).toBe(0);
      expect(result.data?.errors.length).toBe(0);
    });

    it('should handle merge with non-existent primary entity', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: null,
      });

      const result = await workflowService.mergeEntities({
        primary_entity_id: 'nonexistent',
        duplicate_entity_ids: ['duplicate-1'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Primary entity nonexistent not found');
    });

    it('should handle workflow execution with empty steps', async () => {
      const workflow = {
        name: 'Empty Workflow',
        steps: [],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data?.status).toBe('completed');
      expect(Object.keys(result.data?.results || {})).toEqual([]);
    });
  });

  describe('Workflow Step Types', () => {
    it('should handle create_relation workflow step', async () => {
      const workflowService_: any = workflowService;

      const step = {
        id: 'relation-step',
        name: 'Create Relation',
        type: 'create_relation' as const,
        parameters: {
          from: 'contact-1',
          to: 'email-1',
          type: 'has_email',
          properties: { is_primary: true },
        },
      };

      const execution = {
        id: 'exec-1',
        workflow_name: 'Test',
        status: 'running' as const,
        context: {},
        results: {},
        started_at: new Date(),
        user_id: 'user-1',
      };

      const mockRelation = {
        id: 'rel-1',
        from_entity_id: 'contact-1',
        to_entity_id: 'email-1',
        relation_type: 'has_email',
      };

      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: mockRelation,
      });

      const result = await workflowService_.executeWorkflowStep(
        step,
        execution
      );

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockRelation);
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
        properties: { is_primary: true },
        userId: 'user-1',
      });
    });
  });
});
