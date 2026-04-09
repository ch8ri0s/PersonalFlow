// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines, max-lines-per-function, complexity, sonarjs/cognitive-complexity */
/**
 * Bulk Import Service
 * Handles large-scale data import operations with batching, deduplication, and error handling
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult, DatabaseService } from '../../../types/services';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { Entity } from '../EntityService.types';
import { TransactionManager } from '../TransactionManager';
import { logger } from '../../../utils/logger';
import { ValidationError } from '../../../utils/errors';
import { BulkImportDuplication } from './helpers/BulkImportDuplication';
import { BulkImportCSV, type CSVImportSummary } from './helpers/BulkImportCSV';
import type { BulkImportItem, BulkImportOptions } from './helpers/types';
import type { AuditLogService } from '../privacy/AuditLogService';
import type { ActivityRegistryService } from '../orchestration/ActivityRegistryService';
import type { ContactRelationService } from './ContactRelationService';

// Re-export types for convenience
export type { BulkImportItem, BulkImportOptions, CSVImportSummary };

export interface BulkImportResult {
  total_processed: number;
  created: Entity[];
  updated: Entity[];
  merged: Entity[];
  errors: Array<{ index: number; item: BulkImportItem; error: string }>;
  warnings: string[];
  processing_time_ms: number;
}

export interface BulkImportProgress {
  total: number;
  processed: number;
  created: number;
  updated: number;
  errors: number;
  current_batch: number;
  total_batches: number;
}

export class BulkImportService extends BaseService {
  private entityService: any;
  private relationshipService: any;
  private searchService: any;
  private transactionManager: TransactionManager;
  private progressCallbacks: Array<(progress: BulkImportProgress) => void> = [];
  private duplicationHelper: BulkImportDuplication;
  private csvHelper: BulkImportCSV;
  private activityRegistryService: ActivityRegistryService | null = null;
  private activityId: string | null = null;
  private validationService: any | null = null;
  private contactRelationService: ContactRelationService | null = null;

  // eslint-disable-next-line max-params
  constructor(
    db: DatabaseService,
    entityService: any,
    relationshipService: any,
    searchService: any,
    transactionManager: TransactionManager,
    private auditLogService?: AuditLogService
  ) {
    super('BulkImportService', db);
    this.entityService = entityService;
    this.relationshipService = relationshipService;
    this.searchService = searchService;
    this.transactionManager = transactionManager;
    this.duplicationHelper = new BulkImportDuplication(searchService);
    this.csvHelper = new BulkImportCSV(
      this.serviceName,
      entityService,
      this.bulkImport.bind(this)
    );
  }

  protected async initializeService(): Promise<void> {
    logger.info('BulkImportService initialized');
  }

  /** Inject ValidationService for contact validation (A3.1 D2) */
  setValidationService(service: any): void {
    this.validationService = service;
  }

  /** Inject ActivityRegistryService (Story 15.3) */
  setActivityRegistry(registry: ActivityRegistryService): void {
    this.activityRegistryService = registry;
  }

  /**
   * Inject ContactRelationService so bulk-imported Contact entities
   * get their Email, Phone, and Company relations created — matching
   * the behavior of ContactWorkflowService.createContact. Without
   * this, the previous createEntityRelations stub just counted
   * properties and never wrote any relations, producing contacts
   * disconnected from the knowledge graph. See Story 10.1 review C2.
   */
  setContactRelationService(service: ContactRelationService): void {
    this.contactRelationService = service;
  }

  onProgress(callback: (progress: BulkImportProgress) => void): void {
    this.progressCallbacks.push(callback);
  }

  removeProgressCallback(
    callback: (progress: BulkImportProgress) => void
  ): void {
    const index = this.progressCallbacks.indexOf(callback);
    if (index > -1) this.progressCallbacks.splice(index, 1);
  }

  /** Execute bulk import with batching and progress tracking */
  async bulkImport(
    options: BulkImportOptions
  ): Promise<ServiceResult<BulkImportResult>> {
    const startTime = Date.now();

    return safeExecute(
      async () => {
        const {
          batch_size = 50,
          auto_deduplicate = true,
          create_relations = true,
          fail_on_error = false,
          user_id,
          source = 'bulk_import',
          abort_signal,
        } = options;

        // Support both 'data' and 'items' parameter names
        const importData = options.items || options.data;

        // Story 15.3: Register activity with ActivityRegistry
        if (this.activityRegistryService) {
          const itemCount = importData?.length ?? 0;
          const activity = this.activityRegistryService.registerActivity({
            workflow_type: 'bulk_import',
            title: 'Bulk Import',
            status: 'running',
            total_stages: 3,
            items_total: itemCount,
            notification_tier: 'toast',
          });
          this.activityId = activity.id;
          this.activityRegistryService.updateActivity(activity.id, {
            current_stage: 'Validate',
          });
        }

        if (!importData || importData.length === 0) {
          // Story 15.3: Fail activity if no data
          if (this.activityRegistryService && this.activityId) {
            this.activityRegistryService.failActivity(
              this.activityId,
              'No data provided'
            );
            this.activityId = null;
          }
          throw new ValidationError(
            'No data or items provided for bulk import',
            {
              operation: 'bulkImport',
            }
          );
        }

        const result: BulkImportResult = {
          total_processed: 0,
          created: [],
          updated: [],
          merged: [],
          errors: [],
          warnings: [],
          processing_time_ms: 0,
        };

        const totalBatches = Math.ceil(importData.length / batch_size);
        let currentBatch = 0;
        let cancelled = false;

        // Process in batches with transactions
        for (let i = 0; i < importData.length; i += batch_size) {
          // Story 10.1 W3: check the abort signal BEFORE starting
          // each batch. Batches are atomic at the DB layer so we
          // never interrupt mid-batch — the user sees clean partial
          // completion. The batch currently in-flight is not
          // affected; only future batches are skipped.
          if (abort_signal?.aborted) {
            cancelled = true;
            logger.info('BulkImportService: cancellation requested', {
              processed_batches: currentBatch,
              total_batches: totalBatches,
              items_committed: result.created.length + result.updated.length,
            });
            result.warnings.push(
              `Import cancelled after ${currentBatch} of ${totalBatches} batches — ${result.created.length + result.updated.length} items committed`
            );
            break;
          }
          const batch = importData.slice(i, i + batch_size);
          currentBatch++;

          try {
            // Process each batch in its own transaction
            await this.transactionManager.withTransaction(async (_tx) => {
              const batchEntities: Entity[] = [];

              for (const [index, item] of batch.entries()) {
                const globalIndex = i + index;

                try {
                  // Validate entity type
                  if (
                    !item.entity_type ||
                    (item.entity_type as string).trim() === ''
                  ) {
                    throw new ValidationError('Entity type is required', {
                      index: globalIndex,
                      operation: 'bulkImport',
                    });
                  }

                  // Basic data validation
                  if (!item.data || typeof item.data !== 'object') {
                    throw new ValidationError('Entity data must be an object', {
                      index: globalIndex,
                      operation: 'bulkImport',
                    });
                  }

                  // Type-specific validation
                  if (item.entity_type === 'Contact') {
                    if (
                      !item.data.first_name &&
                      !item.data.last_name &&
                      !item.data.email
                    ) {
                      throw new ValidationError(
                        'Contact must have at least first_name, last_name, or email',
                        {
                          index: globalIndex,
                          operation: 'bulkImport',
                        }
                      );
                    }
                  } else if (item.entity_type === 'Company') {
                    if (!item.data.name) {
                      throw new ValidationError('Company must have a name', {
                        index: globalIndex,
                        operation: 'bulkImport',
                      });
                    }
                  } else if (item.entity_type === 'Tag') {
                    if (!item.data.name) {
                      throw new ValidationError('Tag must have a name', {
                        index: globalIndex,
                        operation: 'bulkImport',
                      });
                    }
                  }

                  // Deduplication check
                  if (auto_deduplicate) {
                    const duplicateResult =
                      await this.duplicationHelper.findDuplicate(item);
                    if (duplicateResult.success && duplicateResult.data) {
                      // Update existing entity (merge)
                      const updateResult =
                        await this.entityService.updateEntity({
                          id: duplicateResult.data.id,
                          data: item.data,
                          userId: user_id,
                        });

                      if (updateResult.data) {
                        result.merged.push(updateResult.data);
                        batchEntities.push(updateResult.data);
                      }
                      continue;
                    }
                  }

                  // Contact validation via shared ValidationService (A3.1 D2)
                  if (
                    item.entity_type === 'Contact' &&
                    this.validationService
                  ) {
                    try {
                      const validationResult =
                        this.validationService.validateContactForm(item.data, {
                          allowPartialData: true,
                          skipDeduplication: true,
                        });
                      if (!validationResult.isValid) {
                        result.warnings.push(
                          `Row ${globalIndex}: validation warnings: ${validationResult.errors.map((e: any) => e.message).join(', ')}`
                        );
                      }
                    } catch {
                      // Validation failure should not block import
                    }
                  }

                  const entityResult = await this.entityService.createEntity({
                    type: item.entity_type,
                    data: item.data,
                    userId: user_id,
                    source: item.source || source,
                  });

                  if (!entityResult.success || !entityResult.data) {
                    logger.error('Failed to create entity during bulk import', {
                      index: globalIndex,
                      entityType: item.entity_type,
                      externalId: item.external_id,
                      operation: 'bulkImport',
                      error: entityResult.error,
                    });
                    result.errors.push({
                      index: globalIndex,
                      item,
                      error: entityResult.error || 'Unknown error',
                    });
                    continue;
                  }

                  result.created.push(entityResult.data);
                  batchEntities.push(entityResult.data);

                  // Story 10.1 W7: write an immutable KG audit-trail
                  // observation for every imported entity. This is
                  // how "where did this contact come from?" is
                  // answered post-import — without it, bulk-imported
                  // entities are indistinguishable from manually-
                  // created ones in the graph. Intentionally
                  // non-fatal: a failed observation must not abort
                  // the import (the entity is already committed in
                  // this transaction).
                  try {
                    this.recordImportObservation(
                      entityResult.data.id,
                      source,
                      item,
                      user_id
                    );
                  } catch (observationError) {
                    logger.warn('Failed to record import audit observation', {
                      entityId: entityResult.data.id,
                      error: (observationError as Error).message,
                    });
                  }

                  // Create relations if enabled
                  if (create_relations && item.entity_type === 'Contact') {
                    const relationsResult = await this.createEntityRelations(
                      entityResult.data,
                      user_id
                    );
                    if (!relationsResult.success) {
                      result.warnings.push(
                        `Failed to create relations for entity ${entityResult.data.id}: ${relationsResult.error}`
                      );
                    }
                  }
                } catch (error) {
                  // Record error but continue processing (unless it's a critical batch error)
                  result.errors.push({
                    index: globalIndex,
                    item,
                    error: (error as Error).message,
                  });
                }
              }

              return batchEntities;
            });

            // Update progress
            result.total_processed += batch.length;
            this.notifyProgress({
              total: importData.length,
              processed: result.total_processed,
              created: result.created.length,
              updated: result.updated.length,
              errors: result.errors.length,
              current_batch: currentBatch,
              total_batches: totalBatches,
            });

            // Story 15.3: Forward batch progress to ActivityRegistry
            if (this.activityRegistryService && this.activityId) {
              const percent = Math.round(
                (result.total_processed / importData.length) * 100
              );
              this.activityRegistryService.updateActivity(this.activityId, {
                current_stage: 'Import',
                completed_stages: 1,
                items_processed: result.total_processed,
                progress_percent: percent,
              });
            }
          } catch (error) {
            if (fail_on_error) {
              // Story 15.3: Fail activity before re-throwing
              if (this.activityRegistryService && this.activityId) {
                this.activityRegistryService.failActivity(
                  this.activityId,
                  error instanceof Error ? error.message : 'Batch failed'
                );
                this.activityId = null;
              }
              throw error;
            }

            // Mark entire batch as failed
            for (let j = 0; j < batch.length; j++) {
              const batchItem = batch[j];
              if (batchItem) {
                result.errors.push({
                  index: i + j,
                  item: batchItem,
                  error: `Batch failed: ${(error as Error).message}`,
                });
              }
            }
            result.total_processed += batch.length;
          }
        }

        result.processing_time_ms = Date.now() - startTime;

        logger.info('Bulk import completed', {
          total: importData.length,
          created: result.created.length,
          updated: result.updated.length,
          errors: result.errors.length,
          time_ms: result.processing_time_ms,
        });

        // Story 15.3: Complete (or cancel) activity in registry
        if (this.activityRegistryService && this.activityId) {
          this.activityRegistryService.updateActivity(this.activityId, {
            current_stage: 'Link',
            completed_stages: 2,
            context: {
              created: result.created.length,
              merged: result.merged.length,
              errors: result.errors.length,
            },
          });
          if (cancelled) {
            // Story 10.1 W3: mark the activity as cancelled instead
            // of completed so the UI can distinguish partial from
            // full imports.
            this.activityRegistryService.cancelActivity(this.activityId);
          } else {
            this.activityRegistryService.completeActivity(this.activityId);
          }
          this.activityId = null;
        }

        await this.logAuditEvent(
          `Bulk import completed: ${result.created.length} created, ${result.merged.length} merged, ${result.errors.length} errors`,
          {
            total: importData.length,
            created: result.created.length,
            merged: result.merged.length,
            errors: result.errors.length,
            source,
            processing_time_ms: result.processing_time_ms,
          }
        );

        return result;
      },
      {
        service: this.serviceName,
        operation: 'bulkImport',
      }
    );
  }

  /**
   * Create relations for an entity (simplified)
   */
  /**
   * Create Email / Phone / Company entities and the corresponding
   * `has_email` / `has_phone` / `works_at` relations for a freshly
   * bulk-imported Contact. Delegates to
   * `ContactRelationService.createContactRelations` so the logic
   * stays consistent with ContactWorkflowService (the single-create
   * path).
   *
   * Prior to Story 10.1 post-review cleanup, this method was a
   * non-functional stub that counted properties but never wrote any
   * relations — imported contacts had zero graph edges, silently
   * violating the Knowledge Graph architecture. See
   * _bmad-output/implementation-artifacts/10-1-import-contacts-from-csv-REVIEW.md
   * issue C2.
   *
   * If `contactRelationService` has not been injected (e.g. unit
   * tests that only exercise entity creation), this method falls
   * back to a no-op `success: true` so existing tests continue to
   * pass. Production wiring MUST call `setContactRelationService`
   * during service initialization.
   */
  private async createEntityRelations(
    entity: Entity,
    userId?: string
  ): Promise<ServiceResult<number>> {
    if (entity.type !== 'Contact') {
      return { success: true, data: 0 };
    }

    if (!this.contactRelationService) {
      logger.warn(
        'BulkImportService.createEntityRelations: contactRelationService not injected — skipping relation creation',
        { entityId: entity.id }
      );
      return { success: true, data: 0 };
    }

    try {
      const relations =
        await this.contactRelationService.createContactRelations(
          entity,
          userId
        );
      return { success: true, data: relations.length };
    } catch (error) {
      logger.error('Failed to create contact relations during bulk import', {
        entityId: entity.id,
        operation: 'createEntityRelations',
        error: (error as Error).message,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: 0,
      };
    }
  }

  /**
   * Story 10.1 W7: record an immutable "imported_from_csv" (or
   * other-source) observation on an entity that was just created by
   * bulk import. This is the KG audit trail for imported data.
   *
   * Schema (see migration 20251001000000-create-kg-core-tables.ts):
   *   observations(id, entity_id, observed_at, observer_type,
   *                observation_type, data, confidence, created_at)
   *
   * The `data` JSON captures provenance that cannot be reconstructed
   * from the entity alone: the import source name, the external_id
   * (if any) from the source system, and a shallow snapshot of the
   * raw item payload so duplicate detection / reconciliation can
   * replay the input later without keeping the original CSV file.
   *
   * This method uses a raw INSERT instead of ObservationRepository
   * because that repository writes against a different (unused)
   * column set — the canonical working pattern is in
   * RelationshipEventEmitter.ts, which this mirrors.
   */
  private recordImportObservation(
    entityId: string,
    source: string,
    item: BulkImportItem,
    userId?: string
  ): void {
    const now = new Date().toISOString();
    const uuid = () =>
      'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });

    const data = {
      source: item.source || source,
      external_id: item.external_id ?? null,
      entity_type: item.entity_type,
      imported_item: item.data,
    };

    const stmt = (this.db as any).db.prepare(`
      INSERT INTO observations (
        id, entity_id, observed_at, observer_type,
        observation_type, data, confidence, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      uuid(),
      entityId,
      now,
      userId ? 'user' : 'system',
      'imported_from_csv',
      JSON.stringify(data),
      1.0,
      now
    );
  }

  /** Notify progress callbacks */
  private notifyProgress(progress: BulkImportProgress): void {
    for (const callback of this.progressCallbacks) {
      try {
        callback(progress);
      } catch (error) {
        logger.error('Error in progress callback:', error as Error);
      }
    }
  }

  /** Log an audit event for bulk import operations */
  private async logAuditEvent(
    description: string,
    metadata?: Record<string, unknown>
  ): Promise<void> {
    if (!this.auditLogService) return;
    try {
      await this.auditLogService.logEvent('import', description, {
        integration: 'bulk_import',
        processed_locally: true,
        metadata_json: metadata ? JSON.stringify(metadata) : undefined,
      });
    } catch (error) {
      logger.warn('Failed to log bulk import audit event', {
        error: (error as Error).message,
      });
    }
  }

  /** Validate import data before processing */
  async validateImportData(
    data: BulkImportItem[]
  ): Promise<
    ServiceResult<{ valid: boolean; errors: string[]; warnings: string[] }>
  > {
    return safeExecute(
      async () => {
        const errors: string[] = [];
        const warnings: string[] = [];

        for (const [index, item] of data.entries()) {
          // Validate entity type
          if (!item.entity_type) {
            errors.push(`Item ${index}: entity_type is required`);
            continue;
          }

          // Validate data object
          if (!item.data || typeof item.data !== 'object') {
            errors.push(`Item ${index}: data must be an object`);
            continue;
          }

          // Type-specific validation
          switch (item.entity_type) {
            case 'Contact':
              if (
                !item.data.first_name &&
                !item.data.last_name &&
                !item.data.email
              ) {
                warnings.push(
                  `Item ${index}: Contact should have at least first_name, last_name, or email`
                );
              }
              break;
            case 'Company':
              if (!item.data.name) {
                errors.push(`Item ${index}: Company must have a name`);
              }
              break;
            case 'Email':
              if (!item.data.address) {
                errors.push(`Item ${index}: Email must have an address`);
              }
              break;
          }
        }

        return {
          valid: errors.length === 0,
          errors,
          warnings,
        };
      },
      {
        service: this.serviceName,
        operation: 'validateImportData',
      }
    );
  }

  /** Get import statistics */
  getImportStatistics(result: BulkImportResult) {
    const total =
      result.created.length + result.updated.length + result.merged.length;
    const processed = result.total_processed;
    return {
      success_rate: processed > 0 ? total / processed : 0,
      average_processing_time_per_item:
        processed > 0 ? result.processing_time_ms / processed : 0,
      total_entities_affected: total,
    };
  }

  /** Create ImportSession entity (T025) */
  async createImportSession(options: {
    filename: string;
    file_size: number;
    total_rows: number;
    csv_content?: string;
    user_id?: string;
  }): Promise<ServiceResult<Entity>> {
    return this.csvHelper.createImportSession(options);
  }

  /** Update ImportSession progress (T095) */
  async updateSessionProgress(
    sessionId: string,
    updates: {
      status?: string;
      processed_rows?: number;
      successful_rows?: number;
      failed_rows?: number;
      error_message?: string;
    }
  ): Promise<ServiceResult<void>> {
    return this.csvHelper.updateSessionProgress(sessionId, updates);
  }

  /** Get import history for user (T139) */
  async getImportHistory(options: {
    user_id?: string;
    limit?: number;
    offset?: number;
    status?: string;
  }): Promise<
    ServiceResult<{
      sessions: Entity[];
      total: number;
    }>
  > {
    return this.csvHelper.getImportHistory(options);
  }

  /** Save ValidationResult entity (T069) */
  async saveValidationResult(
    sessionId: string,
    validationResult: any
  ): Promise<ServiceResult<Entity>> {
    return this.csvHelper.saveValidationResult(sessionId, validationResult);
  }

  /** Save ColumnMapping entities (T046) */
  async saveColumnMappings(
    sessionId: string,
    mappings: any[]
  ): Promise<ServiceResult<Entity[]>> {
    return this.csvHelper.saveColumnMappings(sessionId, mappings);
  }

  /** Main CSV import orchestration method (T093) */
  async importFromCSV(options: {
    sessionId: string;
    filePath: string;
    mappings: any[];
    importOptions: {
      duplicate_handling: string;
      create_companies: boolean;
      user_id?: string;
    };
    csvParser: any;
  }): Promise<ServiceResult<CSVImportSummary>> {
    return this.csvHelper.importFromCSV(options);
  }
}
