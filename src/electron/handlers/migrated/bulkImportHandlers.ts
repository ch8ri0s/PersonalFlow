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
        throw new Error('Either file_content + file_name or file_path must be provided');
      }

      if (!parseResult.success || !parseResult.data) {
        throw new Error(parseResult.error || 'Failed to parse CSV file');
      }

      // 2. Create ImportSession
      const sessionResult = await services.bulkImportService.createImportSession({
        filename: parseResult.data.filename,
        file_size: parseResult.data.file_size,
        total_rows: parseResult.data.total_rows,
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error(sessionResult.error || 'Failed to create import session');
      }

      return {
        success: true,
        data: {
          session_id: sessionResult.data.id,
          parse_result: parseResult.data,
        },
      };
    } catch (error) {
      logger.error('[bulk-import:upload-csv] Error:', error);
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
      logger.error('[bulk-import:get-preview] Error:', error);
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
  ipcMain.handle('bulk-import:auto-detect-mappings', async (_event, params: any) => {
    try {
      logger.debug('[bulk-import:auto-detect-mappings] Auto-detecting mappings', {
        column_count: params.csv_columns.length,
      });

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
      logger.error('[bulk-import:auto-detect-mappings] Error:', error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  });

  /**
   * T048: Save column mappings
   */
  ipcMain.handle('bulk-import:configure-mapping', async (_event, params: any) => {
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
      logger.error('[bulk-import:configure-mapping] Error:', error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  });

  // ============================================================================
  // Data Validation (T070-T071)
  // ============================================================================

  /**
   * T070: Validate CSV data
   */
  ipcMain.handle('bulk-import:validate', async (_event, params: any) => {
    try {
      logger.debug('[bulk-import:validate] Validating data', {
        session_id: params.session_id,
        row_count: params.rows.length,
      });

      if (!services.validationService) {
        throw new Error('Validation service not available');
      }

      if (!services.bulkImportService) {
        throw new Error('Bulk Import service not available');
      }

      // Validate batch
      const result = await services.validationService.validateBatchContacts(
        params.rows,
        {
          check_duplicates: params.check_duplicates || true,
        }
      );

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Validation failed');
      }

      // Save validation result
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
      logger.error('[bulk-import:validate] Error:', error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  });

  /**
   * T071: Generate error report
   */
  ipcMain.handle('bulk-import:generate-error-report', async (_event, params: any) => {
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
      logger.error('[bulk-import:generate-error-report] Error:', error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  });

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

      const result = await services.bulkImportService.importFromCSV({
        sessionId: params.session_id,
        filePath: params.file_path,
        mappings: params.mappings,
        importOptions: params.import_options,
        csvParser: services.csvParserService,
      });

      if (!result.success) {
        throw new Error(result.error || 'Import failed');
      }

      return result;
    } catch (error) {
      logger.error('[bulk-import:execute] Error:', error);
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
      logger.error('[bulk-import:get-progress] Error:', error);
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
      logger.error('[bulk-import:get-history] Error:', error);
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
      logger.error('[bulk-import:get-session] Error:', error);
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
  ipcMain.handle('bulk-import:detect-duplicates', async (_event, params: any) => {
    try {
      logger.debug('[bulk-import:detect-duplicates] Detecting duplicates', {
        row_count: params.rows.length,
      });

      if (!services.duplicateDetectionService) {
        throw new Error('Duplicate Detection service not available');
      }

      const result = await services.duplicateDetectionService.batchDetectDuplicates(
        params.rows
      );

      if (!result.success) {
        throw new Error(result.error || 'Duplicate detection failed');
      }

      return result;
    } catch (error) {
      logger.error('[bulk-import:detect-duplicates] Error:', error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  });

  logger.info('✅ Bulk Import IPC handlers registered');
}
