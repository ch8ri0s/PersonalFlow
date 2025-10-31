/* eslint-disable max-lines-per-function, max-depth, complexity, sonarjs/cognitive-complexity */
/**
 * Bulk Import Service
 * Handles large-scale data import operations with batching, deduplication, and error handling
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { Entity, EntityType, CreateEntityOptions } from '../EntityService';
import { TransactionManager } from '../TransactionManager';
import { logger } from '../../../utils/logger';
import { DatabaseError, ValidationError } from '../../../utils/errors';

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
  private entityService: any;
  private relationshipService: any;
  private searchService: any;
  private transactionManager: TransactionManager;
  private progressCallbacks: Array<(progress: BulkImportProgress) => void> = [];

  constructor(
    db: DatabaseService,
    entityService: any,
    relationshipService: any,
    searchService: any,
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
        const {
          batch_size = 50,
          auto_deduplicate = true,
          create_relations = true,
          fail_on_error = false,
          user_id,
          source = 'bulk_import',
        } = options;

        // Support both 'data' and 'items' parameter names
        const importData = options.items || options.data;
        if (!importData || importData.length === 0) {
          throw new ValidationError('No data or items provided for bulk import', {
            operation: 'bulkImport',
          });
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
            const batchResult = await this.transactionManager.withTransaction(
              async (tx) => {
                const batchEntities: Entity[] = [];

                for (const [index, item] of batch.entries()) {
                  const globalIndex = i + index;

                  try {
                    // Validate entity type
                    if (!item.entity_type || item.entity_type === '') {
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
                      if (!item.data.first_name && !item.data.last_name && !item.data.email) {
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
                        throw new ValidationError(
                          'Company must have a name',
                          {
                            index: globalIndex,
                            operation: 'bulkImport',
                          }
                        );
                      }
                    } else if (item.entity_type === 'Tag') {
                      if (!item.data.name) {
                        throw new ValidationError(
                          'Tag must have a name',
                          {
                            index: globalIndex,
                            operation: 'bulkImport',
                          }
                        );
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
                      logger.error(
                        'Failed to create entity during bulk import',
                        {
                          index: globalIndex,
                          entityType: item.entity_type,
                          externalId: item.external_id,
                          operation: 'bulkImport',
                          error: entityResult.error,
                        }
                      );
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
              }
            );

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
              result.errors.push({
                index: i + j,
                item: batch[j],
                error: `Batch failed: ${(error as Error).message}`,
              });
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
    userId?: string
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
}
