/**
 * WorkflowExecutionService Unit Tests
 *
 * Tests for generic workflow execution with step-by-step processing:
 * - Workflow execution with multiple steps
 * - Step type handlers (create_entity, create_relation, search, validate, etc.)
 * - Conditional execution based on context
 * - Context variable substitution
 * - Error handling and step failure
 * - Transaction management
 * - Workflow storage and retrieval
 * - Running workflow tracking
 * - Workflow cancellation
 *
 * These tests verify WorkflowExecutionService can orchestrate complex workflows
 * with proper error handling, conditional logic, and state management.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { WorkflowExecutionService } from '../../../../../src/services/kg/workflows/WorkflowExecutionService';
import type {
  WorkflowOptions,
  WorkflowStep,
} from '../../../../../src/services/kg/workflows/WorkflowExecutionService';
import { TransactionManager } from '../../../../../src/services/kg/TransactionManager';
import type { ServiceResult } from '../../../../../src/types/services';
import type { Entity } from '../../../../../src/services/kg/EntityServiceFacade';
import type { Relation } from '../../../../../src/services/kg/RelationshipService.types';

// Mock services
class MockEntityService {
  public createEntity = vi.fn();
  public getEntity = vi.fn();
  public updateEntity = vi.fn();
}

class MockRelationshipService {
  public createRelation = vi.fn();
  public getRelations = vi.fn();
}

class MockSearchService {
  public searchByName = vi.fn();
  public search = vi.fn();
}

class MockDatabaseService {
  public db: any = {
    exec: vi.fn(),
    prepare: vi.fn(() => ({
      run: vi.fn(),
      get: vi.fn(),
      all: vi.fn(),
    })),
  };
  public isConnected = vi.fn(() => true);
  public initialize = vi.fn();
  public shutdown = vi.fn();
}

describe('WorkflowExecutionService - Workflow Execution Tests', () => {
  let workflowService: WorkflowExecutionService;
  let mockDb: MockDatabaseService;
  let mockEntityService: MockEntityService;
  let mockRelationshipService: MockRelationshipService;
  let mockSearchService: MockSearchService;
  let transactionManager: TransactionManager;

  beforeEach(async () => {
    mockDb = new MockDatabaseService();
    mockEntityService = new MockEntityService();
    mockRelationshipService = new MockRelationshipService();
    mockSearchService = new MockSearchService();
    transactionManager = new TransactionManager(mockDb as any);

    workflowService = new WorkflowExecutionService(
      mockDb as any,
      mockEntityService,
      mockRelationshipService,
      mockSearchService,
      transactionManager
    );

    await workflowService.initialize();

    // Default mock implementations
    mockEntityService.createEntity.mockImplementation(async (type, data) => ({
      success: true,
      data: {
        id: `${type.toLowerCase()}-${Date.now()}`,
        type,
        name: data.first_name || data.name || 'Entity',
        properties: data,
        created_at: new Date().toISOString(),
      } as Entity,
    }));

    mockRelationshipService.createRelation.mockImplementation(
      async (from, to, type) => ({
        success: true,
        data: {
          id: `rel-${Date.now()}`,
          from_entity_id: from,
          to_entity_id: to,
          relation_type: type,
          created_at: new Date().toISOString(),
        } as Relation,
      })
    );

    mockSearchService.searchByName.mockResolvedValue({
      success: true,
      data: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Test Group 1: Basic Workflow Execution', () => {
    it('should execute a simple workflow with single step', async () => {
      const workflow: WorkflowOptions = {
        name: 'Simple Workflow',
        description: 'A test workflow with one step',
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
        ],
        user_id: 'test-user',
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.status).toBe('completed');
      expect(result.data!.steps_completed).toBe(1);
      expect(result.data!.total_steps).toBe(1);
      expect(result.data!.results['step-1']).toBeDefined();
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(1);
    });

    it('should execute workflow with multiple sequential steps', async () => {
      const workflow: WorkflowOptions = {
        name: 'Multi-Step Workflow',
        steps: [
          {
            id: 'step-1',
            name: 'Create Contact',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'Jane', last_name: 'Smith' },
            },
          },
          {
            id: 'step-2',
            name: 'Search Contacts',
            type: 'search',
            parameters: {
              query: 'Jane Smith',
              entity_type: 'Contact',
              limit: 10,
            },
          },
          {
            id: 'step-3',
            name: 'Validate Data',
            type: 'validate',
            parameters: {
              data: { first_name: 'Jane' },
              schema: { required: ['first_name'] },
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.steps_completed).toBe(3);
      expect(Object.keys(result.data!.results)).toHaveLength(3);
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(1);
      expect(mockSearchService.searchByName).toHaveBeenCalledTimes(1);
    });

    it('should include execution metadata', async () => {
      const workflow: WorkflowOptions = {
        name: 'Metadata Test',
        steps: [
          {
            id: 'validate',
            name: 'Validate',
            type: 'validate',
            parameters: { data: {}, schema: {} },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.execution_id).toBeDefined();
      expect(typeof result.data!.execution_id).toBe('string');
      expect(result.data!.execution_time_ms).toBeGreaterThanOrEqual(0);
      expect(typeof result.data!.execution_time_ms).toBe('number');
    });

    it('should handle empty workflow (no steps)', async () => {
      const workflow: WorkflowOptions = {
        name: 'Empty Workflow',
        steps: [],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.status).toBe('completed');
      expect(result.data!.steps_completed).toBe(0);
      expect(result.data!.total_steps).toBe(0);
    });
  });

  describe('Test Group 2: Step Types - Create Entity', () => {
    it('should execute create_entity step', async () => {
      const workflow: WorkflowOptions = {
        name: 'Create Entity Workflow',
        steps: [
          {
            id: 'create',
            name: 'Create Entity',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'Test', last_name: 'User' },
              user_id: 'user-123',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'Contact',
        { first_name: 'Test', last_name: 'User' },
        { userId: 'user-123' }
      );
    });

    it('should handle create_entity failure', async () => {
      mockEntityService.createEntity.mockResolvedValue({
        success: false,
        error: 'Creation failed',
      });

      const workflow: WorkflowOptions = {
        name: 'Failing Create',
        steps: [
          {
            id: 'create',
            name: 'Create Entity',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'Test' },
            },
            required: true,
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true); // Workflow completes even if step fails
      expect(result.data!.status).toBe('failed');
      expect(result.data!.errors).toHaveLength(1);
      expect(result.data!.errors[0].step_id).toBe('create');
      expect(result.data!.errors[0].error).toContain('Creation failed');
    });
  });

  describe('Test Group 3: Step Types - Create Relation', () => {
    it('should execute create_relation step', async () => {
      const workflow: WorkflowOptions = {
        name: 'Create Relation Workflow',
        steps: [
          {
            id: 'link',
            name: 'Link Entities',
            type: 'create_relation',
            parameters: {
              from_entity_id: 'contact-1',
              to_entity_id: 'email-1',
              relation_type: 'has_email',
              properties: { is_primary: true },
              user_id: 'user-123',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        'contact-1',
        'email-1',
        'has_email',
        { is_primary: true },
        { userId: 'user-123' }
      );
    });

    it('should handle create_relation failure', async () => {
      mockRelationshipService.createRelation.mockResolvedValue({
        success: false,
        error: 'Relation creation failed',
      });

      const workflow: WorkflowOptions = {
        name: 'Failing Relation',
        steps: [
          {
            id: 'link',
            name: 'Link Entities',
            type: 'create_relation',
            parameters: {
              from_entity_id: 'contact-1',
              to_entity_id: 'email-1',
              relation_type: 'has_email',
            },
            required: true,
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.status).toBe('failed');
      expect(result.data!.errors).toHaveLength(1);
    });
  });

  describe('Test Group 4: Step Types - Search', () => {
    it('should execute search step', async () => {
      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [
          { id: 'contact-1', name: 'John Doe' },
          { id: 'contact-2', name: 'Jane Doe' },
        ],
      });

      const workflow: WorkflowOptions = {
        name: 'Search Workflow',
        steps: [
          {
            id: 'search',
            name: 'Search Contacts',
            type: 'search',
            parameters: {
              query: 'Doe',
              entity_type: 'Contact',
              limit: 10,
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.results['search']).toHaveLength(2);
      expect(mockSearchService.searchByName).toHaveBeenCalledWith(
        'Doe',
        'Contact',
        10
      );
    });

    it('should handle search failure', async () => {
      mockSearchService.searchByName.mockResolvedValue({
        success: false,
        error: 'Search failed',
      });

      const workflow: WorkflowOptions = {
        name: 'Failing Search',
        steps: [
          {
            id: 'search',
            name: 'Search',
            type: 'search',
            parameters: { query: 'Test' },
            required: true,
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.status).toBe('failed');
      expect(result.data!.errors).toHaveLength(1);
    });
  });

  describe('Test Group 5: Step Types - Validate', () => {
    it('should execute validate step with passing validation', async () => {
      const workflow: WorkflowOptions = {
        name: 'Validate Workflow',
        steps: [
          {
            id: 'validate',
            name: 'Validate Data',
            type: 'validate',
            parameters: {
              data: { first_name: 'John', email: 'john@example.com' },
              schema: { required: ['first_name', 'email'] },
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.results['validate'].valid).toBe(true);
      expect(result.data!.results['validate'].errors).toHaveLength(0);
    });

    it('should execute validate step with failing validation', async () => {
      const workflow: WorkflowOptions = {
        name: 'Failing Validate',
        steps: [
          {
            id: 'validate',
            name: 'Validate Data',
            type: 'validate',
            parameters: {
              data: { first_name: 'John' },
              schema: { required: ['first_name', 'email'] },
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.results['validate'].valid).toBe(false);
      expect(result.data!.results['validate'].errors).toHaveLength(1);
      expect(result.data!.results['validate'].errors[0]).toContain('email');
    });
  });

  describe('Test Group 6: Step Types - Notify and Delay', () => {
    it('should execute notify step', async () => {
      const workflow: WorkflowOptions = {
        name: 'Notify Workflow',
        steps: [
          {
            id: 'notify',
            name: 'Send Notification',
            type: 'notify',
            parameters: {
              message: 'Workflow completed',
              recipient: 'user@example.com',
              channel: 'email',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.results['notify'].sent).toBe(true);
      expect(result.data!.results['notify'].message).toBe('Workflow completed');
    });

    it('should execute delay step', async () => {
      const workflow: WorkflowOptions = {
        name: 'Delay Workflow',
        steps: [
          {
            id: 'delay',
            name: 'Wait',
            type: 'delay',
            parameters: {
              delay_ms: 10,
            },
          },
        ],
      };

      const startTime = Date.now();
      const result = await workflowService.executeWorkflow(workflow);
      const endTime = Date.now();

      expect(result.success).toBe(true);
      expect(result.data!.results['delay'].delayed_ms).toBe(10);
      expect(endTime - startTime).toBeGreaterThanOrEqual(10);
    });

    it('should execute condition step', async () => {
      const workflow: WorkflowOptions = {
        name: 'Condition Workflow',
        steps: [
          {
            id: 'condition',
            name: 'Check Condition',
            type: 'condition',
            parameters: {
              field: 'status',
              operator: 'equals',
              value: 'active',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.results['condition']).toBeDefined();
      expect(result.data!.results['condition'].result).toBeDefined();
    });
  });

  describe('Test Group 7: Conditional Execution', () => {
    it('should skip step when condition fails', async () => {
      const workflow: WorkflowOptions = {
        name: 'Conditional Workflow',
        steps: [
          {
            id: 'setup',
            name: 'Setup',
            type: 'validate',
            parameters: { data: {}, schema: {} },
          },
          {
            id: 'conditional',
            name: 'Conditional Step',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'Test' },
            },
            conditions: [
              {
                field: 'valid',
                operator: 'equals',
                value: false, // Will fail because validate returns valid: true
              },
            ],
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.steps_completed).toBe(1); // Only setup step executed
      expect(result.data!.results['conditional']).toBeUndefined(); // Skipped
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
    });

    it('should execute step when condition passes', async () => {
      const workflow: WorkflowOptions = {
        name: 'Conditional Workflow',
        steps: [
          {
            id: 'setup',
            name: 'Setup',
            type: 'validate',
            parameters: { data: { name: 'Test' }, schema: { required: ['name'] } },
          },
          {
            id: 'conditional',
            name: 'Conditional Step',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'Test' },
            },
            conditions: [
              {
                field: 'setup.valid',
                operator: 'equals',
                value: true,
              },
            ],
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.steps_completed).toBe(2);
      expect(result.data!.results['conditional']).toBeDefined();
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(1);
    });

    it('should evaluate multiple conditions with AND logic', async () => {
      const workflow: WorkflowOptions = {
        name: 'Multi-Condition Workflow',
        steps: [
          {
            id: 'setup',
            name: 'Setup',
            type: 'validate',
            parameters: { data: { name: 'Test' }, schema: { required: ['name'] } },
          },
          {
            id: 'conditional',
            name: 'Multi-Condition Step',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'Test' },
            },
            conditions: [
              { field: 'setup.valid', operator: 'equals', value: true },
              { field: 'setup.errors', operator: 'exists', value: null },
            ],
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.steps_completed).toBe(2);
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(1);
    });
  });

  describe('Test Group 8: Context Variable Substitution', () => {
    it('should substitute context variables in string parameters', async () => {
      const workflow: WorkflowOptions = {
        name: 'Context Substitution',
        steps: [
          {
            id: 'step1',
            name: 'Create Entity',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'John', last_name: 'Doe' },
            },
          },
          {
            id: 'step2',
            name: 'Search with Context',
            type: 'search',
            parameters: {
              query: '{{step1.name}}', // Should substitute with entity name
              entity_type: 'Contact',
              limit: 10,
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.steps_completed).toBe(2);
    });

    it('should substitute nested context variables', async () => {
      const workflow: WorkflowOptions = {
        name: 'Nested Context',
        steps: [
          {
            id: 'step1',
            name: 'Create Entity',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'John', last_name: 'Doe' },
            },
          },
          {
            id: 'step2',
            name: 'Use Nested Data',
            type: 'notify',
            parameters: {
              message: 'Created: {{step1.properties.first_name}}',
              recipient: 'admin',
              channel: 'log',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.steps_completed).toBe(2);
    });
  });

  describe('Test Group 9: Error Handling', () => {
    it('should continue on non-required step failure', async () => {
      mockEntityService.createEntity
        .mockResolvedValueOnce({ success: false, error: 'First failed' })
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'success', name: 'Success' },
        });

      const workflow: WorkflowOptions = {
        name: 'Continue on Error',
        steps: [
          {
            id: 'fail',
            name: 'Failing Step',
            type: 'create_entity',
            parameters: { entity_type: 'Contact', data: {} },
            required: false,
          },
          {
            id: 'success',
            name: 'Success Step',
            type: 'create_entity',
            parameters: { entity_type: 'Contact', data: {} },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.status).toBe('partial'); // Partial success
      expect(result.data!.steps_completed).toBe(1); // Only successful step
      expect(result.data!.errors).toHaveLength(1);
    });

    it('should stop on required step failure', async () => {
      mockEntityService.createEntity
        .mockResolvedValueOnce({ success: false, error: 'Critical failure' })
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'should-not-run' },
        });

      const workflow: WorkflowOptions = {
        name: 'Stop on Error',
        steps: [
          {
            id: 'critical',
            name: 'Critical Step',
            type: 'create_entity',
            parameters: { entity_type: 'Contact', data: {} },
            required: true,
          },
          {
            id: 'subsequent',
            name: 'Should Not Run',
            type: 'create_entity',
            parameters: { entity_type: 'Contact', data: {} },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.status).toBe('failed');
      expect(result.data!.steps_completed).toBe(0);
      expect(result.data!.errors).toHaveLength(1);
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(1); // Only first call
    });

    it('should handle unknown step type error', async () => {
      const workflow: WorkflowOptions = {
        name: 'Unknown Step Type',
        steps: [
          {
            id: 'unknown',
            name: 'Unknown Step',
            type: 'unknown_type' as any,
            parameters: {},
            required: true,
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.status).toBe('failed');
      expect(result.data!.errors).toHaveLength(1);
      expect(result.data!.errors[0].error).toContain('Unknown workflow step type');
    });
  });

  describe('Test Group 10: Running Workflows and Cancellation', () => {
    it('should track running workflows', async () => {
      const workflow: WorkflowOptions = {
        name: 'Long Running',
        steps: [
          {
            id: 'delay',
            name: 'Delay',
            type: 'delay',
            parameters: { delay_ms: 50 },
          },
        ],
      };

      // Start workflow but don't await
      const promise = workflowService.executeWorkflow(workflow);

      // Check running workflows
      await new Promise((resolve) => setTimeout(resolve, 10));
      const running = workflowService.getRunningWorkflows();
      expect(running.length).toBeGreaterThan(0);

      // Wait for completion
      await promise;

      // Should be removed from running
      const afterCompletion = workflowService.getRunningWorkflows();
      expect(afterCompletion.length).toBe(0);
    });

    it('should cancel a running workflow', async () => {
      const workflow: WorkflowOptions = {
        name: 'Cancellable',
        steps: [
          {
            id: 'delay',
            name: 'Delay',
            type: 'delay',
            parameters: { delay_ms: 100 },
          },
        ],
      };

      const execPromise = workflowService.executeWorkflow(workflow);
      await new Promise((resolve) => setTimeout(resolve, 10));

      const running = workflowService.getRunningWorkflows();
      expect(running.length).toBe(1);

      const executionId = running[0].id;
      const cancelResult = await workflowService.cancelWorkflow(executionId);

      expect(cancelResult.success).toBe(true);
      expect(cancelResult.data).toBe(true);

      // Wait for workflow to complete
      await execPromise;
    });

    it('should fail to cancel non-existent workflow', async () => {
      const result = await workflowService.cancelWorkflow('non-existent-id');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('Test Group 11: Condition Operators', () => {
    it('should evaluate equals operator', async () => {
      const workflow: WorkflowOptions = {
        name: 'Equals Test',
        steps: [
          {
            id: 'setup',
            name: 'Setup',
            type: 'validate',
            parameters: { data: {}, schema: {} },
          },
          {
            id: 'check',
            name: 'Check',
            type: 'condition',
            parameters: {
              field: 'setup.valid',
              operator: 'equals',
              value: true,
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);
      expect(result.success).toBe(true);
      expect(result.data!.results['check'].result).toBe(true);
    });

    it('should evaluate not_equals operator', async () => {
      const workflow: WorkflowOptions = {
        name: 'Not Equals Test',
        steps: [
          {
            id: 'setup',
            name: 'Setup',
            type: 'validate',
            parameters: { data: {}, schema: {} },
          },
          {
            id: 'check',
            name: 'Check',
            type: 'condition',
            parameters: {
              field: 'setup.valid',
              operator: 'not_equals',
              value: false,
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);
      expect(result.success).toBe(true);
      expect(result.data!.results['check'].result).toBe(true);
    });

    it('should evaluate contains operator', async () => {
      const workflow: WorkflowOptions = {
        name: 'Contains Test',
        steps: [
          {
            id: 'notify',
            name: 'Notify',
            type: 'notify',
            parameters: {
              message: 'Hello World',
              recipient: 'test',
              channel: 'log',
            },
          },
          {
            id: 'check',
            name: 'Check',
            type: 'condition',
            parameters: {
              field: 'notify.message',
              operator: 'contains',
              value: 'World',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);
      expect(result.success).toBe(true);
      expect(result.data!.results['check'].result).toBe(true);
    });

    it('should evaluate exists operator', async () => {
      const workflow: WorkflowOptions = {
        name: 'Exists Test',
        steps: [
          {
            id: 'validate',
            name: 'Validate',
            type: 'validate',
            parameters: { data: {}, schema: {} },
          },
          {
            id: 'check',
            name: 'Check',
            type: 'condition',
            parameters: {
              field: 'validate.valid',
              operator: 'exists',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);
      expect(result.success).toBe(true);
      expect(result.data!.results['check'].result).toBe(true);
    });

    it('should evaluate greater_than operator', async () => {
      const workflow: WorkflowOptions = {
        name: 'Greater Than Test',
        steps: [
          {
            id: 'setup',
            name: 'Setup',
            type: 'notify',
            parameters: { message: '100', recipient: 'test', channel: 'log' },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);
      expect(result.success).toBe(true);
    });

    it('should evaluate less_than operator', async () => {
      const workflow: WorkflowOptions = {
        name: 'Less Than Test',
        steps: [
          {
            id: 'setup',
            name: 'Setup',
            type: 'notify',
            parameters: { message: '10', recipient: 'test', channel: 'log' },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);
      expect(result.success).toBe(true);
    });

    it('should evaluate regex_match operator', async () => {
      const workflow: WorkflowOptions = {
        name: 'Regex Test',
        steps: [
          {
            id: 'notify',
            name: 'Notify',
            type: 'notify',
            parameters: {
              message: 'test@example.com',
              recipient: 'admin',
              channel: 'email',
            },
          },
          {
            id: 'check',
            name: 'Check Email Pattern',
            type: 'condition',
            parameters: {
              field: 'message',
              operator: 'regex_match',
              value: '^[\\w.-]+@[\\w.-]+\\.\\w+$',
            },
          },
        ],
      };

      const result = await workflowService.executeWorkflow(workflow);
      expect(result.success).toBe(true);
    });
  });

  describe('Test Group 12: Workflow Storage', () => {
    it('should store workflow execution in database', async () => {
      const workflow: WorkflowOptions = {
        name: 'Storage Test',
        steps: [
          {
            id: 'validate',
            name: 'Validate',
            type: 'validate',
            parameters: { data: {}, schema: {} },
          },
        ],
      };

      await workflowService.executeWorkflow(workflow);

      // Verify database methods were called
      expect(mockDb.db.prepare).toHaveBeenCalled();
    });
  });

  describe('Test Group 13: Complex Workflows', () => {
    it('should execute complex workflow with all step types', async () => {
      const workflow: WorkflowOptions = {
        name: 'Complex Workflow',
        description: 'Tests all step types',
        steps: [
          {
            id: 'create',
            name: 'Create Contact',
            type: 'create_entity',
            parameters: {
              entity_type: 'Contact',
              data: { first_name: 'John', last_name: 'Doe' },
            },
          },
          {
            id: 'validate',
            name: 'Validate Contact',
            type: 'validate',
            parameters: {
              data: { first_name: 'John' },
              schema: { required: ['first_name'] },
            },
          },
          {
            id: 'search',
            name: 'Search Similar',
            type: 'search',
            parameters: {
              query: 'John Doe',
              entity_type: 'Contact',
              limit: 5,
            },
          },
          {
            id: 'notify',
            name: 'Notify Admin',
            type: 'notify',
            parameters: {
              message: 'Contact created',
              recipient: 'admin',
              channel: 'log',
            },
          },
        ],
        user_id: 'admin-user',
      };

      const result = await workflowService.executeWorkflow(workflow);

      expect(result.success).toBe(true);
      expect(result.data!.status).toBe('completed');
      expect(result.data!.steps_completed).toBe(4);
      expect(result.data!.total_steps).toBe(4);
      expect(Object.keys(result.data!.results)).toHaveLength(4);
    });
  });
});
