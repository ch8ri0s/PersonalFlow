/**
 * Workflow Execution Service
 * Handles generic workflow execution with step-by-step processing and conditional logic
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { Entity } from '../EntityService.types';
import type { Relation } from '../RelationshipService';
import { TransactionManager } from '../TransactionManager';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../../utils/logger';

// Workflow types
export interface WorkflowOptions {
  name: string;
  description?: string;
  steps: WorkflowStep[];
  auto_execute?: boolean;
  user_id?: string;
}

export interface WorkflowStep {
  id?: string;
  name?: string;
  type:
    | 'create_entity'
    | 'create_relation'
    | 'search'
    | 'validate'
    | 'merge'
    | 'extract'
    | 'notify'
    | 'condition'
    | 'loop'
    | 'delay';
  parameters?: Record<string, any>;
  conditions?: WorkflowCondition[];
  on_success?: string; // Next step ID
  on_failure?: string; // Next step ID
  required?: boolean;
  timeout_ms?: number;
  // Allow any additional parameters for backward compatibility
  [key: string]: any;
}

export interface WorkflowCondition {
  field: string;
  operator:
    | 'equals'
    | 'not_equals'
    | 'contains'
    | 'exists'
    | 'greater_than'
    | 'less_than'
    | 'regex_match';
  value?: any;
}

export interface WorkflowExecution {
  id: string;
  workflow_name: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  steps_completed: number;
  total_steps: number;
  current_step?: string;
  started_at: Date;
  completed_at?: Date;
  error?: string;
  context: Record<string, any>;
}

export interface WorkflowExecutionResult {
  execution_id: string;
  status: 'completed' | 'failed' | 'partial';
  steps_completed: number;
  total_steps: number;
  results: Record<string, any>;
  errors: Array<{ step_id: string; error: string }>;
  execution_time_ms: number;
}

export class WorkflowExecutionService extends BaseService {
  private entityService: any;
  private relationshipService: any;
  private searchService: any;
  private transactionManager: TransactionManager;
  private runningWorkflows: Map<string, WorkflowExecution> = new Map();

  constructor(
    db: DatabaseService,
    entityService: any,
    relationshipService: any,
    searchService: any,
    transactionManager: TransactionManager
  ) {
    super('WorkflowExecutionService', db);
    this.entityService = entityService;
    this.relationshipService = relationshipService;
    this.searchService = searchService;
    this.transactionManager = transactionManager;
  }

  protected async initializeService(): Promise<void> {
    await this.createWorkflowTables();
    logger.info('WorkflowExecutionService initialized');
  }

  /**
   * Execute a workflow
   */
  async executeWorkflow(
    workflow: WorkflowOptions
  ): Promise<ServiceResult<WorkflowExecutionResult>> {
    const startTime = Date.now();
    const executionId = uuidv4();

    return safeExecute(
      async () => {
        // Create execution record
        const execution: WorkflowExecution = {
          id: executionId,
          workflow_name: workflow.name,
          status: 'running',
          steps_completed: 0,
          total_steps: workflow.steps.length,
          started_at: new Date(),
          context: {},
        };

        this.runningWorkflows.set(executionId, execution);
        await this.storeWorkflowExecution(execution);

        const result: WorkflowExecutionResult = {
          execution_id: executionId,
          status: 'completed',
          steps_completed: 0,
          total_steps: workflow.steps.length,
          results: {},
          errors: [],
          execution_time_ms: 0,
        };

        try {
          // Execute steps in order
          for (let i = 0; i < workflow.steps.length; i++) {
            const step = workflow.steps[i];
            const stepId = step.id || `step_${i}`;

            execution.current_step = stepId;
            await this.updateWorkflowExecution(execution);

            // Check conditions
            if (step.conditions && !this.evaluateConditions(step.conditions, execution.context)) {
              logger.info(`Skipping step ${stepId} due to failed conditions`);
              continue;
            }

            try {
              const stepResult = await this.executeWorkflowStep(step, execution.context);

              if (stepResult && typeof stepResult === 'object') {
                // Store step result in context and results
                execution.context[stepId] = stepResult;
                result.results[stepId] = stepResult;
              }

              result.steps_completed++;
              execution.steps_completed++;

              // Handle step success/failure navigation
              if (step.on_success) {
                // Find and execute next step
                const nextStep = workflow.steps.find(s => s.id === step.on_success);
                if (nextStep) {
                  // Continue with next step (this would need more complex flow control)
                }
              }

            } catch (stepError) {
              const error = stepError as Error;
              logger.error(`Step ${stepId} failed:`, error);

              result.errors.push({
                step_id: stepId,
                error: error.message,
              });

              if (step.required) {
                result.status = 'failed';
                execution.status = 'failed';
                execution.error = error.message;
                break;
              }

              // Handle step failure navigation
              if (step.on_failure) {
                const failureStep = workflow.steps.find(s => s.id === step.on_failure);
                if (failureStep) {
                  // Continue with failure step
                }
              }
            }
          }

          // Update final status
          if (result.status !== 'failed') {
            if (result.errors.length > 0) {
              result.status = 'partial';
            } else {
              result.status = 'completed';
            }
          }

          execution.status = result.status === 'failed' ? 'failed' :
                            result.status === 'partial' ? 'completed' : 'completed';
          execution.completed_at = new Date();

        } catch (error) {
          result.status = 'failed';
          execution.status = 'failed';
          execution.error = (error as Error).message;
          execution.completed_at = new Date();

          result.errors.push({
            step_id: 'workflow',
            error: (error as Error).message,
          });
        }

        result.execution_time_ms = Date.now() - startTime;
        execution.completed_at = execution.completed_at || new Date();

        // Update stored execution
        await this.updateWorkflowExecution(execution);
        this.runningWorkflows.delete(executionId);

        return result;
      },
      {
        service: this.serviceName,
        operation: 'executeWorkflow',
      }
    );
  }

  /**
   * Execute a single workflow step
   */
  private async executeWorkflowStep(
    step: WorkflowStep,
    context: Record<string, any>
  ): Promise<any> {
    const stepId = step.id || 'unknown_step';
    logger.info(`Executing workflow step: ${stepId} (${step.type})`);

    // Merge step-level parameters with step properties for backward compatibility
    const parameters = step.parameters || step;

    switch (step.type) {
      case 'create_entity':
        return await this.executeCreateEntity(parameters, context);

      case 'create_relation':
        return await this.executeCreateRelation(parameters, context);

      case 'search':
        return await this.executeSearch(parameters, context);

      case 'validate':
        return await this.executeValidate(parameters, context);

      case 'merge':
        return await this.executeMerge(parameters, context);

      case 'extract':
        return await this.executeExtract(parameters, context);

      case 'notify':
        return await this.executeNotify(parameters, context);

      case 'condition':
        return await this.executeCondition(parameters, context);

      case 'delay':
        return await this.executeDelay(parameters, context);

      default:
        throw new Error(`Unknown workflow step type: ${step.type}`);
    }
  }

  /**
   * Execute create entity step
   */
  private async executeCreateEntity(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<Entity> {
    const { entity_type, data, user_id } = parameters;

    // Substitute context variables in data
    const processedData = this.substituteContextVariables(data, context);

    const result = await this.entityService.createEntity({
      type: entity_type,
      data: processedData,
      userId: user_id,
    });

    if (!result.success || !result.data) {
      throw new Error(`Failed to create entity: ${result.error}`);
    }

    return result.data;
  }

  /**
   * Execute create relation step
   */
  private async executeCreateRelation(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<Relation> {
    const { from_entity_id, to_entity_id, relation_type, properties, user_id } = parameters;

    // Substitute context variables
    const processedFromId = this.substituteContextVariables(from_entity_id, context);
    const processedToId = this.substituteContextVariables(to_entity_id, context);
    const processedProperties = this.substituteContextVariables(properties || {}, context);

    const result = await this.relationshipService.createRelation({
      from: processedFromId,
      to: processedToId,
      type: relation_type,
      properties: processedProperties,
      userId: user_id,
    });

    if (!result.success || !result.data) {
      throw new Error(`Failed to create relation: ${result.error}`);
    }

    return result.data;
  }

  /**
   * Execute search step
   */
  private async executeSearch(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<Entity[]> {
    const { query, entity_type, limit } = parameters;

    const processedQuery = this.substituteContextVariables(query, context);

    const result = await this.searchService.searchByName(processedQuery, entity_type, limit);

    if (!result.success) {
      throw new Error(`Search failed: ${result.error}`);
    }

    return result.data || [];
  }

  /**
   * Execute validate step
   */
  private async executeValidate(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<{ valid: boolean; errors: string[] }> {
    const { data, schema } = parameters;

    const processedData = this.substituteContextVariables(data, context);

    // Basic validation - in practice you'd use a validation library
    const errors: string[] = [];
    let valid = true;

    if (schema.required) {
      for (const field of schema.required) {
        if (!processedData[field]) {
          errors.push(`Required field missing: ${field}`);
          valid = false;
        }
      }
    }

    return { valid, errors };
  }

  /**
   * Execute merge step
   */
  private async executeMerge(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<Entity> {
    const { primary_entity_id, duplicate_entity_ids, strategy } = parameters;

    const processedPrimaryId = this.substituteContextVariables(primary_entity_id, context);
    const processedDuplicateIds = this.substituteContextVariables(duplicate_entity_ids, context);

    // This would call the EntityMergeService
    throw new Error('Merge step not implemented - requires EntityMergeService integration');
  }

  /**
   * Execute extract step
   */
  private async executeExtract(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<Entity[]> {
    const { text, entity_types } = parameters;

    const processedText = this.substituteContextVariables(text, context);

    // This would call the IntelligenceService for entity extraction
    throw new Error('Extract step not implemented - requires IntelligenceService integration');
  }

  /**
   * Execute notify step
   */
  private async executeNotify(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<{ sent: boolean; message: string }> {
    const { message, recipient, channel } = parameters;

    const processedMessage = this.substituteContextVariables(message, context);

    logger.info(`Notification sent: ${processedMessage} to ${recipient} via ${channel}`);

    return {
      sent: true,
      message: processedMessage,
    };
  }

  /**
   * Execute condition step
   */
  private async executeCondition(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<{ result: boolean; value: any }> {
    const { field, operator, value } = parameters;

    const fieldValue = this.getContextValue(field, context);
    const result = this.evaluateCondition({ field, operator, value }, fieldValue);

    return { result, value: fieldValue };
  }

  /**
   * Execute delay step
   */
  private async executeDelay(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<{ delayed_ms: number }> {
    const { delay_ms } = parameters;

    await new Promise(resolve => setTimeout(resolve, delay_ms));

    return { delayed_ms: delay_ms };
  }

  /**
   * Evaluate workflow conditions
   */
  private evaluateConditions(
    conditions: WorkflowCondition[],
    context: Record<string, any>
  ): boolean {
    return conditions.every(condition => {
      const value = this.getContextValue(condition.field, context);
      return this.evaluateCondition(condition, value);
    });
  }

  /**
   * Evaluate a single condition
   */
  private evaluateCondition(condition: WorkflowCondition, value: any): boolean {
    switch (condition.operator) {
      case 'equals':
        return value === condition.value;
      case 'not_equals':
        return value !== condition.value;
      case 'contains':
        return typeof value === 'string' && value.includes(condition.value);
      case 'exists':
        return value !== null && value !== undefined;
      case 'greater_than':
        return typeof value === 'number' && value > condition.value;
      case 'less_than':
        return typeof value === 'number' && value < condition.value;
      case 'regex_match':
        return typeof value === 'string' && new RegExp(condition.value).test(value);
      default:
        return false;
    }
  }

  /**
   * Get value from context using dot notation
   */
  private getContextValue(field: string, context: Record<string, any>): any {
    return field.split('.').reduce((obj, key) => obj?.[key], context);
  }

  /**
   * Substitute context variables in data
   */
  private substituteContextVariables(data: any, context: Record<string, any>): any {
    if (typeof data === 'string') {
      return data.replace(/\{\{(\w+(?:\.\w+)*)\}\}/g, (match, path) => {
        const value = this.getContextValue(path, context);
        return value !== undefined ? String(value) : match;
      });
    }

    if (Array.isArray(data)) {
      return data.map(item => this.substituteContextVariables(item, context));
    }

    if (typeof data === 'object' && data !== null) {
      const result: Record<string, any> = {};
      for (const [key, value] of Object.entries(data)) {
        result[key] = this.substituteContextVariables(value, context);
      }
      return result;
    }

    return data;
  }

  /**
   * Get running workflow executions
   */
  getRunningWorkflows(): WorkflowExecution[] {
    return Array.from(this.runningWorkflows.values());
  }

  /**
   * Cancel a running workflow
   */
  async cancelWorkflow(executionId: string): Promise<ServiceResult<boolean>> {
    return safeExecute(
      async () => {
        const execution = this.runningWorkflows.get(executionId);
        if (!execution) {
          throw new Error(`Workflow execution ${executionId} not found`);
        }

        execution.status = 'cancelled';
        execution.completed_at = new Date();

        await this.updateWorkflowExecution(execution);
        this.runningWorkflows.delete(executionId);

        return true;
      },
      {
        service: this.serviceName,
        operation: 'cancelWorkflow',
      }
    );
  }

  /**
   * Create workflow tables
   */
  private async createWorkflowTables(): Promise<void> {
    const sql = `
      CREATE TABLE IF NOT EXISTS workflow_executions (
        id TEXT PRIMARY KEY,
        workflow_name TEXT NOT NULL,
        status TEXT NOT NULL,
        steps_completed INTEGER DEFAULT 0,
        total_steps INTEGER NOT NULL,
        current_step TEXT,
        started_at DATETIME NOT NULL,
        completed_at DATETIME,
        error TEXT,
        context TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `;

    (this.db as any).db.exec(sql);
  }

  /**
   * Store workflow execution
   */
  private async storeWorkflowExecution(execution: WorkflowExecution): Promise<void> {
    const sql = `
      INSERT INTO workflow_executions (
        id, workflow_name, status, steps_completed, total_steps,
        current_step, started_at, completed_at, error, context
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const stmt = (this.db as any).db.prepare(sql);
    stmt.run(
      execution.id,
      execution.workflow_name,
      execution.status,
      execution.steps_completed,
      execution.total_steps,
      execution.current_step,
      execution.started_at.toISOString(),
      execution.completed_at?.toISOString(),
      execution.error,
      JSON.stringify(execution.context)
    );
  }

  /**
   * Update workflow execution
   */
  private async updateWorkflowExecution(execution: WorkflowExecution): Promise<void> {
    const sql = `
      UPDATE workflow_executions
      SET status = ?, steps_completed = ?, current_step = ?,
          completed_at = ?, error = ?, context = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `;

    const stmt = (this.db as any).db.prepare(sql);
    stmt.run(
      execution.status,
      execution.steps_completed,
      execution.current_step,
      execution.completed_at?.toISOString(),
      execution.error,
      JSON.stringify(execution.context),
      execution.id
    );
  }
}