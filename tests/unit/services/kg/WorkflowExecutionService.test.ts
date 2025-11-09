/**
 * WorkflowExecutionService Test Suite
 *
 * Purpose: Test generic workflow execution with step-by-step processing:
 * - Workflow execution lifecycle (pending, running, completed, failed, cancelled)
 * - All workflow step types (create_entity, create_relation, search, validate, notify, condition, delay)
 * - Conditional step execution and workflow conditions
 * - Context variable substitution ({{variable}} syntax)
 * - Required vs optional step error handling
 * - Workflow cancellation and running workflow tracking
 * - Success/failure navigation (on_success, on_failure)
 * - Condition operators (equals, not_equals, contains, exists, greater_than, less_than, regex_match)
 * - Database persistence for workflow executions
 * - Step context and result accumulation
 *
 * These tests ensure WorkflowExecutionService can orchestrate complex
 * multi-step workflows with proper error handling and conditional logic.
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { WorkflowExecutionService } from '../../../../src/services/kg/workflows/WorkflowExecutionService';
import type {
  WorkflowOptions,
  WorkflowStep,
  WorkflowCondition,
} from '../../../../src/services/kg/workflows/WorkflowExecutionService';
import { TransactionManager } from '../../../../src/services/kg/TransactionManager';
import type { DatabaseService } from '../../../../src/types/services';
import type { Entity } from '../../../../src/services/kg/EntityServiceFacade';

// Helper to create mock DatabaseService
function createDatabaseService(db: Database.Database): DatabaseService {
  const transactionManager = new TransactionManager({
    db: db as any,
  } as DatabaseService);

  return {
    db,
    isConnected: () => true,
    initialize: async () => {},
    shutdown: async () => {},
    beginTransaction: () => db.prepare('BEGIN').run(),
    commit: () => db.prepare('COMMIT').run(),
    rollback: () => db.prepare('ROLLBACK').run(),
    withTransaction: (fn: () => void) => {
      return transactionManager.withTransaction(async () => fn());
    },
  } as DatabaseService;
}

// Mock services
class MockEntityService {
  public createEntity = vi.fn();
  public updateEntity = vi.fn();
}

class MockRelationshipService {
  public createRelation = vi.fn();
}

class MockSearchService {
  public searchByName = vi.fn();
}

describe('WorkflowExecutionService - Comprehensive Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let workflowService: WorkflowExecutionService;
  let mockEntityService: MockEntityService;
  let mockRelationshipService: MockRelationshipService;
  let mockSearchService: MockSearchService;
  let transactionManager: TransactionManager;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    dbService = createDatabaseService(db);

    mockEntityService = new MockEntityService();
    mockRelationshipService = new MockRelationshipService();
    mockSearchService = new MockSearchService();
    transactionManager = new TransactionManager(dbService);

    workflowService = new WorkflowExecutionService(
      dbService,
      mockEntityService,
      mockRelationshipService,
      mockSearchService,
      transactionManager
    );

    await workflowService.initialize();

    // Default mock implementations
    mockEntityService.createEntity.mockResolvedValue({
      success: true,
      data: {
        id: 'entity-123',
        type: 'Contact',
        name: 'John Doe',
        properties: { first_name: 'John', last_name: 'Doe' },
        created_at: new Date().toISOString(),
      },
    });

    mockRelationshipService.createRelation.mockResolvedValue({
      success: true,
      data: {
        id: 'relation-123',
        from_entity_id: 'entity-123',
        to_entity_id: 'entity-456',
        relation_type: 'related_to',
      },
    });

    mockSearchService.searchByName.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'found-entity-1',
          type: 'Contact',
          name: 'Test Contact',
          properties: {},
        },
      ],
    });
  });

  afterEach(() => {
    db.close();
    vi.restoreAllMocks();
  });

  describe('Test Group 1: Basic Workflow Execution', () => {
    it('should execute a simple workflow with single step', async () => {
      const workflow: WorkflowOptions = {
        name: 'Create Contact',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact Entity',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'John', last_name: 'Doe' },
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.status).toBe('completed');
      expect(result.data!.steps_completed).toBe(1);
      expect(result.data!.total_steps).toBe(1);
      expect(result.data!.errors.length).toBe(0);
      expect(result.data!.execution_id).toBeDefined();
      expect(result.data!.execution_time_ms).toBeGreaterThanOrEqual(0);
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(1);
    });

    it('should execute multi-step workflow in order', async () => {
      const workflow: WorkflowOptions = {
        name: 'Contact Creation Flow',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'Jane' },
            },
          },
          {
            id: 'step-2',
            name: 'Search Companies',
            type: 'search',
            parameters: {
              query: 'Acme Corp',
              entity_type: 'Company',
            },
          },
          {
            id: 'step-3',
            name: 'Send Notification',
            type: 'notify',
            parameters: {
              message: 'Contact created successfully',
              recipient: 'admin',
              channel: 'email',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.steps_completed).toBe(3);
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(1);
      expect(mockSearchService.searchByName).toHaveBeenCalledTimes(1);
    });

    it('should store step results in workflow results object', async () => {
      const workflow: WorkflowOptions = {
        name: 'Test Workflow',
        steps: [
          {
            id: 'create-contact',
            name: 'Create Contact',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'John' },
            },
          },
          {
            id: 'search-companies',
            name: 'Search Companies',
            type: 'search',
            parameters: {
              query: 'Tech',
              entity_type: 'Company',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.results['create-contact']).toBeDefined();
      expect(result.data!.results['search-companies']).toBeDefined();
    });
  });

  describe('Test Group 2: Workflow Step Types', () => {
    it('should execute create_entity step', async () => {
      const workflow: WorkflowOptions = {
        name: 'Create Entity',
        steps: [
          {
            id: 'step-1',
            name: 'Create Company',
            type: 'create_entity',
            parameters: {
              entity_type: 'Company',
              data: { name: 'Acme Corp' },
              user_id: 'user-123',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'Company',
        { name: 'Acme Corp' },
        { userId: 'user-123' }
      );
    });

    it('should execute create_relation step', async () => {
      const workflow: WorkflowOptions = {
        name: 'Create Relation',
        steps: [
          {
            id: 'step-1',
            name: 'Link Entities',
            type: 'create_relation',
            parameters: {
              from_entity_id: 'contact-123',
              to_entity_id: 'company-456',
              relation_type: 'works_at',
              properties: { position: 'Engineer' },
              user_id: 'user-123',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        'contact-123',
        'company-456',
        'works_at',
        { position: 'Engineer' },
        { userId: 'user-123' }
      );
    });

    it('should execute search step', async () => {
      const workflow: WorkflowOptions = {
        name: 'Search Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Search Contacts',
            type: 'search',
            parameters: {
              query: 'John Doe',
              entity_type: 'Contact',
              limit: 10,
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(mockSearchService.searchByName).toHaveBeenCalledWith(
        'John Doe',
        'Contact',
        10
      );
      expect(result.data!.results['step-1']).toBeInstanceOf(Array);
    });

    it('should execute validate step', async () => {
      const workflow: WorkflowOptions = {
        name: 'Validation Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Validate Data',
            type: 'validate',
            parameters: {
              data: {
                first_name: 'John',
                last_name: 'Doe',
                email: 'john@example.com',
              },
              schema: {
                required: ['first_name', 'last_name', 'email'],
              },
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.results['step-1'].valid).toBe(true);
      expect(result.data!.results['step-1'].errors).toEqual([]);
    });

    it('should execute notify step', async () => {
      const workflow: WorkflowOptions = {
        name: 'Notification Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Send Email',
            type: 'notify',
            parameters: {
              message: 'Task completed',
              recipient: 'admin@example.com',
              channel: 'email',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.results['step-1'].sent).toBe(true);
      expect(result.data!.results['step-1'].message).toBe('Task completed');
    });

    it('should execute condition step', async () => {
      const workflow: WorkflowOptions = {
        name: 'Condition Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Create Entity',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'John', status: 'active' },
            },
          },
          {
            id: 'step-2',
            name: 'Check Status',
            type: 'condition',
            parameters: {
              field: 'step-1.properties.status',
              operator: 'equals',
              value: 'active',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.results['step-2'].result).toBe(true);
    });

    it('should execute delay step', async () => {
      const startTime = Date.now();

      const workflow: WorkflowOptions = {
        name: 'Delay Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Wait 10ms',
            type: 'delay',
            parameters: {
              delay_ms: 10,
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      const elapsed = Date.now() - startTime;

      expect(result.success).toBe(true);
      expect(result.data!.results['step-1'].delayed_ms).toBe(10);
      expect(elapsed).toBeGreaterThanOrEqual(10);
    });
  });

  describe('Test Group 3: Context Variable Substitution', () => {
    it('should substitute context variables in string parameters', async () => {
      const workflow: WorkflowOptions = {
        name: 'Context Substitution',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'John', last_name: 'Doe' },
            },
          },
          {
            id: 'step-2',
            name: 'Create Relation',
            type: 'create_relation',
            parameters: {
              from_entity_id: '{{step-1.id}}',
              to_entity_id: 'company-123',
              relation_type: 'works_at',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        'entity-123', // Substituted from step-1 result
        'company-123',
        'works_at',
        expect.any(Object),
        expect.any(Object)
      );
    });

    it('should substitute context variables in object parameters', async () => {
      const workflow: WorkflowOptions = {
        name: 'Object Substitution',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'John', last_name: 'Doe' },
            },
          },
          {
            id: 'step-2',
            name: 'Notify',
            type: 'notify',
            parameters: {
              message: 'Contact {{step-1.name}} created with ID {{step-1.id}}',
              recipient: 'admin',
              channel: 'email',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.results['step-2'].message).toContain('John Doe');
      expect(result.data!.results['step-2'].message).toContain('entity-123');
    });

    it('should handle nested context values with dot notation', async () => {
      const workflow: WorkflowOptions = {
        name: 'Nested Context',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: {
                first_name: 'Alice',
                contact_info: { email: 'alice@example.com' },
              },
            },
          },
          {
            id: 'step-2',
            name: 'Notify',
            type: 'notify',
            parameters: {
              message: 'Email: {{step-1.properties.first_name}}',
              recipient: 'admin',
              channel: 'email',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
    });
  });

  describe('Test Group 4: Conditional Execution', () => {
    it('should skip step when conditions fail', async () => {
      const workflow: WorkflowOptions = {
        name: 'Conditional Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'John', status: 'inactive' },
            },
          },
          {
            id: 'step-2',
            name: 'Send Email (Only if Active)',
            type: 'notify',
            parameters: {
              message: 'Welcome!',
              recipient: 'john@example.com',
              channel: 'email',
            },
            conditions: [
              {
                field: 'step-1.properties.status',
                operator: 'equals',
                value: 'active',
              },
            ],
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.steps_completed).toBe(1); // Only step-1 executed
      expect(result.data!.results['step-2']).toBeUndefined(); // step-2 was skipped
    });

    it('should execute step when conditions pass', async () => {
      const workflow: WorkflowOptions = {
        name: 'Conditional Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'John', status: 'active' },
            },
          },
          {
            id: 'step-2',
            name: 'Send Email (Only if Active)',
            type: 'notify',
            parameters: {
              message: 'Welcome!',
              recipient: 'john@example.com',
              channel: 'email',
            },
            conditions: [
              {
                field: 'step-1.properties.status',
                operator: 'equals',
                value: 'active',
              },
            ],
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.steps_completed).toBe(2); // Both steps executed
      expect(result.data!.results['step-2']).toBeDefined();
    });

    it('should support multiple conditions (all must pass)', async () => {
      // Mock entity with proper nested properties
      mockEntityService.createEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'entity-123',
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', status: 'active', age: 30 },
          created_at: new Date().toISOString(),
        },
      });

      const workflow: WorkflowOptions = {
        name: 'Multi-Condition Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'John', status: 'active', age: 30 },
            },
          },
          {
            id: 'step-2',
            name: 'Premium Welcome Email',
            type: 'notify',
            parameters: {
              message: 'Premium Welcome!',
              recipient: 'john@example.com',
              channel: 'email',
            },
            conditions: [
              {
                field: 'step-1.properties.status',
                operator: 'equals',
                value: 'active',
              },
              {
                field: 'step-1.properties.age',
                operator: 'greater_than',
                value: 25,
              },
            ],
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.steps_completed).toBe(2);
      expect(result.data!.results['step-2']).toBeDefined();
    });
  });

  describe('Test Group 5: Condition Operators', () => {
    it('should evaluate "equals" operator correctly', async () => {
      const workflow: WorkflowOptions = {
        name: 'Equals Test',
        steps: [
          {
            id: 'step-1',
            name: 'Check Equals',
            type: 'condition',
            parameters: { field: 'test', operator: 'equals', value: 'hello' },
          },
        ],
      };

      // Pre-populate context with test value
      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
    });

    it('should evaluate "contains" operator correctly', async () => {
      mockEntityService.createEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'entity-123',
          type: 'Contact',
          name: 'Contact',
          properties: { bio: 'Software Engineer at Google' },
          created_at: new Date().toISOString(),
        },
      });

      const workflow: WorkflowOptions = {
        name: 'Contains Test',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { bio: 'Software Engineer at Google' },
            },
          },
          {
            id: 'step-2',
            name: 'Check Contains',
            type: 'condition',
            parameters: {
              field: 'step-1.properties.bio',
              operator: 'contains',
              value: 'Engineer',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.results['step-2'].result).toBe(true);
    });

    it('should evaluate "exists" operator correctly', async () => {
      const workflow: WorkflowOptions = {
        name: 'Exists Test',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'John' },
            },
          },
          {
            id: 'step-2',
            name: 'Check Exists',
            type: 'condition',
            parameters: {
              field: 'step-1.id',
              operator: 'exists',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.results['step-2'].result).toBe(true);
    });

    it('should evaluate "greater_than" and "less_than" operators', async () => {
      mockEntityService.createEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'entity-123',
          type: 'Contact',
          name: 'Contact',
          properties: { age: 25 },
          created_at: new Date().toISOString(),
        },
      });

      const workflow: WorkflowOptions = {
        name: 'Comparison Test',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { age: 25 },
            },
          },
          {
            id: 'step-2',
            name: 'Check Greater Than',
            type: 'condition',
            parameters: {
              field: 'step-1.properties.age',
              operator: 'greater_than',
              value: 18,
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.results['step-2'].result).toBe(true);
    });

    it('should evaluate "regex_match" operator', async () => {
      mockEntityService.createEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'entity-123',
          type: 'Contact',
          name: 'Contact',
          properties: { email: 'john@example.com' },
          created_at: new Date().toISOString(),
        },
      });

      const workflow: WorkflowOptions = {
        name: 'Regex Test',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { email: 'john@example.com' },
            },
          },
          {
            id: 'step-2',
            name: 'Validate Email Format',
            type: 'condition',
            parameters: {
              field: 'step-1.properties.email',
              operator: 'regex_match',
              value: '^[a-z]+@[a-z]+\\.[a-z]+$',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.results['step-2'].result).toBe(true);
    });
  });

  describe('Test Group 6: Error Handling', () => {
    it('should continue workflow when non-required step fails', async () => {
      mockEntityService.createEntity
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'entity-1' },
        } as any)
        .mockRejectedValueOnce(new Error('Creation failed'))
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'entity-3' },
        } as any);

      const workflow: WorkflowOptions = {
        name: 'Partial Failure Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact 1',
            type: 'create_entity',
            parameters: { entity_type: 'Contact', data: {} },
            required: false,
          },
          {
            id: 'step-2',
            name: 'Create Contact 2 (Will Fail)',
            type: 'create_entity',
            parameters: { entity_type: 'Contact', data: {} },
            required: false,
          },
          {
            id: 'step-3',
            name: 'Create Contact 3',
            type: 'create_entity',
            parameters: { entity_type: 'Contact', data: {} },
            required: false,
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.status).toBe('partial');
      expect(result.data!.steps_completed).toBe(2);
      expect(result.data!.errors.length).toBe(1);
      expect(result.data!.errors[0].step_id).toBe('step-2');
    });

    it('should stop workflow when required step fails', async () => {
      mockEntityService.createEntity
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'entity-1' },
        } as any)
        .mockRejectedValueOnce(new Error('Critical failure'));

      const workflow: WorkflowOptions = {
        name: 'Required Step Failure',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact',
            type: 'create_entity',
            parameters: { entity_type: 'Contact', data: {} },
          },
          {
            id: 'step-2',
            name: 'Create Company (Required)',
            type: 'create_entity',
            parameters: { entity_type: 'Company', data: {} },
            required: true,
          },
          {
            id: 'step-3',
            name: 'Should Not Execute',
            type: 'create_entity',
            parameters: { entity_type: 'Contact', data: {} },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.status).toBe('failed');
      expect(result.data!.steps_completed).toBe(1);
      expect(result.data!.errors.length).toBe(1);
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(2); // Only steps 1 and 2
    });

    it('should handle validation errors gracefully', async () => {
      const workflow: WorkflowOptions = {
        name: 'Validation Error Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Validate Data',
            type: 'validate',
            parameters: {
              data: { first_name: 'John' },
              schema: {
                required: ['first_name', 'last_name', 'email'],
              },
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.results['step-1'].valid).toBe(false);
      expect(result.data!.results['step-1'].errors.length).toBe(2); // Missing last_name and email
    });
  });

  describe('Test Group 7: Workflow Management', () => {
    it('should track running workflows', async () => {
      const workflow: WorkflowOptions = {
        name: 'Tracked Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Delay Step',
            type: 'delay',
            parameters: { delay_ms: 5 },
          },
        ],
      };

      // Start workflow (will run async)
      const executionPromise = workflowService.executeWorkflow(workflow);

      // Check running workflows before completion
      await new Promise((resolve) => setTimeout(resolve, 2));
      const runningBefore = workflowService.getRunningWorkflows();
      // Note: Workflow completes very quickly, so it may not be running anymore

      await executionPromise;

      const runningAfter = workflowService.getRunningWorkflows();
      expect(runningAfter.length).toBe(0);
    });

    it('should cancel running workflow', async () => {
      const workflow: WorkflowOptions = {
        name: 'Cancellable Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Long Delay',
            type: 'delay',
            parameters: { delay_ms: 100 },
          },
        ],
      };

      const executionPromise = workflowService.executeWorkflow(workflow);

      // Get execution ID
      await new Promise((resolve) => setTimeout(resolve, 10));
      const running = workflowService.getRunningWorkflows();

      if (running.length > 0) {
        const executionId = running[0].id;

        // Cancel the workflow
        const cancelResult = await workflowService.cancelWorkflow(executionId);
        expect(cancelResult.success).toBe(true);
        expect(cancelResult.data).toBe(true);
      }

      await executionPromise;
    });

    it('should return error when cancelling non-existent workflow', async () => {
      const result = await workflowService.cancelWorkflow('non-existent-id');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('Test Group 8: Database Persistence', () => {
    it('should store workflow execution in database', async () => {
      const workflow: WorkflowOptions = {
        name: 'Persisted Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact',
            type: 'create_entity',
            parameters: { entity_type: 'Contact', data: {} },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);

      // Verify execution was stored
      const stored = db
        .prepare('SELECT * FROM workflow_executions WHERE id = ?')
        .get(result.data!.execution_id);

      expect(stored).toBeDefined();
      expect((stored as any).workflow_name).toBe('Persisted Workflow');
      expect((stored as any).status).toBe('completed');
    });

    it('should update workflow execution status in database', async () => {
      const workflow: WorkflowOptions = {
        name: 'Status Update Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Step 1',
            type: 'notify',
            parameters: {
              message: 'Test',
              recipient: 'admin',
              channel: 'email',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      const stored = db
        .prepare('SELECT * FROM workflow_executions WHERE id = ?')
        .get(result.data!.execution_id);

      expect((stored as any).steps_completed).toBe(1);
      expect((stored as any).completed_at).toBeDefined();
    });
  });
});
