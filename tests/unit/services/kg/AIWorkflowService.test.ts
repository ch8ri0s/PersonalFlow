/**
 * AIWorkflowService Unit Tests
 *
 * Tests AI-specific workflow methods:
 * - executeWorkflow() — custom workflow execution engine
 * - extractAndCreateEntities() — AI entity extraction from text
 *
 * Removed methods (migrated to specialized services):
 * - mergeEntities() → EntityMergeService
 * - bulkImport() → BulkImportService
 * - createContact() → ContactWorkflowService
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AIWorkflowService } from '../../../../src/services/kg/AIWorkflowService';
import type { DatabaseService } from '../../../../src/types/services';
import { createMockDatabase } from '../../../helpers/mockDatabase';

describe('AIWorkflowService', () => {
  let workflowService: AIWorkflowService;
  let mockDb: any;
  let mockEntityService: any;
  let mockRelationshipService: any;
  let mockSearchService: any;
  let mockIntelligenceService: any;

  beforeEach(() => {
    // Use shared mock database with Phase 2 transaction support
    mockDb = createMockDatabase();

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

    workflowService = new AIWorkflowService(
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
          service: 'AIWorkflowService',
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
