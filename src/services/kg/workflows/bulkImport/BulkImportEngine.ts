// SPDX-License-Identifier: EUPL-1.2
/**
 * Bulk Import orchestration engine.
 *
 * Extracted verbatim from BulkImportService.bulkImport during the
 * god-file split. The single ~340-line method (which carried
 * eslint-disable for max-lines-per-function / complexity /
 * cognitive-complexity) is decomposed here into small, single-purpose
 * methods so the service — and this engine — pass all maintainability
 * rules without any disable. Behavior is preserved exactly.
 *
 * The engine is deliberately decoupled from BaseService: the service
 * keeps the public surface (safeExecute wrapping, dependency injection,
 * progress callbacks, audit logging) and delegates the orchestration
 * here, passing collaborators + side-effect callbacks via the context.
 */

import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { Entity } from '../../EntityService.types';
import { logger } from '../../../../utils/logger';
import { ValidationError } from '../../../../utils/errors';
import type { TransactionManager } from '../../TransactionManager';
import type {
  BulkImportDuplication,
  ImportDuplicateRun,
} from '../helpers/BulkImportDuplication';
import type { BulkImportItem, BulkImportOptions } from '../helpers/types';
import type { ActivityRegistryService } from '../../orchestration/ActivityRegistryService';
import type { BulkImportResult, BulkImportProgress } from './BulkImportTypes';
import { normalizeMappedContactData } from '../../../../types/bulkImport';
import { validateItem } from './BulkImportValidation';
import {
  importRowContact,
  ImportContactPoolError,
} from '../helpers/ImportContactMatcher';

/**
 * Collaborators and side-effect hooks the engine needs. The service
 * owns these (some are lazily injected via setters) and hands them to
 * the engine per-run, so the engine never reaches back into the
 * service's private state directly.
 */
export interface BulkImportEngineContext {
  entityService: any;
  transactionManager: TransactionManager;
  duplicationHelper: BulkImportDuplication;
  validationService: any | null;
  contactRelationService: {
    createContactRelations: (
      entity: Entity,
      userId?: string
    ) => Promise<unknown[]>;
  } | null;
  activityRegistryService: ActivityRegistryService | null;
  /** Emit a progress snapshot to the service's registered callbacks. */
  notifyProgress: (progress: BulkImportProgress) => void;
}

/**
 * Mutable per-run state threaded through the batch loop.
 */
interface RunState {
  result: BulkImportResult;
  importData: BulkImportItem[];
  totalBatches: number;
  currentBatch: number;
  cancelled: boolean;
  activityId: string | null;
}

export class BulkImportEngine {
  /**
   * DW-1294: this run's duplicate check (one contact index for the run).
   * Contacts the run creates, and in update mode the contacts it updates
   * (DW-1305), are indexed so later rows match them; a rolled-back batch
   * takes those changes back out. Started by `run`, which knows the mode.
   */
  private duplicates!: ImportDuplicateRun;
  /** Index changes of the batch in flight, undone if it rolls back. */
  private batchUndo: Array<() => void> = [];

  constructor(private readonly ctx: BulkImportEngineContext) {}

  /** Execute the bulk import. Mirrors the monolith's safeExecute body. */
  async run(options: BulkImportOptions): Promise<BulkImportResult> {
    this.duplicates = this.ctx.duplicationHelper.startRun({
      update: options.duplicate_handling === 'update',
    });
    const startTime = Date.now();
    const importData = options.items || options.data;

    const activityId = this.beginActivity(importData?.length ?? 0);

    if (!importData || importData.length === 0) {
      this.failActivity(activityId, 'No data provided');
      throw new ValidationError('No data or items provided for bulk import', {
        operation: 'bulkImport',
      });
    }

    const state: RunState = {
      result: this.emptyResult(),
      importData,
      totalBatches: Math.ceil(importData.length / (options.batch_size ?? 50)),
      currentBatch: 0,
      cancelled: false,
      activityId,
    };

    await this.runBatches(options, state);

    state.result.processing_time_ms = Date.now() - startTime;
    this.logCompletion(state);
    this.finishActivity(state);

    return state.result;
  }

  private emptyResult(): BulkImportResult {
    return {
      total_processed: 0,
      created: [],
      updated: [],
      merged: [],
      skipped: [],
      errors: [],
      warnings: [],
      processing_time_ms: 0,
    };
  }

  /** Iterate the data in batches, each wrapped in its own transaction. */
  private async runBatches(
    options: BulkImportOptions,
    state: RunState
  ): Promise<void> {
    const batchSize = options.batch_size ?? 50;
    const { importData, result } = state;

    for (let i = 0; i < importData.length; i += batchSize) {
      if (this.handleAbort(options, state, i)) break;

      const batch = importData.slice(i, i + batchSize);
      state.currentBatch++;

      this.batchUndo = [];
      try {
        await this.ctx.transactionManager.withTransaction(async () => {
          const batchEntities: Entity[] = [];
          for (const [index, item] of batch.entries()) {
            await this.processItem(
              item,
              i + index,
              options,
              result,
              batchEntities
            );
          }
          return batchEntities;
        });

        result.total_processed += batch.length;
        this.notifyBatchProgress(state, batch.length === 0 ? 0 : batch.length);
        this.updateActivityProgress(state);
      } catch (error) {
        this.undoBatchIndexChanges();
        if (this.handleBatchFailure(options, state, batch, i, error)) {
          throw error;
        }
      }
    }
  }

  /**
   * Story 10.1 W3: honor the abort signal BETWEEN batches. Returns true
   * when the loop should stop (signal aborted), recording a partial
   * completion warning.
   */
  private handleAbort(
    options: BulkImportOptions,
    state: RunState,
    _offset: number
  ): boolean {
    if (!options.abort_signal?.aborted) return false;

    const { result, currentBatch, totalBatches } = state;
    state.cancelled = true;
    const committed = result.created.length + result.updated.length;
    logger.info('BulkImportService: cancellation requested', {
      processed_batches: currentBatch,
      total_batches: totalBatches,
      items_committed: committed,
    });
    result.warnings.push(
      `Import cancelled after ${currentBatch} of ${totalBatches} batches — ${committed} items committed`
    );
    return true;
  }

  /** Process a single item within a batch transaction. */
  private async processItem(
    item: BulkImportItem,
    globalIndex: number,
    options: BulkImportOptions,
    result: BulkImportResult,
    batchEntities: Entity[]
  ): Promise<void> {
    try {
      if (item.data && typeof item.data === 'object') {
        item.data = normalizeMappedContactData(item.data);
      }
      validateItem(item, globalIndex, {
        refuse_invalid_email: options.refuse_invalid_email,
      });

      if (options.auto_deduplicate ?? true) {
        const merged = await this.tryMergeDuplicate(item, options, result);
        if (merged) {
          batchEntities.push(merged);
          return;
        }
      }

      this.runContactValidation(item, globalIndex, result);

      const entityResult = await this.ctx.entityService.createEntity({
        type: item.entity_type,
        data: item.data,
        userId: options.user_id,
        source: item.source || options.source || 'bulk_import',
      });

      if (!entityResult.success || !entityResult.data) {
        this.recordCreateFailure(item, globalIndex, entityResult, result);
        return;
      }

      result.created.push(entityResult.data);
      batchEntities.push(entityResult.data);
      this.rememberCreated(entityResult.data.id, item, options);

      await this.maybeCreateRelations(entityResult.data, item, options, result);
    } catch (error) {
      // The contact pool could not be read: every row would be created
      // unchecked, so the run stops (DW-1300 review).
      if (error instanceof ImportContactPoolError) throw error;
      result.errors.push({
        index: globalIndex,
        item,
        error: (error as Error).message,
      });
    }
  }

  /**
   * Run the auto-deduplication check; if a duplicate exists, update it
   * and record the merge. Returns the merged entity (or null when no
   * duplicate was found / merge produced no entity).
   */
  private async tryMergeDuplicate(
    item: BulkImportItem,
    options: BulkImportOptions,
    result: BulkImportResult
  ): Promise<Entity | null> {
    // Only pass a threshold when the run sets one: CSV keeps the helper's
    // default and its exact call shape.
    const duplicateResult =
      options.duplicate_threshold === undefined
        ? await this.duplicates.findDuplicate(this.withRunSource(item, options))
        : await this.duplicates.findDuplicate(
            this.withRunSource(item, options),
            options.duplicate_threshold
          );
    if (!duplicateResult.success || !duplicateResult.data) return null;

    // Skip: do not create a second contact AND do not write CSV fields
    // onto the live one. Returning the existing entity still short-circuits
    // create in processItem.
    if (options.duplicate_handling === 'skip') {
      result.skipped.push(duplicateResult.data);
      return duplicateResult.data;
    }

    const updateResult = await this.ctx.entityService.updateEntity({
      id: duplicateResult.data.id,
      data: item.data,
      userId: options.user_id,
    });

    if (updateResult.data) {
      result.merged.push(updateResult.data);
      // Later rows match the contact as this row leaves it, built as the
      // preview builds it (DW-1305).
      this.batchUndo.push(
        this.duplicates.rememberUpdated(
          duplicateResult.data,
          this.withRunSource(item, options)
        )
      );
      return updateResult.data;
    }
    return null;
  }

  /** The source the row is written with: the matcher compares it. */
  private withRunSource(
    item: BulkImportItem,
    options: BulkImportOptions
  ): BulkImportItem {
    const source = item.source || options.source;
    return source ? { ...item, source } : item;
  }

  /**
   * Index the contact just created, built from its row exactly as the
   * preview builds it (`importRowContact`), so both key it alike. Updates
   * are re-indexed in `tryMergeDuplicate` (DW-1305).
   */
  private rememberCreated(
    id: string,
    item: BulkImportItem,
    options: BulkImportOptions
  ): void {
    this.duplicates.remember(
      importRowContact(id, this.withRunSource(item, options))
    );
    this.batchUndo.push(() => this.duplicates.forget(id));
  }

  /** The batch rolled back: its writes leave the index (newest first). */
  private undoBatchIndexChanges(): void {
    for (const undo of this.batchUndo.reverse()) undo();
    this.batchUndo = [];
  }

  /**
   * Contact validation via the shared ValidationService (A3.1 D2).
   * Validation failures are recorded as warnings and never block the
   * import.
   */
  private runContactValidation(
    item: BulkImportItem,
    globalIndex: number,
    result: BulkImportResult
  ): void {
    if (item.entity_type !== 'Contact' || !this.ctx.validationService) return;

    try {
      const validationResult = this.ctx.validationService.validateContactForm(
        item.data,
        { allowPartialData: true, skipDeduplication: true }
      );
      if (!validationResult.isValid) {
        result.warnings.push(
          `Row ${globalIndex}: validation warnings: ${validationResult.errors
            .map((e: any) => e.message)
            .join(', ')}`
        );
      }
    } catch {
      // Validation failure should not block import
    }
  }

  private recordCreateFailure(
    item: BulkImportItem,
    globalIndex: number,
    entityResult: ServiceResult<Entity>,
    result: BulkImportResult
  ): void {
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
  }

  /** Create Email/Phone/Company relations for a created Contact. */
  private async maybeCreateRelations(
    entity: Entity,
    item: BulkImportItem,
    options: BulkImportOptions,
    result: BulkImportResult
  ): Promise<void> {
    if (!(options.create_relations ?? true) || item.entity_type !== 'Contact') {
      return;
    }
    const relationsResult = await this.createEntityRelations(
      entity,
      options.user_id
    );
    if (!relationsResult.success) {
      result.warnings.push(
        `Failed to create relations for entity ${entity.id}: ${relationsResult.error}`
      );
    }
  }

  /**
   * Delegate to ContactRelationService.createContactRelations. Falls
   * back to a no-op success when no service is injected (unit tests
   * that only exercise entity creation). See Story 10.1 review C2.
   */
  private async createEntityRelations(
    entity: Entity,
    userId?: string
  ): Promise<ServiceResult<number>> {
    if (!this.ctx.contactRelationService) {
      logger.warn(
        'BulkImportService.createEntityRelations: contactRelationService not injected — skipping relation creation',
        { entityId: entity.id }
      );
      return { success: true, data: 0 };
    }

    try {
      const relations =
        await this.ctx.contactRelationService.createContactRelations(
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
      return { success: false, error: (error as Error).message, data: 0 };
    }
  }

  /**
   * Handle a batch-level (transaction) failure. Returns true when the
   * error must propagate (fail_on_error, or an unreadable contact pool);
   * otherwise records every item
   * in the batch as failed and returns false to continue.
   */
  private handleBatchFailure(
    options: BulkImportOptions,
    state: RunState,
    batch: BulkImportItem[],
    offset: number,
    error: unknown
  ): boolean {
    if (options.fail_on_error || error instanceof ImportContactPoolError) {
      this.failActivity(
        state.activityId,
        error instanceof Error ? error.message : 'Batch failed'
      );
      state.activityId = null;
      return true;
    }

    for (let j = 0; j < batch.length; j++) {
      const batchItem = batch[j];
      if (batchItem) {
        state.result.errors.push({
          index: offset + j,
          item: batchItem,
          error: `Batch failed: ${(error as Error).message}`,
        });
      }
    }
    state.result.total_processed += batch.length;
    return false;
  }

  private notifyBatchProgress(state: RunState, _batchLen: number): void {
    const { result, importData, currentBatch, totalBatches } = state;
    this.ctx.notifyProgress({
      total: importData.length,
      processed: result.total_processed,
      created: result.created.length,
      updated: result.updated.length,
      errors: result.errors.length,
      current_batch: currentBatch,
      total_batches: totalBatches,
    });
  }

  // --- Activity registry lifecycle (Story 15.3) -------------------------

  private beginActivity(itemCount: number): string | null {
    const registry = this.ctx.activityRegistryService;
    if (!registry) return null;

    const activity = registry.registerActivity({
      workflow_type: 'bulk_import',
      title: 'Bulk Import',
      status: 'running',
      total_stages: 3,
      items_total: itemCount,
      notification_tier: 'toast',
    });
    registry.updateActivity(activity.id, { current_stage: 'Validate' });
    return activity.id;
  }

  private updateActivityProgress(state: RunState): void {
    const registry = this.ctx.activityRegistryService;
    if (!registry || !state.activityId) return;

    const percent = Math.round(
      (state.result.total_processed / state.importData.length) * 100
    );
    registry.updateActivity(state.activityId, {
      current_stage: 'Import',
      completed_stages: 1,
      items_processed: state.result.total_processed,
      progress_percent: percent,
    });
  }

  private finishActivity(state: RunState): void {
    const registry = this.ctx.activityRegistryService;
    if (!registry || !state.activityId) return;

    const { result } = state;
    registry.updateActivity(state.activityId, {
      current_stage: 'Link',
      completed_stages: 2,
      context: {
        created: result.created.length,
        merged: result.merged.length,
        errors: result.errors.length,
      },
    });
    if (state.cancelled) {
      registry.cancelActivity(state.activityId);
    } else {
      registry.completeActivity(state.activityId);
    }
    state.activityId = null;
  }

  private failActivity(activityId: string | null, message: string): void {
    const registry = this.ctx.activityRegistryService;
    if (registry && activityId) {
      registry.failActivity(activityId, message);
    }
  }

  private logCompletion(state: RunState): void {
    const { result, importData } = state;
    logger.info('Bulk import completed', {
      total: importData.length,
      created: result.created.length,
      updated: result.updated.length,
      errors: result.errors.length,
      time_ms: result.processing_time_ms,
    });
  }
}
