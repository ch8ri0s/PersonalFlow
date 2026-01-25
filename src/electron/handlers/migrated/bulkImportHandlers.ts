/**
 * Bulk Import IPC Handlers
 *
 * Handles CSV import workflow operations including:
 * - File upload and parsing
 * - Column mapping
 * - Data validation
 * - Import execution
 * - Import history
 *
 * Feature: 001-csv-bulk-import
 */

import { ipcMain } from 'electron';
import * as fs from 'node:fs/promises';
import { logger } from '../../../utils/logger';
import type { Services } from '../../../types/serviceManager';

export function registerBulkImportHandlers(services: Services): void {
  // ============================================================================
  // CSV Upload and Parsing (T026-T029)
  // ============================================================================

  /**
   * T026: Upload and parse CSV file
   */
  ipcMain.handle('bulk-import:upload-csv', async (_event, params: any) => {
    try {
      logger.debug('[bulk-import:upload-csv] Uploading CSV file', {
        file_path: params.file_path,
        file_name: params.file_name,
        has_content: !!params.file_content,
      });

      if (!services.csvParserService) {
        throw new Error('CSV Parser service not available');
      }

      if (!services.bulkImportService) {
        throw new Error('Bulk Import service not available');
      }

      // 1. Parse CSV - either from file path or content
      let parseResult;
      if (params.file_content && params.file_name) {
        // Parse from content (browser File API)
        parseResult = await services.csvParserService.parseCSVContent(
          params.file_content,
          params.file_name,
          params.max_preview_rows || 5
        );
      } else if (params.file_path) {
        // Parse from file path (traditional)
        parseResult = await services.csvParserService.parseCSVFile({
          file_path: params.file_path,
          max_preview_rows: params.max_preview_rows || 5,
          detect_encoding: true,
          detect_delimiter: true,
        });
      } else {
        throw new Error(
          'Either file_content + file_name or file_path must be provided'
        );
      }

      if (!parseResult.success || !parseResult.data) {
        throw new Error(parseResult.error || 'Failed to parse CSV file');
      }

      // 2. Create ImportSession (store CSV content for later validation)
      const csvContentForSession =
        params.file_content ??
        (params.file_path
          ? await fs.readFile(params.file_path, 'utf8')
          : undefined);

      const sessionResult =
        await services.bulkImportService.createImportSession({
          filename: parseResult.data.filename,
          file_size: parseResult.data.file_size,
          total_rows: parseResult.data.total_rows,
          csv_content: csvContentForSession,
        });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error(
          sessionResult.error || 'Failed to create import session'
        );
      }

      return {
        success: true,
        data: {
          session_id: sessionResult.data.id,
          parse_result: parseResult.data,
        },
      };
    } catch (error) {
      logger.error('[bulk-import:upload-csv] Error:', error as any);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  });

  /**
   * T027: Get CSV file preview
   */
  ipcMain.handle('bulk-import:get-preview', async (_event, params: any) => {
    try {
      logger.debug('[bulk-import:get-preview] Getting CSV preview', {
        file_path: params.file_path,
      });

      if (!services.csvParserService) {
        throw new Error('CSV Parser service not available');
      }

      const result = await services.csvParserService.generatePreview(
        params.file_path,
        params.max_rows || 5
      );

      if (!result.success) {
        throw new Error(result.error || 'Failed to generate preview');
      }

      return result;
    } catch (error) {
      logger.error('[bulk-import:get-preview] Error:', error as any);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  });

  // ============================================================================
  // Column Mapping (T047-T048)
  // ============================================================================

  /**
   * T047: Auto-detect column mappings
   */
  ipcMain.handle(
    'bulk-import:auto-detect-mappings',
    async (_event, params: any) => {
      try {
        logger.debug(
          '[bulk-import:auto-detect-mappings] Auto-detecting mappings',
          {
            column_count: params.csv_columns.length,
          }
        );

        if (!services.columnMappingService) {
          throw new Error('Column Mapping service not available');
        }

        const result = await services.columnMappingService.autoDetectMappings(
          params.csv_columns
        );

        if (!result.success) {
          throw new Error(result.error || 'Failed to auto-detect mappings');
        }

        return result;
      } catch (error) {
        logger.error('[bulk-import:auto-detect-mappings] Error:', error as any);
        return {
          success: false,
          error: (error as Error).message,
        };
      }
    }
  );

  /**
   * T048: Save column mappings
   */
  ipcMain.handle(
    'bulk-import:configure-mapping',
    async (_event, params: any) => {
      try {
        logger.debug('[bulk-import:configure-mapping] Saving mappings', {
          session_id: params.session_id,
          mapping_count: params.mappings.length,
        });

        if (!services.bulkImportService) {
          throw new Error('Bulk Import service not available');
        }

        if (!services.columnMappingService) {
          throw new Error('Column Mapping service not available');
        }

        // Validate mappings
        const validationResult = services.columnMappingService.validateMappings(
          params.mappings
        );

        if (!validationResult.success || !validationResult.data) {
          throw new Error(validationResult.error || 'Invalid mappings');
        }

        if (!validationResult.data.valid) {
          return {
            success: false,
            error: 'Invalid mappings',
            data: {
              warnings: validationResult.data.warnings,
            },
          };
        }

        // Save mappings
        const saveResult = await services.bulkImportService.saveColumnMappings(
          params.session_id,
          params.mappings
        );

        if (!saveResult.success) {
          throw new Error(saveResult.error || 'Failed to save mappings');
        }

        return {
          success: true,
          data: {
            saved_count: params.mappings.length,
            warnings: validationResult.data.warnings,
          },
        };
      } catch (error) {
        logger.error('[bulk-import:configure-mapping] Error:', error as any);
        return {
          success: false,
          error: (error as Error).message,
        };
      }
    }
  );

  // ============================================================================
  // Data Validation (T070-T071)
  // ============================================================================

  /**
   * T070: Validate CSV data
   */
  ipcMain.handle('bulk-import:validate', async (_event, params: any) => {
    try {
      logger.debug('[bulk-import:validate] Request received', {
        session_id: params?.session_id,
        has_mappings: !!params?.mappings,
        mapping_count: params?.mappings?.length,
        check_duplicates: params?.check_duplicates,
      });

      // Validate parameters
      if (!params?.session_id) {
        throw new Error('Session ID is required');
      }

      if (!params?.mappings || !Array.isArray(params.mappings)) {
        throw new Error('Mappings array is required');
      }

      if (!services.validationService) {
        throw new Error('Validation service not available');
      }

      if (!services.bulkImportService) {
        throw new Error('Bulk Import service not available');
      }

      if (!services.csvParserService) {
        throw new Error('CSV Parser service not available');
      }

      if (!services.entityService) {
        throw new Error('Entity service not available');
      }

      // 1. Get session to retrieve CSV content
      logger.debug('[bulk-import:validate] Retrieving session', {
        session_id: params.session_id,
      });

      const sessionResult = await services.entityService.getEntity(
        params.session_id
      );
      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Session not found');
      }

      const session = sessionResult.data;
      const csvContent = session.properties?.csv_content;

      logger.debug('[bulk-import:validate] Session retrieved', {
        has_csv_content: !!csvContent,
        filename: session.properties?.filename,
      });

      if (!csvContent) {
        throw new Error('CSV content not found in session');
      }

      // 2. Re-parse the full CSV file
      logger.debug('[bulk-import:validate] Parsing CSV content');

      // Ensure csvContent is actually a string (type coercion as safety measure)
      const csvContentString = String(csvContent);

      const parseResult = await services.csvParserService.parseCSVContent(
        csvContentString,
        session.properties?.filename || 'unknown.csv',
        9999999 // No preview limit - parse all rows
      );

      if (!parseResult.success || !parseResult.data) {
        throw new Error(parseResult.error || 'Failed to re-parse CSV');
      }

      const allRows = parseResult.data.preview_rows; // Actually contains all rows since no limit

      logger.debug('[bulk-import:validate] CSV parsed', {
        total_rows: allRows.length,
      });

      // 3. Apply column mappings to transform CSV rows to contact data
      logger.debug('[bulk-import:validate] Applying mappings', {
        mapping_count: params.mappings.length,
      });

      const transformedData: any[] = [];
      for (const row of allRows) {
        const contactData: any = {};
        let hasData = false;

        for (const mapping of params.mappings) {
          if (mapping.mapped_to_field && row[mapping.csv_column_name]) {
            contactData[mapping.mapped_to_field] = row[mapping.csv_column_name];
            hasData = true;
          }
        }

        // Only include rows that have at least one mapped field with data
        if (hasData) {
          transformedData.push(contactData);
        }
      }

      logger.debug('[bulk-import:validate] Transformed data', {
        total_csv_rows: allRows.length,
        transformed_rows: transformedData.length,
      });

      // 4. Validate all transformed contacts
      logger.debug('[bulk-import:validate] Validating contacts');

      const result = await services.validationService.validateBatchContacts(
        transformedData,
        {
          check_duplicates: params.check_duplicates ?? true,
        }
      );

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Validation failed');
      }

      logger.debug('[bulk-import:validate] Validation complete', {
        valid_count: result.data.valid_count,
        error_count: result.data.error_count,
      });

      // 5. Save validation result
      result.data.session_id = params.session_id;
      await services.bulkImportService.saveValidationResult(
        params.session_id,
        result.data
      );

      return {
        success: true,
        data: result.data,
      };
    } catch (error) {
      logger.error('[bulk-import:validate] Error:', error as any);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  });

  /**
   * T071: Generate error report
   */
  ipcMain.handle(
    'bulk-import:generate-error-report',
    async (_event, params: any) => {
      try {
        logger.debug('[bulk-import:generate-error-report] Generating report', {
          error_count: params.validation_result.errors?.length || 0,
        });

        if (!services.validationService) {
          throw new Error('Validation service not available');
        }

        const result = await services.validationService.generateErrorReport(
          params.validation_result,
          params.output_path
        );

        if (!result.success) {
          throw new Error(result.error || 'Failed to generate error report');
        }

        return result;
      } catch (error) {
        logger.error(
          '[bulk-import:generate-error-report] Error:',
          error as any
        );
        return {
          success: false,
          error: (error as Error).message,
        };
      }
    }
  );

  // ============================================================================
  // Import Execution (T096-T097)
  // ============================================================================

  /**
   * T096: Execute CSV import
   */
  ipcMain.handle('bulk-import:execute', async (_event, params: any) => {
    try {
      logger.debug('[bulk-import:execute] Executing import', {
        session_id: params.session_id,
      });

      if (!services.bulkImportService) {
        throw new Error('Bulk Import service not available');
      }

      if (!services.csvParserService) {
        throw new Error('CSV Parser service not available');
      }

      if (!services.entityService) {
        throw new Error('Entity service not available');
      }

      // 1. Retrieve session entity to get stored CSV content
      logger.debug('[bulk-import:execute] Retrieving session entity');

      const sessionResult = await services.entityService.getEntity(
        params.session_id
      );

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error(sessionResult.error || 'Session not found');
      }

      const csvContent = sessionResult.data.properties?.csv_content;
      const filename = sessionResult.data.properties?.filename;

      logger.debug('[bulk-import:execute] Session properties retrieved', {
        has_csv_content: !!csvContent,
        csv_content_type: typeof csvContent,
        csv_content_is_string: typeof csvContent === 'string',
        csv_content_preview:
          typeof csvContent === 'string'
            ? csvContent.substring(0, 100)
            : 'NOT A STRING',
        filename,
        filename_type: typeof filename,
      });

      if (!csvContent) {
        throw new Error('CSV content not found in session');
      }

      if (typeof csvContent !== 'string') {
        throw new Error(
          `CSV content is not a string, got ${typeof csvContent}. Content: ${JSON.stringify(csvContent).substring(0, 200)}`
        );
      }

      if (!filename || typeof filename !== 'string') {
        throw new Error('Filename not found in session');
      }

      logger.debug('[bulk-import:execute] CSV content validated', {
        content_length: csvContent.length,
        filename,
      });

      // 2. Re-parse CSV with all rows (no limit)
      logger.debug('[bulk-import:execute] Re-parsing CSV with all rows');

      // Ensure csvContent is actually a string (type coercion as safety measure)
      const csvContentString = String(csvContent);

      logger.debug('[bulk-import:execute] CSV content converted to string', {
        original_type: typeof csvContent,
        converted_type: typeof csvContentString,
        content_length: csvContentString.length,
      });

      const parseResult = await services.csvParserService.parseCSVContent(
        csvContentString,
        filename,
        9999999 // No preview limit - parse all rows
      );

      if (!parseResult.success || !parseResult.data) {
        throw new Error(parseResult.error || 'Failed to parse CSV');
      }

      const allRows = parseResult.data.preview_rows; // Actually contains all rows since no limit

      logger.debug('[bulk-import:execute] CSV parsed', {
        total_rows: allRows.length,
      });

      // 3. Apply column mappings to transform CSV rows to contact data
      logger.debug('[bulk-import:execute] Applying mappings', {
        mapping_count: params.mappings.length,
      });

      const transformedData: any[] = [];
      for (const row of allRows) {
        const contactData: any = {};
        let hasData = false;

        for (const mapping of params.mappings) {
          if (mapping.mapped_to_field && row[mapping.csv_column_name]) {
            contactData[mapping.mapped_to_field] = row[mapping.csv_column_name];
            hasData = true;
          }
        }

        // Only include rows that have at least one mapped field with data
        if (hasData) {
          transformedData.push(contactData);
        }
      }

      logger.debug('[bulk-import:execute] Transformed data', {
        total_csv_rows: allRows.length,
        transformed_rows: transformedData.length,
      });

      // 4. Transform to BulkImportItem[] format
      const items = transformedData.map((data) => ({
        entity_type: 'Contact',
        data,
        source: `csv_import_${params.session_id}`,
      }));

      // 5. Execute bulk import
      logger.debug('[bulk-import:execute] Starting bulk import', {
        item_count: items.length,
      });

      const result = await services.bulkImportService.bulkImport({
        items,
        batch_size: params.import_options.batch_size || 100,
        auto_deduplicate:
          params.import_options.duplicate_handling !== 'create_anyway',
        create_relations: params.import_options.create_companies,
        user_id: params.import_options.user_id,
        source: `csv_import_${params.session_id}`,
      });

      if (!result.success) {
        throw new Error(result.error || 'Import failed');
      }

      logger.debug('[bulk-import:execute] Import complete', {
        total_processed: result.data?.total_processed,
        successful: result.data?.successful,
        failed: result.data?.failed,
      });

      // 6. Return result with session_id
      return {
        success: true,
        data: {
          ...result.data,
          session_id: params.session_id,
        },
      };
    } catch (error) {
      logger.error('[bulk-import:execute] Error:', error as any);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  });

  /**
   * T097: Get import progress
   */
  ipcMain.handle('bulk-import:get-progress', async (_event, params: any) => {
    try {
      logger.debug('[bulk-import:get-progress] Getting progress', {
        session_id: params.session_id,
      });

      if (!services.entityService) {
        throw new Error('Entity service not available');
      }

      // Get ImportSession entity
      const result = await services.entityService.getEntity(params.session_id);

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Session not found');
      }

      return {
        success: true,
        data: {
          status: result.data.properties?.status,
          total_rows: result.data.properties?.total_rows,
          processed_rows: result.data.properties?.processed_rows,
          successful_rows: result.data.properties?.successful_rows,
          failed_rows: result.data.properties?.failed_rows,
        },
      };
    } catch (error) {
      logger.error('[bulk-import:get-progress] Error:', error as any);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  });

  // ============================================================================
  // Import History (T141-T142)
  // ============================================================================

  /**
   * T141: Get import history
   */
  ipcMain.handle('bulk-import:get-history', async (_event, params: any) => {
    try {
      logger.debug('[bulk-import:get-history] Getting history', params);

      if (!services.bulkImportService) {
        throw new Error('Bulk Import service not available');
      }

      const result = await services.bulkImportService.getImportHistory(params);

      if (!result.success) {
        throw new Error(result.error || 'Failed to get history');
      }

      return result;
    } catch (error) {
      logger.error('[bulk-import:get-history] Error:', error as any);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  });

  /**
   * T142: Get import session details
   */
  ipcMain.handle('bulk-import:get-session', async (_event, params: any) => {
    try {
      logger.debug('[bulk-import:get-session] Getting session', {
        session_id: params.session_id,
      });

      if (!services.entityService) {
        throw new Error('Entity service not available');
      }

      const result = await services.entityService.getEntity(params.session_id);

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Session not found');
      }

      return result;
    } catch (error) {
      logger.error('[bulk-import:get-session] Error:', error as any);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  });

  // ============================================================================
  // Duplicate Detection (T134)
  // ============================================================================

  /**
   * T134: Detect duplicates in CSV data
   */
  ipcMain.handle(
    'bulk-import:detect-duplicates',
    async (_event, params: any) => {
      try {
        logger.debug('[bulk-import:detect-duplicates] Detecting duplicates', {
          row_count: params.rows.length,
        });

        if (!services.duplicateDetectionService) {
          throw new Error('Duplicate Detection service not available');
        }

        const result =
          await services.duplicateDetectionService.batchDetectDuplicates(
            params.rows
          );

        if (!result.success) {
          throw new Error(result.error || 'Duplicate detection failed');
        }

        return result;
      } catch (error) {
        logger.error('[bulk-import:detect-duplicates] Error:', error as any);
        return {
          success: false,
          error: (error as Error).message,
        };
      }
    }
  );

  logger.info('✅ Bulk Import IPC handlers registered');
}
