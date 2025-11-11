/* eslint-disable max-lines-per-function, complexity, sonarjs/cognitive-complexity */
/**
 * Bulk Import Service
 * Handles large-scale data import operations with batching, deduplication, and error handling
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { Entity, EntityType, EntityService } from '../EntityService';
import type { RelationshipService } from '../RelationshipService';
import type { SearchService } from '../SearchService';
import { TransactionManager } from '../TransactionManager';
import { logger } from '../../../utils/logger';
import { ValidationError } from '../../../utils/errors';

// Bulk import types
export interface BulkImportItem {
  entity_type: EntityType;
  data: Record<string, any>;
  external_id?: string;
  source?: string;
}

export interface BulkImportOptions {
  data?: BulkImportItem[]; // Legacy parameter name
  items?: BulkImportItem[]; // Preferred parameter name
  batch_size?: number;
  auto_deduplicate?: boolean;
  create_relations?: boolean;
  fail_on_error?: boolean;
  user_id?: string;
  source?: string;
}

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
  // DOS Prevention: Validation limits
  private static readonly MAX_IMPORT_SIZE = 100_000; // Max items per import
  private static readonly MIN_BATCH_SIZE = 1; // Minimum batch size
  private static readonly MAX_BATCH_SIZE = 1_000; // Maximum batch size
  private static readonly DEFAULT_BATCH_SIZE = 50; // Default if not specified

  private entityService: EntityService;
  private relationshipService: RelationshipService;
  private searchService: SearchService;
  private transactionManager: TransactionManager;
  private progressCallbacks: Array<(progress: BulkImportProgress) => void> = [];

  constructor(
    db: DatabaseService,
    entityService: EntityService,
    relationshipService: RelationshipService,
    searchService: SearchService,
    transactionManager: TransactionManager
  ) {
    super('BulkImportService', db);
    this.entityService = entityService;
    this.relationshipService = relationshipService;
    this.searchService = searchService;
    this.transactionManager = transactionManager;
  }

  protected async initializeService(): Promise<void> {
    logger.info('BulkImportService initialized');
  }

  /**
   * Register a progress callback
   */
  onProgress(callback: (progress: BulkImportProgress) => void): void {
    this.progressCallbacks.push(callback);
  }

  /**
   * Remove a progress callback
   */
  removeProgressCallback(
    callback: (progress: BulkImportProgress) => void
  ): void {
    const index = this.progressCallbacks.indexOf(callback);
    if (index > -1) {
      this.progressCallbacks.splice(index, 1);
    }
  }

  /**
   * Execute bulk import with batching and progress tracking
   */
  async bulkImport(
    options: BulkImportOptions
  ): Promise<ServiceResult<BulkImportResult>> {
    const startTime = Date.now();

    return safeExecute(
      async () => {
        // Support both 'data' and 'items' parameter names
        const importData = options.items || options.data;
        if (!importData || importData.length === 0) {
          throw new ValidationError(
            'No data or items provided for bulk import',
            {
              operation: 'bulkImport',
            }
          );
        }

        // SECURITY: DOS Prevention - Validate array size
        if (importData.length > BulkImportService.MAX_IMPORT_SIZE) {
          throw new ValidationError(
            `Import size ${importData.length} exceeds maximum allowed size of ${BulkImportService.MAX_IMPORT_SIZE}`,
            {
              operation: 'bulkImport',
              importSize: importData.length,
              maxSize: BulkImportService.MAX_IMPORT_SIZE,
            }
          );
        }

        const {
          batch_size = BulkImportService.DEFAULT_BATCH_SIZE,
          auto_deduplicate = true,
          create_relations = true,
          fail_on_error = false,
          user_id,
          source = 'bulk_import',
        } = options;

        // SECURITY: DOS Prevention - Validate batch size
        if (batch_size < BulkImportService.MIN_BATCH_SIZE || batch_size > BulkImportService.MAX_BATCH_SIZE) {
          throw new ValidationError(
            `Batch size ${batch_size} must be between ${BulkImportService.MIN_BATCH_SIZE} and ${BulkImportService.MAX_BATCH_SIZE}`,
            {
              operation: 'bulkImport',
              batchSize: batch_size,
              minSize: BulkImportService.MIN_BATCH_SIZE,
              maxSize: BulkImportService.MAX_BATCH_SIZE,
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

        // Process in batches with transactions
        for (let i = 0; i < importData.length; i += batch_size) {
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
                    const duplicateResult = await this.findDuplicate(item);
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

                  // Create new entity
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
          } catch (error) {
            if (fail_on_error) {
              throw error;
            }

            // Mark entire batch as failed
            for (let j = 0; j < batch.length; j++) {
              // eslint-disable-next-line security/detect-object-injection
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

        return result;
      },
      {
        service: this.serviceName,
        operation: 'bulkImport',
      }
    );
  }

  /**
   * Find duplicate entity for deduplication
   */
  private async findDuplicate(
    item: BulkImportItem
  ): Promise<ServiceResult<Entity | null>> {
    try {
      switch (item.entity_type) {
        case 'Contact':
          return await this.findDuplicateContact(item.data);
        case 'Company':
          return await this.findDuplicateCompany(item.data);
        case 'Email':
          return await this.findDuplicateEmail(item.data);
        default:
          return { success: true, data: null };
      }
    } catch (error) {
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  }

  /**
   * Find duplicate contact
   */
  private async findDuplicateContact(
    data: Record<string, any>
  ): Promise<ServiceResult<Entity | null>> {
    // Use findDuplicates from SearchService which searches Contact entities by properties
    const duplicateResult = await this.searchService.findDuplicates({
      entity_type: 'Contact',
      properties: {
        first_name: data.first_name,
        last_name: data.last_name,
        email: data.email,
      },
      similarity_threshold: 0.7,
      max_results: 1,
    });

    if (
      duplicateResult.success &&
      duplicateResult.data &&
      duplicateResult.data.length > 0
    ) {
      // Extract entity from search result (format: { entity, similarity })
      return { success: true, data: duplicateResult.data[0].entity };
    }

    return { success: true, data: null };
  }

  /**
   * Find duplicate company
   */
  private async findDuplicateCompany(
    data: Record<string, any>
  ): Promise<ServiceResult<Entity | null>> {
    if (data.name) {
      const searchResult = await this.searchService.searchByName(
        data.name,
        'Company'
      );
      if (
        searchResult.success &&
        searchResult.data &&
        searchResult.data.length > 0
      ) {
        return { success: true, data: searchResult.data[0] };
      }
    }

    return { success: true, data: null };
  }

  /**
   * Find duplicate email
   */
  private async findDuplicateEmail(
    data: Record<string, any>
  ): Promise<ServiceResult<Entity | null>> {
    if (data.address) {
      const searchResult = await this.searchService.findByEmail(data.address);
      if (
        searchResult.success &&
        searchResult.data &&
        searchResult.data.length > 0
      ) {
        return { success: true, data: searchResult.data[0] };
      }
    }

    return { success: true, data: null };
  }

  /**
   * Create relations for an entity (simplified)
   */
  private async createEntityRelations(
    entity: Entity,
    _userId?: string
  ): Promise<ServiceResult<number>> {
    try {
      let relationsCreated = 0;

      // This is a simplified version - in practice, you'd have more complex logic
      // based on the entity type and its properties

      if (entity.type === 'Contact') {
        // Create email relations
        if (entity.properties.email) {
          // This would create or link to email entities
          relationsCreated++;
        }

        // Create company relations
        if (entity.properties.company) {
          // This would create or link to company entities
          relationsCreated++;
        }
      }

      return { success: true, data: relationsCreated };
    } catch (error) {
      return {
        success: false,
        error: (error as Error).message,
        data: 0,
      };
    }
  }

  /**
   * Notify progress callbacks
   */
  private notifyProgress(progress: BulkImportProgress): void {
    for (const callback of this.progressCallbacks) {
      try {
        callback(progress);
      } catch (error) {
        logger.error('Error in progress callback:', error as Error);
      }
    }
  }

  /**
   * Validate import data before processing
   */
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

  /**
   * Get import statistics
   */
  getImportStatistics(result: BulkImportResult): {
    success_rate: number;
    average_processing_time_per_item: number;
    total_entities_affected: number;
  } {
    const totalSuccessful =
      result.created.length + result.updated.length + result.merged.length;
    const success_rate = totalSuccessful / result.total_processed;
    const average_processing_time_per_item =
      result.processing_time_ms / result.total_processed;

    return {
      success_rate,
      average_processing_time_per_item,
      total_entities_affected: totalSuccessful,
    };
  }

  // ============================================================================
  // CSV Import Orchestration Methods (Feature: 001-csv-bulk-import)
  // ============================================================================

  /**
   * Create ImportSession entity (T025)
   */
  async createImportSession(options: {
    filename: string;
    file_size: number;
    total_rows: number;
    csv_content?: string; // Store CSV content for validation
    user_id?: string;
  }): Promise<ServiceResult<Entity>> {
    return safeExecute(
      async () => {
        const sessionId = `imp-session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

        const session = await this.entityService.createEntity('ImportSession', {
          id: sessionId,
          filename: options.filename,
          file_size: options.file_size,
          total_rows: options.total_rows,
          csv_content: options.csv_content, // Store for later validation
          status: 'pending',
          processed_rows: 0,
          successful_rows: 0,
          failed_rows: 0,
          created_at: new Date().toISOString(),
          user_id: options.user_id,
        });

        if (!session.success || !session.data) {
          throw new Error(session.error || 'Failed to create import session');
        }

        return session.data;
      },
      {
        service: this.serviceName,
        operation: 'createImportSession',
      }
    );
  }

  /**
   * Update ImportSession progress (T095)
   */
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
    return safeExecute(
      async () => {
        const updateData: Record<string, any> = { ...updates };

        if (updates.status === 'completed' || updates.status === 'failed') {
          updateData.completed_at = new Date().toISOString();
        }

        const result = await this.entityService.updateEntity(sessionId, updateData);
        if (!result.success) {
          throw new Error(result.error || 'Failed to update session progress');
        }
      },
      {
        service: this.serviceName,
        operation: 'updateSessionProgress',
      }
    );
  }

  /**
   * Get import history for user (T139)
   */
  async getImportHistory(options: {
    user_id?: string;
    limit?: number;
    offset?: number;
    status?: string;
  }): Promise<ServiceResult<{
    sessions: Entity[];
    total: number;
  }>> {
    return safeExecute(
      async () => {
        const filters: Record<string, any> = {
          type: 'ImportSession',
        };

        if (options.user_id) {
          filters.user_id = options.user_id;
        }

        if (options.status) {
          filters.status = options.status;
        }

        const sessions = await this.entityService.findEntities(filters, {
          limit: options.limit || 50,
          offset: options.offset || 0,
          order_by: 'created_at',
          order_dir: 'DESC',
        });

        if (!sessions.success || !sessions.data) {
          throw new Error(sessions.error || 'Failed to fetch import history');
        }

        return {
          sessions: sessions.data,
          total: sessions.data.length,
        };
      },
      {
        service: this.serviceName,
        operation: 'getImportHistory',
      }
    );
  }

  /**
   * Save ValidationResult entity (T069)
   */
  async saveValidationResult(
    sessionId: string,
    validationResult: any
  ): Promise<ServiceResult<Entity>> {
    return safeExecute(
      async () => {
        const result = await this.entityService.createEntity('ValidationResult', {
          session_id: sessionId,
          valid_count: validationResult.valid_count,
          error_count: validationResult.error_count,
          duplicate_count: validationResult.duplicate_count,
          validated_at: validationResult.validated_at,
        });

        if (!result.success || !result.data) {
          throw new Error(result.error || 'Failed to save validation result');
        }

        // Save validation errors
        for (const error of validationResult.errors) {
          await this.entityService.createEntity('ValidationError', {
            session_id: sessionId,
            row_number: error.row_number,
            field_name: error.field_name,
            error_type: error.error_type,
            error_message: error.error_message,
          });
        }

        return result.data;
      },
      {
        service: this.serviceName,
        operation: 'saveValidationResult',
      }
    );
  }

  /**
   * Save ColumnMapping entities (T046)
   */
  async saveColumnMappings(
    sessionId: string,
    mappings: any[]
  ): Promise<ServiceResult<Entity[]>> {
    return safeExecute(
      async () => {
        const savedMappings: Entity[] = [];

        for (const mapping of mappings) {
          const result = await this.entityService.createEntity('ColumnMapping', {
            session_id: sessionId,
            csv_column_name: mapping.csv_column_name,
            csv_column_index: mapping.csv_column_index,
            mapped_to_field: mapping.mapped_to_field,
            confidence: mapping.confidence,
            manually_adjusted: mapping.manually_adjusted,
            skip_column: mapping.skip_column,
          });

          if (result.success && result.data) {
            savedMappings.push(result.data);
          }
        }

        return savedMappings;
      },
      {
        service: this.serviceName,
        operation: 'saveColumnMappings',
      }
    );
  }

  /**
   * Main CSV import orchestration method (T093)
   *
   * Coordinates the full CSV import workflow:
   * 1. Parse CSV file
   * 2. Transform rows using column mappings
   * 3. Call existing bulkImport() with transformed data
   * 4. Update ImportSession with progress
   */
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
  }): Promise<ServiceResult<any>> {
    return safeExecute(
      async () => {
        const { sessionId, filePath, mappings, importOptions, csvParser } = options;

        // Update session status to processing
        await this.updateSessionProgress(sessionId, {
          status: 'processing',
        });

        // 1. Parse CSV file
        const parseResult = await csvParser.parseCSVFile({
          file_path: filePath,
          detect_encoding: true,
          detect_delimiter: true,
        });

        if (!parseResult.success || !parseResult.data) {
          await this.updateSessionProgress(sessionId, {
            status: 'failed',
            error_message: parseResult.error || 'Failed to parse CSV',
          });
          throw new Error(parseResult.error || 'Failed to parse CSV');
        }

        // Get all rows (not just preview)
        const Papa = await import('papaparse');
        const fs = await import('fs');
        const fileContent = fs.readFileSync(filePath, 'utf8');
        const fullParseResult = Papa.parse<Record<string, string>>(fileContent, {
          header: true,
          delimiter: parseResult.data.detected_delimiter,
          skipEmptyLines: true,
          dynamicTyping: false,
          transformHeader: (header: string) => header.trim(),
          transform: (value: string) => value.trim(),
        });

        // 2. Transform CSV rows to ContactImportData using mappings
        const transformedData: any[] = [];
        const mappingMap = new Map(
          mappings.map((m) => [m.csv_column_name, m.mapped_to_field])
        );

        for (const row of fullParseResult.data) {
          const contactData: any = {};

          for (const [csvColumn, value] of Object.entries(row)) {
            const mappedField = mappingMap.get(csvColumn);
            if (mappedField && value) {
              contactData[mappedField] = value;
            }
          }

          if (Object.keys(contactData).length > 0) {
            transformedData.push(contactData);
          }
        }

        // 3. Transform to BulkImportItem[] format
        const items: BulkImportItem[] = transformedData.map((data) => ({
          entity_type: 'Contact',
          data,
          source: `csv_import_${sessionId}`,
        }));

        // 4. Call existing bulkImport() method
        const bulkResult = await this.bulkImport({
          items,
          batch_size: 100, // CSV-specific batch size
          auto_deduplicate: importOptions.duplicate_handling !== 'create_anyway',
          create_relations: importOptions.create_companies,
          user_id: importOptions.user_id,
          source: `csv_import_${sessionId}`,
        });

        if (!bulkResult.success || !bulkResult.data) {
          await this.updateSessionProgress(sessionId, {
            status: 'failed',
            error_message: bulkResult.error || 'Import failed',
          });
          throw new Error(bulkResult.error || 'Import failed');
        }

        // 5. Update ImportSession with final results
        await this.updateSessionProgress(sessionId, {
          status: 'completed',
          processed_rows: bulkResult.data.total_processed,
          successful_rows:
            bulkResult.data.created.length +
            bulkResult.data.updated.length +
            bulkResult.data.merged.length,
          failed_rows: bulkResult.data.errors.length,
        });

        return {
          session_id: sessionId,
          total_processed: bulkResult.data.total_processed,
          created: bulkResult.data.created.length,
          updated: bulkResult.data.updated.length,
          merged: bulkResult.data.merged.length,
          errors: bulkResult.data.errors.length,
          processing_time_ms: bulkResult.data.processing_time_ms,
        };
      },
      {
        service: this.serviceName,
        operation: 'importFromCSV',
      }
    );
  }
}
