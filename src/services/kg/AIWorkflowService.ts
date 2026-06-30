// SPDX-License-Identifier: EUPL-1.2
/**
 * AIWorkflowService — AI-powered workflow execution and entity extraction.
 *
 * Renamed from WorkflowService as part of arch-remediation-phase2 (Decision D3).
 * Duplicate methods removed:
 *   - mergeEntities() → use EntityMergeService
 *   - bulkImport()    → use BulkImportService
 */
/* eslint-disable max-params, sonarjs/cognitive-complexity */
import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { safeExecute } from '../../utils/modernErrorHandling';
import type { Entity } from './EntityService.types';
import type { Relation } from './RelationshipService.types';
import { TransactionManager } from './TransactionManager';
import { ValidationService } from './ValidationService';
import type { OpikService } from './integrations/OpikService';
import { WorkflowExecutionRepository } from '../../repositories/WorkflowExecutionRepository';
import { v4 as uuidv4 } from 'uuid';

export interface WorkflowOptions {
  name: string;
  description?: string;
  steps: WorkflowStep[];
  auto_execute?: boolean;
  user_id?: string;
}

export interface WorkflowStep {
  id: string;
  name: string;
  type:
    | 'create_entity'
    | 'create_relation'
    | 'search'
    | 'validate'
    | 'merge'
    | 'extract'
    | 'notify';
  parameters: Record<string, any>;
  conditions?: WorkflowCondition[];
  on_success?: string; // Next step ID
  on_failure?: string; // Next step ID
  required?: boolean;
}

export interface WorkflowCondition {
  field: string;
  operator:
    | 'equals'
    | 'not_equals'
    | 'contains'
    | 'exists'
    | 'greater_than'
    | 'less_than';
  value: any;
}

export interface WorkflowExecution {
  id: string;
  workflow_name: string;
  status: 'running' | 'completed' | 'failed' | 'paused';
  current_step?: string;
  context: Record<string, any>;
  results: Record<string, any>;
  error?: string;
  started_at: Date;
  completed_at?: Date;
  user_id?: string;
}

export class AIWorkflowService extends BaseService {
  private activeExecutions = new Map<string, WorkflowExecution>();
  private transactionManager: TransactionManager;
  private validationService: ValidationService;
  private workflowRepo: WorkflowExecutionRepository;

  constructor(
    db: IDatabaseAccess,
    private entityService: any, // Will be injected
    private relationshipService: any, // Will be injected
    private searchService: any, // Will be injected
    private intelligenceService: any, // Will be injected
    private opikService?: OpikService // Optional tracing
  ) {
    super('AIWorkflowService', db as any);
    this.transactionManager = new TransactionManager(db);
    this.validationService = new ValidationService();
    this.workflowRepo = new WorkflowExecutionRepository(db);
  }

  protected async initializeService(): Promise<void> {
    // Initialize workflow storage table
    await this.createWorkflowTables();
  }

  /**
   * Execute a custom workflow
   */
  async executeWorkflow(
    workflow: WorkflowOptions
  ): Promise<ServiceResult<WorkflowExecution>> {
    return safeExecute(
      async () => {
        const executionId = uuidv4();
        const execution: WorkflowExecution = {
          id: executionId,
          workflow_name: workflow.name,
          status: 'running',
          current_step: workflow.steps[0]?.id,
          context: {},
          results: {},
          started_at: new Date(),
          user_id: workflow.user_id,
        };

        this.activeExecutions.set(executionId, execution);

        try {
          for (const step of workflow.steps) {
            execution.current_step = step.id;

            // Check conditions
            if (
              step.conditions &&
              !this.evaluateConditions(step.conditions, execution.context)
            ) {
              continue;
            }

            // Execute step
            const stepResult = await this.executeWorkflowStep(step, execution);
            execution.results[step.id] = stepResult;

            // Update context with step results
            if (stepResult && typeof stepResult === 'object') {
              Object.assign(execution.context, stepResult);
            }
          }

          execution.status = 'completed';
          execution.completed_at = new Date();
        } catch (error) {
          execution.status = 'failed';
          execution.error = (error as Error).message;
          execution.completed_at = new Date();
          throw error;
        } finally {
          // Store execution in database
          await this.storeWorkflowExecution(execution);
          this.activeExecutions.delete(executionId);
        }

        return execution;
      },
      {
        service: this.serviceName,
        operation: 'executeWorkflow',
      }
    );
  }

  /**
   * Extract and create entities from unstructured text
   */
  async extractAndCreateEntities(
    text: string,
    context?: string,
    userId?: string
  ): Promise<ServiceResult<{ entities: Entity[]; relations: Relation[] }>> {
    return safeExecute(
      async () => {
        // Extract entities using intelligence service
        const extractionResult = await this.intelligenceService.extractEntities(
          {
            text,
            context,
            confidence_threshold: 0.7,
          },
          {
            service: this.serviceName,
            operation: 'extractAndCreateEntities',
          }
        );

        const createdEntities: Entity[] = [];
        const createdRelations: Relation[] = [];

        if (extractionResult.data) {
          for (const extracted of extractionResult.data) {
            // Check if entity already exists
            const searchResult = await this.searchService.search({
              query: extracted.name,
              entity_types: [extracted.type],
              limit: 1,
            });

            let entity: Entity;

            if (searchResult.data && searchResult.data.length > 0) {
              // Use existing entity
              entity = searchResult.data[0].entity;
            } else {
              // Create new entity
              const createResult = await this.entityService.createEntity({
                type: extracted.type,
                data: extracted.properties,
                confidence: extracted.confidence,
                source: 'text_extraction',
                userId,
              });

              if (createResult.data) {
                entity = createResult.data;
                createdEntities.push(entity);
              } else {
                continue;
              }
            }

            // Infer and create relationships
            const inferredRelations =
              await this.intelligenceService.inferRelationships({
                entity_id: entity.id,
                context: text,
              });

            if (inferredRelations.data) {
              for (const inferred of inferredRelations.data) {
                const relationResult =
                  await this.relationshipService.createRelation({
                    from: inferred.from_entity_id,
                    to: inferred.to_entity_id,
                    type: inferred.relation_type,
                    properties: inferred.properties,
                    confidence: inferred.confidence,
                    source: 'text_inference',
                    userId,
                  });

                if (relationResult.data) {
                  createdRelations.push(relationResult.data);
                }
              }
            }
          }
        }

        return { entities: createdEntities, relations: createdRelations };
      },
      {
        service: this.serviceName,
        operation: 'extractAndCreateEntities',
      }
    );
  }

  // Private helper methods

  private evaluateConditions(
    conditions: WorkflowCondition[],
    context: Record<string, any>
  ): boolean {
    return conditions.every((condition) => {
      const value = context[condition.field];

      switch (condition.operator) {
        case 'equals':
          return value === condition.value;
        case 'not_equals':
          return value !== condition.value;
        case 'contains':
          return typeof value === 'string' && value.includes(condition.value);
        case 'exists':
          return value !== undefined && value !== null;
        case 'greater_than':
          return typeof value === 'number' && value > condition.value;
        case 'less_than':
          return typeof value === 'number' && value < condition.value;
        default:
          return false;
      }
    });
  }

  private async executeWorkflowStep(
    step: WorkflowStep,
    execution: WorkflowExecution
  ): Promise<any> {
    switch (step.type) {
      case 'create_entity':
        return await this.entityService.createEntity({
          type: step.parameters.type,
          data: step.parameters.data,
          userId: execution.user_id,
        });

      case 'create_relation':
        return await this.relationshipService.createRelation({
          from: step.parameters.from,
          to: step.parameters.to,
          type: step.parameters.type,
          properties: step.parameters.properties,
          userId: execution.user_id,
        });

      case 'search':
        return await this.searchService.search({
          query: step.parameters.query,
          entity_types: step.parameters.entity_types,
          limit: step.parameters.limit,
        });

      case 'validate':
        // Custom validation logic would go here
        return { valid: true };

      default:
        throw new Error(`Unknown workflow step type: ${step.type}`);
    }
  }

  private async createWorkflowTables(): Promise<void> {
    this.workflowRepo.ensureTables();
  }

  private async storeWorkflowExecution(
    execution: WorkflowExecution
  ): Promise<void> {
    this.workflowRepo.store({
      ...execution,
      current_step: execution.current_step ?? null,
      error: execution.error ?? null,
      completed_at: execution.completed_at ?? null,
      user_id: execution.user_id ?? null,
    });
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}
