// SPDX-License-Identifier: EUPL-1.2
/**
 * Bulk Import Service
 * Handles large-scale data import operations with batching, deduplication, and error handling
 *
 * The heavy batch orchestration lives in `./bulkImport/BulkImportEngine`;
 * validation lives in `./bulkImport/BulkImportValidation`; the public
 * result/progress types live in `./bulkImport/BulkImportTypes`. This
 * module keeps the public method surface and delegates to those siblings.
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult, DatabaseService } from '../../../types/services';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { Entity } from '../EntityService.types';
import { TransactionManager } from '../TransactionManager';
import { logger } from '../../../utils/logger';
import { BulkImportDuplication } from './helpers/BulkImportDuplication';
import { BulkImportCSV, type CSVImportSummary } from './helpers/BulkImportCSV';
import type { BulkImportItem, BulkImportOptions } from './helpers/types';
import type { AuditLogService } from '../privacy/AuditLogService';
import type { ActivityRegistryService } from '../orchestration/ActivityRegistryService';
import type { ContactRelationService } from './ContactRelationService';
import type {
  BulkImportResult,
  BulkImportProgress,
} from './bulkImport/BulkImportTypes';
import { BulkImportEngine } from './bulkImport/BulkImportEngine';
import { validateImportData as validateImportDataPure } from './bulkImport/BulkImportValidation';
import { normalizeMappedContactData } from '../../../types/bulkImport';

// Re-export types for convenience (public surface — importers rely on these)
export type { BulkImportItem, BulkImportOptions, CSVImportSummary };
export type { BulkImportResult, BulkImportProgress };

export class BulkImportService extends BaseService {
  private readonly entityService: any;
  private readonly relationshipService: any;
  private readonly searchService: any;
  private readonly transactionManager: TransactionManager;
  private readonly progressCallbacks: Array<
    (progress: BulkImportProgress) => void
  > = [];
  private readonly duplicationHelper: BulkImportDuplication;
  private readonly csvHelper: BulkImportCSV;
  private activityRegistryService: ActivityRegistryService | null = null;
  private validationService: any | null = null;
  private contactRelationService: ContactRelationService | null = null;

  // eslint-disable-next-line max-params
  constructor(
    db: DatabaseService,
    entityService: any,
    relationshipService: any,
    searchService: any,
    transactionManager: TransactionManager,
    private readonly auditLogService?: AuditLogService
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
    return safeExecute(
      async () => {
        const engine = new BulkImportEngine({
          entityService: this.entityService,
          transactionManager: this.transactionManager,
          duplicationHelper: this.duplicationHelper,
          validationService: this.validationService,
          contactRelationService: this.contactRelationService,
          activityRegistryService: this.activityRegistryService,
          notifyProgress: (progress) => this.notifyProgress(progress),
        });

        const result = await engine.run(options);

        const source = options.source ?? 'bulk_import';
        await this.logAuditEvent(
          `Bulk import completed: ${result.created.length} created, ${result.merged.length} merged, ${result.errors.length} errors`,
          {
            total: (options.items || options.data)?.length ?? 0,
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
   * Read-only duplicate pre-check for the CSV import preview (DW-1132).
   *
   * Runs the SAME matcher `bulkImport` runs before each create
   * (`BulkImportDuplication.findDuplicate` with its default threshold, on
   * the item normalized the same way), so the preview predicts what commit
   * will match. Writes nothing. One entry per item, in order; `match` is
   * null when commit would find no existing contact.
   *
   * It cannot see rows of the same file that commit creates earlier in the
   * run (they do not exist yet); in-file duplicates come from validation.
   */
  async previewDuplicates(
    items: BulkImportItem[]
  ): Promise<ServiceResult<Array<{ index: number; match: Entity | null }>>> {
    return safeExecute(
      async () => {
        const matches: Array<{ index: number; match: Entity | null }> = [];
        for (const [index, item] of items.entries()) {
          const normalized: BulkImportItem = {
            ...item,
            data: normalizeMappedContactData(item.data),
          };
          const found = await this.duplicationHelper.findDuplicate(normalized);
          matches.push({
            index,
            match: found.success && found.data ? found.data : null,
          });
        }
        return matches;
      },
      {
        service: this.serviceName,
        operation: 'previewDuplicates',
      }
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
    return safeExecute(async () => validateImportDataPure(data), {
      service: this.serviceName,
      operation: 'validateImportData',
    });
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
