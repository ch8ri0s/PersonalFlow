// SPDX-License-Identifier: EUPL-1.2
/**
 * Bulk Import CSV Helper
 * Handles CSV-specific import operations
 */

import { safeExecute } from '../../../../utils/modernErrorHandling';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { Entity } from '../../EntityService.types';
import { toKgImportField } from '../../../../types/bulkImport';
import type { BulkImportItem, BulkImportOptions } from './types';
import type { BulkImportResult } from '../bulkImport/BulkImportTypes';

export interface CSVImportSummary {
  session_id: string;
  total_processed: number;
  created: number;
  updated: number;
  merged: number;
  errors: number;
  processing_time_ms: number;
}

export class BulkImportCSV {
  constructor(
    private readonly serviceName: string,
    private readonly entityService: any,
    private readonly bulkImportFn: (
      options: BulkImportOptions
    ) => Promise<ServiceResult<BulkImportResult>>
  ) {}

  /**
   * Create ImportSession entity (T025)
   */
  async createImportSession(options: {
    filename: string;
    file_size: number;
    total_rows: number;
    csv_content?: string;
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
          csv_content: options.csv_content,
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

        const result = await this.entityService.updateEntity(
          sessionId,
          updateData
        );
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
    limit?: number;
    offset?: number;
    status?: string;
  }): Promise<
    ServiceResult<{
      sessions: Entity[];
      total: number;
    }>
  > {
    return safeExecute(
      async () => {
        // EntityQueryFilter shape. `status` is a session property: as a
        // top-level key it was not a filter field and was silently ignored.
        // (Not typed EntityQueryFilter: 'ImportSession' is outside EntityType.)
        const filters: Record<string, unknown> = {
          type: 'ImportSession',
          ...(options.status ? { properties: { status: options.status } } : {}),
        };

        // NOTE: was `findEntities` — a method that has never existed on the
        // EntityService facade, so get-history threw INTERNAL_ERROR since
        // the day it shipped (caught 2026-08-08 by the import e2e).
        const sessions = await this.entityService.searchEntities(filters, {
          limit: options.limit || 50,
          offset: options.offset || 0,
          order_by: 'created_at',
          order_direction: 'DESC',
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
        const result = await this.entityService.createEntity(
          'ValidationResult',
          {
            session_id: sessionId,
            valid_count: validationResult.valid_count,
            error_count: validationResult.error_count,
            duplicate_count: validationResult.duplicate_count,
            validated_at: validationResult.validated_at,
          }
        );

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
          const result = await this.entityService.createEntity(
            'ColumnMapping',
            {
              session_id: sessionId,
              csv_column_name: mapping.csv_column_name,
              csv_column_index: mapping.csv_column_index,
              mapped_to_field: mapping.mapped_to_field,
              confidence: mapping.confidence,
              manually_adjusted: mapping.manually_adjusted,
              skip_column: mapping.skip_column,
            }
          );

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
   * Coordinates the full CSV import workflow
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
  }): Promise<ServiceResult<CSVImportSummary>> {
    return safeExecute(
      async () => {
        const { sessionId, filePath, mappings, importOptions, csvParser } =
          options;

        await this.updateSessionProgress(sessionId, {
          status: 'processing',
        });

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

        const Papa = await import('papaparse');
        const fs = await import('node:fs');
        const fileContent = fs.readFileSync(filePath, 'utf8');
        const fullParseResult = Papa.parse<Record<string, string>>(
          fileContent,
          {
            header: true,
            delimiter: parseResult.data.detected_delimiter,
            skipEmptyLines: true,
            dynamicTyping: false,
            transformHeader: (header: string) => header.trim(),
            transform: (value: string) => value.trim(),
          }
        );

        const transformedData = this.transformCSVRows(
          fullParseResult.data,
          mappings
        );
        const items: BulkImportItem[] = transformedData.map((data) => ({
          entity_type: 'Contact',
          data,
          source: `csv_import_${sessionId}`,
        }));

        const bulkResult = await this.bulkImportFn({
          items,
          batch_size: 100,
          auto_deduplicate:
            importOptions.duplicate_handling !== 'create_anyway',
          duplicate_handling:
            importOptions.duplicate_handling === 'skip' ||
            importOptions.duplicate_handling === 'update' ||
            importOptions.duplicate_handling === 'create_anyway'
              ? importOptions.duplicate_handling
              : undefined,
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

  /**
   * Transform CSV rows using column mappings
   */
  private transformCSVRows(
    rows: Record<string, string>[],
    mappings: any[]
  ): any[] {
    const transformedData: any[] = [];
    const mappingMap = new Map(
      mappings.map((m) => [m.csv_column_name, m.mapped_to_field])
    );

    for (const row of rows) {
      const contactData: any = {};

      for (const csvColumn of Object.keys(row)) {
        const mappedField = mappingMap.get(csvColumn);
        const value = row[csvColumn];
        if (mappedField && value) {
          contactData[toKgImportField(mappedField)] = value;
        }
      }

      if (Object.keys(contactData).length > 0) {
        transformedData.push(contactData);
      }
    }

    return transformedData;
  }
}
