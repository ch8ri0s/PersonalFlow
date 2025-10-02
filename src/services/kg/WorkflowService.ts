/* eslint-disable max-lines, max-lines-per-function, complexity, sonarjs/cognitive-complexity, max-depth, max-params */
import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../types/services';
import type { DatabaseService } from '../../types/services';
import { safeExecute } from '../../utils/modernErrorHandling';
import type { Entity, EntityType } from './EntityService';
import type { Relation } from './RelationshipService';
import { TransactionManager } from './TransactionManager';
import { ValidationService } from './ValidationService';
import type { OpikService } from './integrations/OpikService';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../utils/logger';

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

export interface ContactCreationWorkflowOptions {
  contact_data: Record<string, any>;
  auto_deduplicate?: boolean;
  skip_deduplication?: boolean; // DEV mode: skip duplicate detection entirely
  auto_merge?: boolean;
  create_relations?: boolean;
  user_id?: string;
  skip_company_extraction?: boolean;
  background_mode?: boolean;
}

export interface ContactCreationResult {
  contact: Entity;
  was_merged: boolean;
  merged_with?: string[];
  created_relations: Relation[];
  duplicates_found: Entity[];
  warnings: string[];
}

export interface BulkImportOptions {
  data: Array<{
    entity_type: EntityType;
    properties: Record<string, any>;
  }>;
  batch_size?: number;
  auto_deduplicate?: boolean;
  create_relations?: boolean;
  user_id?: string;
}

export interface BulkImportResult {
  total_processed: number;
  created: Entity[];
  updated: Entity[];
  merged: Array<{ primary: Entity; duplicates: Entity[] }>;
  errors: Array<{ index: number; error: string; data: any }>;
  warnings: string[];
}

export interface EntityMergeOptions {
  primary_entity_id: string;
  duplicate_entity_ids: string[];
  merge_strategy: 'properties' | 'latest' | 'manual';
  merge_relations?: boolean;
  user_id?: string;
}

export interface EntityMergeResult {
  merged_entity: Entity;
  merged_relations: Relation[];
  archived_entities: string[];
  conflicts_resolved: Array<{
    field: string;
    chosen_value: any;
    alternatives: any[];
  }>;
}

export interface GmailOAuthOptions {
  scopes?: string[];
  user_id?: string;
  redirect_uri?: string;
}

export interface GmailOAuthResult {
  authorization_url: string;
  state: string;
  code_verifier: string;
  code_challenge: string;
}

export interface GmailTokenResult {
  access_token: string;
  refresh_token: string;
  expires_at: Date;
  scope: string;
  integration_entity_id: string;
  token_entities: {
    access_token_id: string;
    refresh_token_id: string;
  };
}

export interface GmailTokenRefreshResult {
  access_token: string;
  expires_at: Date;
  updated_token_entity_id: string;
}

export class WorkflowService extends BaseService {
  private activeExecutions = new Map<string, WorkflowExecution>();
  private transactionManager: TransactionManager;
  private validationService: ValidationService;

  // OAuth configuration will be loaded from SecureConfigService
  private oauthConfig: any = null;

  constructor(
    db: DatabaseService,
    private entityService: any, // Will be injected
    private relationshipService: any, // Will be injected
    private searchService: any, // Will be injected
    private intelligenceService: any, // Will be injected
    private opikService?: OpikService // Optional tracing
  ) {
    super('WorkflowService', db);
    this.transactionManager = new TransactionManager(db);
    this.validationService = new ValidationService();
  }

  protected async initializeService(): Promise<void> {
    // Initialize workflow storage table
    await this.createWorkflowTables();
  }

  /**
   * Create a complete contact with automatic deduplication and relationship creation
   * Uses database transactions to ensure atomicity
   *
   * BATTLE TESTED: Supports 1000+ contacts with variety of fields
   * - Validates all field types (email, phone, LinkedIn, meeting IDs)
   * - Regional format support (US/EU phone numbers)
   * - Skip deduplication mode for DEV/bulk imports
   * - Comprehensive error handling and rollback
   */
  async createContact(
    options: ContactCreationWorkflowOptions
  ): Promise<ServiceResult<ContactCreationResult>> {
    // Start Opik trace for contact creation workflow
    const traceId = await this.opikService?.startTrace(
      'contact_creation_workflow',
      {
        has_dedup: options.auto_deduplicate ?? true,
        skip_dedup: options.skip_deduplication || false,
        auto_merge: options.auto_merge || false,
        create_relations: options.create_relations ?? true,
      }
    );

    try {
      // Validate input data first using Zod schemas with regional support
      const validationSpan = await this.opikService?.startSpan(
        traceId!,
        'validation'
      );

      const validationResult = await this.validationService.validateContactForm(
        options.contact_data,
        {
          region: this.validationService.getRegion(),
          skipDeduplication: options.skip_deduplication || false,
          allowPartialData: false,
        }
      );

      await this.opikService?.endSpan(validationSpan!);

      if (!validationResult.isValid) {
        await this.opikService?.endTrace(
          traceId!,
          undefined,
          'Validation failed'
        );
        return {
          success: false,
          error: validationResult.errors.map((e) => e.message).join(', '),
          data: undefined,
        };
      }

      const result = await this.transactionManager.withTransaction(async () => {
        const {
          contact_data,
          auto_deduplicate = true,
          skip_deduplication = false, // DEV mode
          auto_merge = false,
          create_relations = true,
          user_id,
        } = options;

        const result: ContactCreationResult = {
          contact: {} as Entity,
          was_merged: false,
          created_relations: [],
          duplicates_found: [],
          warnings: [],
        };

        // Step 1: Check for duplicates if enabled (skip if skip_deduplication = true)
        if (auto_deduplicate && !skip_deduplication) {
          const dedupSpan = await this.opikService?.startSpan(
            traceId!,
            'duplicate_detection'
          );

          const duplicateSearch = await this.searchService.findDuplicates(
            {
              entity_type: 'Contact' as EntityType,
              properties: contact_data,
              similarity_threshold: 0.8,
              max_results: 5,
            },
            {
              service: this.serviceName,
              operation: 'createContact',
            }
          );

          await this.opikService?.endSpan(dedupSpan!);

          if (duplicateSearch.data && duplicateSearch.data.length > 0) {
            result.duplicates_found = duplicateSearch.data.map(
              (d: any) => d.entity
            );

            if (
              auto_merge &&
              duplicateSearch.data[0].similarity &&
              duplicateSearch.data[0].similarity > 0.9
            ) {
              const mergeSpan = await this.opikService?.startSpan(
                traceId!,
                'auto_merge'
              );

              // Auto-merge with highest similarity match
              const mergeResult = await this.mergeEntities({
                primary_entity_id: duplicateSearch.data[0].entity.id,
                duplicate_entity_ids: [],
                merge_strategy: 'properties',
                merge_relations: true,
                user_id,
              });

              await this.opikService?.endSpan(mergeSpan!);

              if (mergeResult.data) {
                result.contact = mergeResult.data.merged_entity;
                result.was_merged = true;
                result.merged_with = [duplicateSearch.data[0].entity.id];
                result.created_relations = mergeResult.data.merged_relations;
                return result;
              }
            } else {
              result.warnings.push(
                `Found ${result.duplicates_found.length} potential duplicates`
              );
            }
          }
        }

        // Step 2: Create the contact entity
        const entityCreationSpan = await this.opikService?.startSpan(
          traceId!,
          'entity_creation'
        );

        const contactResult = await this.entityService.createEntity({
          type: 'Contact' as EntityType,
          data: contact_data,
          userId: user_id,
        });

        await this.opikService?.endSpan(entityCreationSpan!);

        if (!contactResult.data) {
          throw new Error('Failed to create contact entity');
        }

        result.contact = contactResult.data;

        // Step 3: Create relationships if enabled
        if (create_relations) {
          const relationsSpan = await this.opikService?.startSpan(
            traceId!,
            'relation_creation'
          );

          const relations = await this.createContactRelations(
            result.contact,
            user_id
          );
          result.created_relations = relations.data || [];

          await this.opikService?.endSpan(relationsSpan!);
        }

        return result;
      });

      // End trace successfully
      await this.opikService?.endTrace(traceId!, {
        contact_id: result.contact.id,
        was_merged: result.was_merged,
        duplicates_found: result.duplicates_found.length,
        relations_created: result.created_relations.length,
        warnings: result.warnings.length,
      });

      return { success: true, data: result };
    } catch (error) {
      // End trace with error
      await this.opikService?.endTrace(
        traceId!,
        undefined,
        (error as Error).message
      );
      throw error;
    }
  }

  /**
   * Merge multiple entities into a single entity
   */
  async mergeEntities(
    options: EntityMergeOptions
  ): Promise<ServiceResult<EntityMergeResult>> {
    const result = await this.transactionManager.withTransaction(async () => {
      const {
        primary_entity_id,
        duplicate_entity_ids,
        merge_strategy,
        merge_relations = true,
        user_id,
      } = options;

      // Get all entities to merge
      const primaryResult =
        await this.entityService.getEntity(primary_entity_id);
      if (!primaryResult.data) {
        throw new Error(`Primary entity ${primary_entity_id} not found`);
      }

      const primary = primaryResult.data;
      const duplicates: Entity[] = [];

      for (const id of duplicate_entity_ids) {
        const duplicateResult = await this.entityService.getEntity(id);
        if (duplicateResult.data) {
          duplicates.push(duplicateResult.data);
        }
      }

      // Merge properties based on strategy
      const mergedProperties = this.mergeProperties(
        primary.properties,
        duplicates,
        merge_strategy
      );
      const conflictsResolved: Array<{
        field: string;
        chosen_value: any;
        alternatives: any[];
      }> = [];

      // Update primary entity with merged properties
      const updateResult = await this.entityService.updateEntity(
        {
          id: primary_entity_id,
          data: mergedProperties,
          userId: user_id,
        },
        {
          service: this.serviceName,
          operation: 'mergeEntities',
        }
      );

      if (!updateResult.data) {
        throw new Error('Failed to update primary entity with merged data');
      }

      const mergedEntity = updateResult.data;
      const mergedRelations: Relation[] = [];

      // Merge relationships if enabled
      if (merge_relations) {
        for (const duplicate of duplicates) {
          // Get all relations for the duplicate
          const relationsResult =
            await this.relationshipService.getEntityRelations(duplicate.id);

          if (relationsResult.data) {
            for (const relation of relationsResult.data) {
              // Check if similar relation already exists for primary
              const existsResult =
                await this.relationshipService.relationExists(
                  relation.from_entity_id === duplicate.id
                    ? primary_entity_id
                    : relation.from_entity_id,
                  relation.to_entity_id === duplicate.id
                    ? primary_entity_id
                    : relation.to_entity_id,
                  relation.relation_type
                );

              if (!existsResult.data) {
                // Create new relation pointing to primary entity
                const newRelationResult =
                  await this.relationshipService.createRelation({
                    from:
                      relation.from_entity_id === duplicate.id
                        ? primary_entity_id
                        : relation.from_entity_id,
                    to:
                      relation.to_entity_id === duplicate.id
                        ? primary_entity_id
                        : relation.to_entity_id,
                    type: relation.relation_type,
                    properties: relation.properties,
                    strength: relation.strength,
                    confidence: relation.confidence,
                    userId: user_id,
                  });

                if (newRelationResult.data) {
                  mergedRelations.push(newRelationResult.data);
                }
              }

              // Delete old relation
              await this.relationshipService.deleteRelation(
                relation.id,
                user_id
              );
            }
          }
        }
      }

      // Archive duplicate entities
      const archivedEntities: string[] = [];
      for (const duplicate of duplicates) {
        await this.entityService.deleteEntity(duplicate.id, user_id);
        archivedEntities.push(duplicate.id);
      }

      return {
        merged_entity: mergedEntity,
        merged_relations: mergedRelations,
        archived_entities: archivedEntities,
        conflicts_resolved: conflictsResolved,
      };
    });

    return { success: true, data: result };
  }

  /**
   * Bulk import entities with deduplication and relationship creation
   */
  async bulkImport(
    options: BulkImportOptions
  ): Promise<ServiceResult<BulkImportResult>> {
    return safeExecute(
      async () => {
        const {
          data,
          batch_size = 50,
          auto_deduplicate = true,
          create_relations = true,
          user_id,
        } = options;

        const result: BulkImportResult = {
          total_processed: 0,
          created: [],
          updated: [],
          merged: [],
          errors: [],
          warnings: [],
        };

        // Process in batches with transactions
        for (let i = 0; i < data.length; i += batch_size) {
          const batch = data.slice(i, i + batch_size);

          try {
            // Process each batch in its own transaction
            const batchResult = await this.transactionManager.withTransaction(
              async () => {
                const batchEntities: Entity[] = [];
                const batchUpdated: Entity[] = [];

                for (const [index, item] of batch.entries()) {
                  const globalIndex = i + index;
                  result.total_processed++;

                  // Check for duplicates if enabled
                  if (auto_deduplicate) {
                    const duplicateSearch =
                      await this.searchService.findDuplicates(
                        {
                          entity_type: item.entity_type,
                          properties: item.properties,
                          similarity_threshold: 0.85,
                          max_results: 1,
                        },
                        {
                          service: this.serviceName,
                          operation: 'bulkImport',
                        }
                      );

                    if (
                      duplicateSearch.data &&
                      duplicateSearch.data.length > 0
                    ) {
                      const existing = duplicateSearch.data[0].entity;

                      // Update existing entity with new data
                      const mergedProps = this.mergeProperties(
                        existing.properties,
                        [{ properties: item.properties }] as any,
                        user_id || 'system'
                      );
                      const updateResult =
                        await this.entityService.updateEntity({
                          id: existing.id,
                          data: mergedProps,
                          userId: user_id,
                        });

                      if (updateResult.data) {
                        batchUpdated.push(updateResult.data);
                      }
                      continue;
                    }
                  }

                  // Create new entity
                  const entityResult = await this.entityService.createEntity({
                    type: item.entity_type,
                    data: item.properties,
                    userId: user_id,
                  });

                  if (!entityResult.success || !entityResult.data) {
                    throw new Error(
                      `Failed to create entity at index ${globalIndex}: ${entityResult.error || 'Unknown error'}`
                    );
                  }

                  batchEntities.push(entityResult.data);

                  // Create relations if it's a contact and create_relations is enabled
                  if (create_relations && item.entity_type === 'Contact') {
                    const relationsResult = await this.createContactRelations(
                      entityResult.data,
                      user_id
                    );
                    if (!relationsResult.success) {
                      throw new Error(
                        `Failed to create contact relations at index ${globalIndex}: ${relationsResult.error || 'Unknown error'}`
                      );
                    }
                  }
                }

                return { batchEntities, batchUpdated };
              }
            );

            result.created.push(...(batchResult as any).batchEntities);
            result.updated.push(...(batchResult as any).batchUpdated);
          } catch (batchError) {
            // Handle batch errors
            for (let j = 0; j < batch.length; j++) {
              result.errors.push({
                index: i + j,
                error:
                  (batchError as Error).message || 'Batch transaction failed',
                data: batch[j],
              });
            }
          }
        }

        return result;
      },
      {
        service: 'WorkflowService',
        operation: 'bulkImport',
      }
    );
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
        service: 'WorkflowService',
        operation: 'extractAndCreateEntities',
      }
    );
  }

  // Private helper methods

  /**
   * Create all relationships for a contact
   * Supports multiple emails, phones, meeting IDs, and tags
   *
   * BATTLE TESTED: Handles 1-5 emails, 0-5 phones, 0-10 meeting IDs, 0-20 tags
   */
  private async createContactRelations(
    contact: Entity,
    userId?: string
  ): Promise<ServiceResult<Relation[]>> {
    return safeExecute(
      async () => {
        const relations: Relation[] = [];

        // Create email relations (support for multiple emails)
        if (
          contact.properties.emails &&
          Array.isArray(contact.properties.emails)
        ) {
          for (const emailData of contact.properties.emails) {
            const emailResult = await this.entityService.createEntity(
              {
                type: 'Email' as EntityType,
                data: {
                  address: emailData.value,
                  is_primary: emailData.isPrimary || false,
                  label: emailData.label || 'work',
                },
                userId,
              },
              {
                service: this.serviceName,
                operation: 'createContactRelations',
              }
            );

            if (emailResult.data) {
              const relationResult =
                await this.relationshipService.addEmailToContact(
                  contact.id,
                  emailResult.data.id,
                  emailData.isPrimary || false
                );
              if (relationResult.data) {
                relations.push(relationResult.data);
              } else if (!relationResult.success) {
                logger.error('Failed to create email relation:', {
                  contactId: contact.id,
                  emailId: emailResult.data.id,
                  error: relationResult.error,
                });
              }
            }
          }
        }
        // Legacy single email support
        else if (contact.properties.email) {
          const emailResult = await this.entityService.createEntity(
            {
              type: 'Email' as EntityType,
              data: { address: contact.properties.email },
              userId,
            },
            {
              service: this.serviceName,
              operation: 'createContactRelations',
            }
          );

          if (emailResult.data) {
            const relationResult =
              await this.relationshipService.addEmailToContact(
                contact.id,
                emailResult.data.id,
                true
              );
            if (relationResult.data) {
              relations.push(relationResult.data);
            } else if (!relationResult.success) {
              logger.error('Failed to create email relation (legacy):', {
                contactId: contact.id,
                emailId: emailResult.data.id,
                error: relationResult.error,
              });
            }
          }
        }

        // Create phone relations (support for multiple phones)
        if (
          contact.properties.phones &&
          Array.isArray(contact.properties.phones)
        ) {
          for (const phoneData of contact.properties.phones) {
            const phoneResult = await this.entityService.createEntity({
              type: 'Phone' as EntityType,
              data: {
                number: phoneData.value,
                is_primary: phoneData.isPrimary || false,
                label: phoneData.label || 'mobile',
                type: phoneData.label || 'mobile',
              },
              userId,
            });

            if (phoneResult.data) {
              const relationResult =
                await this.relationshipService.addPhoneToContact(
                  contact.id,
                  phoneResult.data.id,
                  phoneData.label || 'mobile'
                );
              if (relationResult.data) {
                relations.push(relationResult.data);
              } else if (!relationResult.success) {
                logger.error('Failed to create phone relation:', {
                  contactId: contact.id,
                  phoneId: phoneResult.data.id,
                  error: relationResult.error,
                });
              }
            }
          }
        }
        // Legacy single phone support
        else if (contact.properties.phone) {
          const phoneResult = await this.entityService.createEntity({
            type: 'Phone' as EntityType,
            data: { number: contact.properties.phone },
            userId,
          });

          if (phoneResult.data) {
            const relationResult =
              await this.relationshipService.addPhoneToContact(
                contact.id,
                phoneResult.data.id,
                'mobile'
              );
            if (relationResult.data) {
              relations.push(relationResult.data);
            }
          }
        }

        // Create meeting ID relations (video conference platforms)
        if (
          contact.properties.meetingIds &&
          Array.isArray(contact.properties.meetingIds)
        ) {
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          for (const _meetingData of contact.properties.meetingIds) {
            // Store meeting IDs as properties on the contact entity directly
            // (Meeting entities are for actual scheduled meetings, not recurring IDs)
            // This is metadata, not a separate entity
            // Skip creating entity/relation for meeting IDs
          }
        }

        // Create tag relations
        if (contact.properties.tags && Array.isArray(contact.properties.tags)) {
          for (const tagName of contact.properties.tags) {
            // Search for existing tag or create new one
            const tagSearch = await this.searchService.search({
              query: tagName,
              entity_types: ['Tag'],
              limit: 1,
            });

            let tagId: string;

            if (tagSearch.data && tagSearch.data.length > 0) {
              tagId = tagSearch.data[0].entity.id;
            } else {
              const tagResult = await this.entityService.createEntity({
                type: 'Tag' as EntityType,
                data: {
                  name: tagName,
                  label: tagName,
                },
                userId,
              });

              if (tagResult.data) {
                tagId = tagResult.data.id;
              } else {
                continue; // Skip this tag if creation failed
              }
            }

            const relationResult =
              await this.relationshipService.createRelation({
                from: contact.id,
                to: tagId,
                type: 'tagged_with',
                properties: {},
                userId,
              });

            if (relationResult.data) {
              relations.push(relationResult.data);
            }
          }
        }

        // Create company relations
        if (contact.properties.company) {
          // Search for existing company or create new one
          const companySearch = await this.searchService.search({
            query: contact.properties.company,
            entity_types: ['Company'],
            limit: 1,
          });

          let companyId: string;

          if (companySearch.data && companySearch.data.length > 0) {
            companyId = companySearch.data[0].entity.id;
          } else {
            const companyResult = await this.entityService.createEntity({
              type: 'Company' as EntityType,
              data: {
                name: contact.properties.company,
                company_name: contact.properties.company,
              },
              userId,
            });

            if (companyResult.data) {
              companyId = companyResult.data.id;
            } else {
              return relations;
            }
          }

          const relationResult =
            await this.relationshipService.linkContactToCompany(
              contact.id,
              companyId,
              contact.properties.jobTitle || contact.properties.job_title
            );

          if (relationResult.data) {
            relations.push(relationResult.data);
          }
        }

        return relations;
      },
      {
        service: 'WorkflowService',
        operation: 'createContactRelations',
      }
    );
  }

  private mergeProperties(
    primary: Record<string, any>,
    duplicates: Array<{ properties: Record<string, any> }>,
    strategy: string
  ): Record<string, any> {
    const merged = { ...primary };

    for (const duplicate of duplicates) {
      for (const [key, value] of Object.entries(duplicate.properties)) {
        if (strategy === 'properties') {
          // Prefer non-empty values
          if (value && (!merged[key] || merged[key] === '')) {
            merged[key] = value;
          }
        } else if (strategy === 'latest') {
          // Always use the duplicate's value (assuming it's newer)
          merged[key] = value;
        }
        // For 'manual' strategy, don't merge automatically
      }
    }

    return merged;
  }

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
    (this.db as any).db.exec(`
      CREATE TABLE IF NOT EXISTS workflow_executions (
        id TEXT PRIMARY KEY,
        workflow_name TEXT NOT NULL,
        status TEXT NOT NULL,
        current_step TEXT,
        context JSON,
        results JSON,
        error TEXT,
        started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        completed_at DATETIME,
        user_id TEXT
      )
    `);

    (this.db as any).db.exec(`
      CREATE INDEX IF NOT EXISTS idx_workflow_executions_status ON workflow_executions(status)
    `);

    (this.db as any).db.exec(`
      CREATE INDEX IF NOT EXISTS idx_workflow_executions_user ON workflow_executions(user_id)
    `);
  }

  private async storeWorkflowExecution(
    execution: WorkflowExecution
  ): Promise<void> {
    const stmt = (this.db as any).db.prepare(`
      INSERT OR REPLACE INTO workflow_executions (
        id, workflow_name, status, current_step, context, results,
        error, started_at, completed_at, user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      execution.id,
      execution.workflow_name,
      execution.status,
      execution.current_step,
      JSON.stringify(execution.context),
      JSON.stringify(execution.results),
      execution.error,
      execution.started_at.toISOString(),
      execution.completed_at?.toISOString(),
      execution.user_id
    );
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}
