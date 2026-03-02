// SPDX-License-Identifier: EUPL-1.2
/**
 * Workflow Execution Service
 * Handles generic workflow execution with step-by-step processing and conditional logic
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { Entity } from '../EntityService.types';
import type { Relation } from '../RelationshipService.types';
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
  on_success?: string;
  on_failure?: string;
  required?: boolean;
  timeout_ms?: number;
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
        const execution = this.initializeExecution(executionId, workflow);
        const result = this.initializeResult(executionId, workflow);

        try {
          await this.executeWorkflowSteps(workflow, execution, result);
          this.finalizeExecutionStatus(execution, result);
        } catch (error) {
          this.handleWorkflowError(error as Error, execution, result);
        }

        result.execution_time_ms = Date.now() - startTime;
        execution.completed_at = execution.completed_at || new Date();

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

  private initializeExecution(
    executionId: string,
    workflow: WorkflowOptions
  ): WorkflowExecution {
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
    this.storeWorkflowExecution(execution).catch((err) =>
      logger.error('Failed to store workflow execution:', err)
    );
    return execution;
  }
  private initializeResult(
    executionId: string,
    workflow: WorkflowOptions
  ): WorkflowExecutionResult {
    return {
      execution_id: executionId,
      status: 'completed',
      steps_completed: 0,
      total_steps: workflow.steps.length,
      results: {},
      errors: [],
      execution_time_ms: 0,
    };
  }

  private async executeWorkflowSteps(
    workflow: WorkflowOptions,
    execution: WorkflowExecution,
    result: WorkflowExecutionResult
  ): Promise<void> {
    for (let i = 0; i < workflow.steps.length; i++) {
      const step = workflow.steps[i];
      const stepId = step.id || `step_${i}`;
      execution.current_step = stepId;
      await this.updateWorkflowExecution(execution);
      const shouldSkip =
        step.conditions &&
        !this.evaluateConditions(step.conditions, execution.context);
      if (shouldSkip) {
        logger.info(`Skipping step ${stepId} due to failed conditions`);
        continue;
      }
      const shouldBreak = await this.executeSingleStep(
        step,
        stepId,
        execution,
        result
      );
      if (shouldBreak) break;
    }
  }
  private async executeSingleStep(
    step: WorkflowStep,
    stepId: string,
    execution: WorkflowExecution,
    result: WorkflowExecutionResult
  ): Promise<boolean> {
    try {
      const stepResult = await this.executeWorkflowStep(
        step,
        execution.context
      );
      if (stepResult && typeof stepResult === 'object') {
        execution.context[stepId] = stepResult;
        result.results[stepId] = stepResult;
      }
      result.steps_completed++;
      execution.steps_completed++;
      return false;
    } catch (stepError) {
      const error = stepError as Error;
      logger.error(`Step ${stepId} failed:`, error);
      result.errors.push({ step_id: stepId, error: error.message });
      if (step.required) {
        result.status = 'failed';
        execution.status = 'failed';
        execution.error = error.message;
        return true;
      }
      return false;
    }
  }
  private finalizeExecutionStatus(
    execution: WorkflowExecution,
    result: WorkflowExecutionResult
  ): void {
    if (result.status !== 'failed') {
      result.status = result.errors.length > 0 ? 'partial' : 'completed';
    }
    execution.status = result.status === 'failed' ? 'failed' : 'completed';
    execution.completed_at = new Date();
  }
  private handleWorkflowError(
    error: Error,
    execution: WorkflowExecution,
    result: WorkflowExecutionResult
  ): void {
    result.status = 'failed';
    execution.status = 'failed';
    execution.error = error.message;
    execution.completed_at = new Date();
    result.errors.push({ step_id: 'workflow', error: error.message });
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
    const parameters = step.parameters || step;
    const handlers: Record<string, () => Promise<any>> = {
      create_entity: () => this.executeCreateEntity(parameters, context),
      create_relation: () => this.executeCreateRelation(parameters, context),
      search: () => this.executeSearch(parameters, context),
      validate: () => this.executeValidate(parameters, context),
      merge: () => this.executeMerge(parameters, context),
      extract: () => this.executeExtract(parameters, context),
      notify: () => this.executeNotify(parameters, context),
      condition: () => this.executeCondition(parameters, context),
      delay: () => this.executeDelay(parameters, context),
    };
    const handler = handlers[step.type];
    if (!handler) {
      throw new Error(`Unknown workflow step type: ${step.type}`);
    }
    return handler();
  }

  private async executeCreateEntity(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<Entity> {
    const { entity_type, data, user_id } = parameters;
    const result = await this.entityService.createEntity({
      type: entity_type,
      data: this.substituteContextVariables(data, context),
      userId: user_id,
    });
    if (!result.success || !result.data) {
      throw new Error(`Failed to create entity: ${result.error}`);
    }
    return result.data;
  }
  private async executeCreateRelation(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<Relation> {
    const { from_entity_id, to_entity_id, relation_type, properties, user_id } =
      parameters;
    const result = await this.relationshipService.createRelation({
      from: this.substituteContextVariables(from_entity_id, context),
      to: this.substituteContextVariables(to_entity_id, context),
      type: relation_type,
      properties: this.substituteContextVariables(properties || {}, context),
      userId: user_id,
    });
    if (!result.success || !result.data) {
      throw new Error(`Failed to create relation: ${result.error}`);
    }
    return result.data;
  }
  private async executeSearch(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<Entity[]> {
    const { query, entity_type, limit } = parameters;
    const result = await this.searchService.searchByName(
      this.substituteContextVariables(query, context),
      entity_type,
      limit
    );
    if (!result.success) {
      throw new Error(`Search failed: ${result.error}`);
    }
    return result.data || [];
  }
  private async executeValidate(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<{ valid: boolean; errors: string[] }> {
    const { data, schema } = parameters;
    const processedData = this.substituteContextVariables(data, context);
    const errors: string[] = [];
    if (schema.required) {
      for (const field of schema.required) {
        if (!processedData[field]) {
          errors.push(`Required field missing: ${field}`);
        }
      }
    }
    return { valid: errors.length === 0, errors };
  }

  private async executeMerge(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<Entity> {
    this.substituteContextVariables(parameters.primary_entity_id, context);
    this.substituteContextVariables(parameters.duplicate_entity_ids, context);
    throw new Error(
      'Merge step not implemented - requires EntityMergeService integration'
    );
  }
  private async executeExtract(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<Entity[]> {
    this.substituteContextVariables(parameters.text, context);
    throw new Error(
      'Extract step not implemented - requires IntelligenceService integration'
    );
  }
  private async executeNotify(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<{ sent: boolean; message: string }> {
    const { message, recipient, channel } = parameters;
    const processedMessage = this.substituteContextVariables(message, context);
    logger.info(
      `Notification sent: ${processedMessage} to ${recipient} via ${channel}`
    );
    return { sent: true, message: processedMessage };
  }
  private async executeCondition(
    parameters: Record<string, any>,
    context: Record<string, any>
  ): Promise<{ result: boolean; value: any }> {
    const { field, operator, value } = parameters;
    const fieldValue = this.getContextValue(field, context);
    return {
      result: this.evaluateCondition({ field, operator, value }, fieldValue),
      value: fieldValue,
    };
  }
  private async executeDelay(
    parameters: Record<string, any>,
    _context: Record<string, any>
  ): Promise<{ delayed_ms: number }> {
    await new Promise((resolve) => setTimeout(resolve, parameters.delay_ms));
    return { delayed_ms: parameters.delay_ms };
  }

  private evaluateConditions(
    conditions: WorkflowCondition[],
    context: Record<string, any>
  ): boolean {
    return conditions.every((condition) => {
      const value = this.getContextValue(condition.field, context);
      return this.evaluateCondition(condition, value);
    });
  }
  private evaluateCondition(condition: WorkflowCondition, value: any): boolean {
    const operators: Record<string, (v: any, expected: any) => boolean> = {
      equals: (v, expected) => v === expected,
      not_equals: (v, expected) => v !== expected,
      contains: (v, expected) => typeof v === 'string' && v.includes(expected),
      exists: (v) => v !== null && v !== undefined,
      greater_than: (v, expected) => typeof v === 'number' && v > expected,
      less_than: (v, expected) => typeof v === 'number' && v < expected,
      regex_match: (v, expected) =>
        typeof v === 'string' && new RegExp(expected).test(v),
    };
    const operator = operators[condition.operator];
    return operator ? operator(value, condition.value) : false;
  }
  private getContextValue(field: string, context: Record<string, any>): any {
    return field.split('.').reduce((obj, key) => obj?.[key], context);
  }

  private substituteContextVariables(
    data: any,
    context: Record<string, any>
  ): any {
    if (typeof data === 'string') {
      return data.replace(/\{\{(\w+(?:\.\w+)*)\}\}/g, (match, path) => {
        const value = this.getContextValue(path, context);
        return value !== undefined ? String(value) : match;
      });
    }
    if (Array.isArray(data)) {
      return data.map((item) => this.substituteContextVariables(item, context));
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

  getRunningWorkflows(): WorkflowExecution[] {
    return Array.from(this.runningWorkflows.values());
  }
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

  private async createWorkflowTables(): Promise<void> {
    (this.db as any).db.exec(`CREATE TABLE IF NOT EXISTS workflow_executions (
      id TEXT PRIMARY KEY, workflow_name TEXT NOT NULL, status TEXT NOT NULL,
      steps_completed INTEGER DEFAULT 0, total_steps INTEGER NOT NULL, current_step TEXT,
      started_at DATETIME NOT NULL, completed_at DATETIME, error TEXT, context TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  }
  private async storeWorkflowExecution(
    execution: WorkflowExecution
  ): Promise<void> {
    const stmt = (this.db as any).db.prepare(`INSERT INTO workflow_executions (
      id, workflow_name, status, steps_completed, total_steps,
      current_step, started_at, completed_at, error, context
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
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
  private async updateWorkflowExecution(
    execution: WorkflowExecution
  ): Promise<void> {
    const stmt = (this.db as any).db.prepare(`UPDATE workflow_executions
      SET status = ?, steps_completed = ?, current_step = ?,
          completed_at = ?, error = ?, context = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?`);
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
