// SPDX-License-Identifier: EUPL-1.2
/**
 * Bulk Import IPC Handlers (Factory Pattern)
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

import * as fs from 'node:fs/promises';
import * as fsSync from 'node:fs';
import * as path from 'node:path';
import { app } from 'electron';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { logger } from '../../../utils/logger';
import type { BulkImportHandlerServices } from './bulk-import-services.types';
import { schemas } from '../../validation/schemas';

/**
 * Validates that a file path is within the user's home directory.
 * Uses realpathSync to resolve symlinks before checking (prevents symlink attacks).
 * Defence-in-depth: complements the Zod schema refine in schemas.ts.
 * Note: realpathSync throws if the file does not exist, which is a desirable fail-safe.
 */
function assertPathWithinHome(file_path: string): string {
  const resolved = fsSync.realpathSync(file_path);
  const home_path = app.getPath('home');
  if (!resolved.startsWith(home_path + path.sep) && resolved !== home_path) {
    throw new Error('File path must be within user home directory');
  }
  return resolved;
}

/**
 * Story 10.1 post-review W3: track in-flight bulk imports so the
 * `bulk-import:cancel-import` handler can abort a running import by
 * session_id. The AbortController is created when `bulk-import:execute`
 * starts and removed in its finally block regardless of outcome.
 *
 * This is module-local state rather than a service singleton because
 * cancellation only makes sense within a single Electron main-process
 * lifetime — restarting the app naturally drops any pending imports.
 */
const inflightImports = new Map<string, AbortController>();

export function registerBulkImportHandlers(
  factory: IPCHandlerFactory,
  services: BulkImportHandlerServices
): void {
  // ============================================================================
  // CSV Upload and Parsing (T026-T029)
  // ============================================================================

  /**
   * T026: Upload and parse CSV file
   */
  factory.register({
    channel: 'bulk-import:upload-csv',
    schema: schemas.bulkImport.uploadCsv,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('[bulk-import:upload-csv] Uploading CSV file', {
        file_path: params.file_path,
        file_name: params.file_name,
        has_content: !!params.file_content,
      });

      if (!services.csvParserService) {
        return {
          success: false,
          error: 'CSV Parser service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      if (!services.bulkImportService) {
        return {
          success: false,
          error: 'Bulk Import service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      // Validate file path is within home directory (defence-in-depth)
      let safe_file_path: string | undefined;
      if (params.file_path) {
        safe_file_path = assertPathWithinHome(params.file_path);
      }

      // Story 10.1 post-review C3: enforce 10MB UI-level file size
      // limit. `validateCSVFile` in csvUtils enforces a broader 50MB
      // limit as a backend guard (also used by CsvScanAdapter and
      // other consumers), but AC #1 on Story 10.1 specifies a 10MB
      // limit for the UI-driven bulk import flow specifically. Check
      // here before delegating to parser services so the error lands
      // early with a user-friendly message rather than deep in the
      // parse stack.
      const BULK_IMPORT_MAX_SIZE = 10 * 1024 * 1024; // 10MB
      let size_bytes: number | undefined;
      if (params.file_content) {
        // Base64 grows raw bytes by ~33%, so approximate the decoded
        // size. The content is not guaranteed to be base64 but the
        // string byte length is still a reasonable upper bound for
        // the size gate.
        size_bytes = Buffer.byteLength(params.file_content, 'utf8');
      } else if (safe_file_path) {
        const stat = await fs.stat(safe_file_path);
        size_bytes = stat.size;
      }
      if (size_bytes !== undefined && size_bytes > BULK_IMPORT_MAX_SIZE) {
        const mb = (size_bytes / 1024 / 1024).toFixed(2);
        throw new Error(
          `CSV file is ${mb}MB — bulk import is capped at 10MB. ` +
            `Split the file into smaller chunks or use a streaming import pipeline.`
        );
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
      } else if (safe_file_path) {
        // Parse from file path (traditional)
        parseResult = await services.csvParserService.parseCSVFile({
          file_path: safe_file_path,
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
        (safe_file_path
          ? await fs.readFile(safe_file_path, 'utf8')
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
    },
  });

  /**
   * T027: Get CSV file preview
   */
  factory.register({
    channel: 'bulk-import:get-preview',
    schema: schemas.bulkImport.getPreview,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('[bulk-import:get-preview] Getting CSV preview', {
        file_path: params.file_path,
      });

      // Validate file path is within home directory (defence-in-depth)
      const safe_preview_path = assertPathWithinHome(params.file_path);

      if (!services.csvParserService) {
        return {
          success: false,
          error: 'CSV Parser service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      const result = await services.csvParserService.generatePreview(
        safe_preview_path,
        params.max_rows || 5
      );

      if (!result.success) {
        throw new Error(result.error || 'Failed to generate preview');
      }

      return result;
    },
  });

  // ============================================================================
  // Column Mapping (T047-T048)
  // ============================================================================

  /**
   * T047: Auto-detect column mappings
   */
  factory.register({
    channel: 'bulk-import:auto-detect-mappings',
    schema: schemas.bulkImport.autoDetectMappings,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      logger.debug(
        '[bulk-import:auto-detect-mappings] Auto-detecting mappings',
        {
          column_count: params.csv_columns.length,
        }
      );

      if (!services.columnMappingService) {
        return {
          success: false,
          error: 'Column Mapping service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      const result = await services.columnMappingService.autoDetectMappings(
        params.csv_columns
      );

      if (!result.success) {
        throw new Error(result.error || 'Failed to auto-detect mappings');
      }

      return result;
    },
  });

  /**
   * T048: Save column mappings
   */
  factory.register({
    channel: 'bulk-import:configure-mapping',
    schema: schemas.bulkImport.configureMapping,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('[bulk-import:configure-mapping] Saving mappings', {
        session_id: params.session_id,
        mapping_count: params.mappings.length,
      });

      if (!services.bulkImportService) {
        return {
          success: false,
          error: 'Bulk Import service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      if (!services.columnMappingService) {
        return {
          success: false,
          error: 'Column Mapping service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      // Validate mappings
      const validationResult = services.columnMappingService.validateMappings(
        params.mappings
      );

      if (!validationResult.success || !validationResult.data) {
        throw new Error(validationResult.error || 'Invalid mappings');
      }

      if (!validationResult.data.valid) {
        throw new Error(
          `Invalid mappings: ${(validationResult.data.warnings || []).join(', ')}`
        );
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
    },
  });

  // ============================================================================
  // Data Validation (T070-T071)
  // ============================================================================

  /**
   * T070: Validate CSV data
   */
  factory.register({
    channel: 'bulk-import:validate',
    schema: schemas.bulkImport.validate,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('[bulk-import:validate] Request received', {
        session_id: params.session_id,
        has_mappings: !!params.mappings,
        mapping_count: params.mappings.length,
        check_duplicates: params.check_duplicates,
      });

      if (!services.validationService) {
        return {
          success: false,
          error: 'Validation service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      if (!services.bulkImportService) {
        return {
          success: false,
          error: 'Bulk Import service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      if (!services.csvParserService) {
        return {
          success: false,
          error: 'CSV Parser service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      if (!services.entityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      // 1. Get session to retrieve CSV content
      const sessionResult = await services.entityService.getEntity(
        params.session_id
      );
      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Session not found');
      }

      const session = sessionResult.data;
      const csvContent = session.properties?.csv_content;

      if (!csvContent) {
        throw new Error('CSV content not found in session');
      }

      // 2. Re-parse the full CSV file
      const csvContentString = String(csvContent);

      const parseResult = await services.csvParserService.parseCSVContent(
        csvContentString,
        session.properties?.filename || 'unknown.csv',
        9999999 // No preview limit - parse all rows
      );

      if (!parseResult.success || !parseResult.data) {
        throw new Error(parseResult.error || 'Failed to re-parse CSV');
      }

      const allRows = parseResult.data.preview_rows;

      // 3. Apply column mappings to transform CSV rows to contact data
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

        if (hasData) {
          transformedData.push(contactData);
        }
      }

      // 4. Validate all transformed contacts
      const result = await services.validationService.validateBatchContacts(
        transformedData,
        {
          check_duplicates: params.check_duplicates ?? true,
        }
      );

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Validation failed');
      }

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
    },
  });

  /**
   * T071: Generate error report
   */
  factory.register({
    channel: 'bulk-import:generate-error-report',
    schema: schemas.bulkImport.generateErrorReport,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('[bulk-import:generate-error-report] Generating report', {
        error_count: params.validation_result.errors?.length || 0,
      });

      if (!services.validationService) {
        return {
          success: false,
          error: 'Validation service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      // Validate output_path is within home directory (defence-in-depth)
      let safe_output_path: string | undefined;
      if (params.output_path) {
        safe_output_path = assertPathWithinHome(params.output_path);
      }

      const result = await services.validationService.generateErrorReport(
        params.validation_result,
        safe_output_path
      );

      if (!result.success) {
        throw new Error(result.error || 'Failed to generate error report');
      }

      return result;
    },
  });

  // ============================================================================
  // Import Execution (T096-T097)
  // ============================================================================

  /**
   * T096: Execute CSV import
   */
  factory.register({
    channel: 'bulk-import:execute',
    schema: schemas.bulkImport.execute,
    rateLimit: { maxRequests: 3, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('[bulk-import:execute] Executing import', {
        session_id: params.session_id,
      });

      if (!services.bulkImportService) {
        return {
          success: false,
          error: 'Bulk Import service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      if (!services.csvParserService) {
        return {
          success: false,
          error: 'CSV Parser service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      if (!services.entityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      // 1. Retrieve session entity to get stored CSV content
      const sessionResult = await services.entityService.getEntity(
        params.session_id
      );

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error(sessionResult.error || 'Session not found');
      }

      const csvContent = sessionResult.data.properties?.csv_content;
      const filename = sessionResult.data.properties?.filename;

      if (!csvContent) {
        throw new Error('CSV content not found in session');
      }

      if (typeof csvContent !== 'string') {
        throw new Error(
          `CSV content is not a string, got ${typeof csvContent}`
        );
      }

      if (!filename || typeof filename !== 'string') {
        throw new Error('Filename not found in session');
      }

      // 2. Re-parse CSV with all rows (no limit)
      const csvContentString = String(csvContent);

      const parseResult = await services.csvParserService.parseCSVContent(
        csvContentString,
        filename,
        9999999 // No preview limit - parse all rows
      );

      if (!parseResult.success || !parseResult.data) {
        throw new Error(parseResult.error || 'Failed to parse CSV');
      }

      const allRows = parseResult.data.preview_rows;

      // 3. Apply column mappings to transform CSV rows to contact data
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

        if (hasData) {
          transformedData.push(contactData);
        }
      }

      // 4. Transform to BulkImportItem[] format
      const items = transformedData.map((data) => ({
        entity_type: 'Contact',
        data,
        source: `csv_import_${params.session_id}`,
      }));

      // 5. Execute bulk import with cancellation wiring (W3).
      //    Register an AbortController keyed by session_id so the
      //    `bulk-import:cancel-import` handler can abort us between
      //    batches. The finally-block guarantees cleanup whether the
      //    import succeeds, fails, or is cancelled.
      const abortController = new AbortController();
      inflightImports.set(params.session_id, abortController);

      let result;
      try {
        result = await services.bulkImportService.bulkImport({
          items,
          batch_size: params.import_options.batch_size || 100,
          auto_deduplicate:
            params.import_options.duplicate_handling !== 'create_anyway',
          create_relations: params.import_options.create_companies,
          user_id: params.import_options.user_id,
          source: `csv_import_${params.session_id}`,
          abort_signal: abortController.signal,
        });
      } finally {
        inflightImports.delete(params.session_id);
      }

      if (!result.success) {
        throw new Error(result.error || 'Import failed');
      }

      return {
        success: true,
        data: {
          ...result.data,
          session_id: params.session_id,
        },
      };
    },
  });

  /**
   * T097: Get import progress
   */
  factory.register({
    channel: 'bulk-import:get-progress',
    schema: schemas.bulkImport.getProgress,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async (params) => {
      if (!services.entityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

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
    },
  });

  /**
   * Story 10.1 post-review W3: cancel an in-flight bulk import.
   *
   * Looks up the AbortController registered by `bulk-import:execute`
   * under the given session_id and fires `.abort()`. The import
   * pipeline checks the signal between batches and stops gracefully
   * — work already committed stays, the batch in flight completes
   * its transaction, and no further batches start.
   *
   * Returns `{ cancelled: true }` if a matching controller existed,
   * `{ cancelled: false }` if the session was not running (either
   * already completed, never started, or completed between the
   * lookup and the abort call). Either case is a successful IPC
   * response — the caller should use the final import result as
   * the source of truth for what actually happened.
   */
  factory.register({
    channel: 'bulk-import:cancel-import',
    schema: schemas.bulkImport.getProgress, // reuses session_id schema
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      const controller = inflightImports.get(params.session_id);
      if (!controller) {
        logger.info(
          '[bulk-import:cancel-import] No in-flight import for session',
          { session_id: params.session_id }
        );
        return { success: true, data: { cancelled: false } };
      }
      controller.abort();
      logger.info('[bulk-import:cancel-import] Cancellation signalled', {
        session_id: params.session_id,
      });
      return { success: true, data: { cancelled: true } };
    },
  });

  // ============================================================================
  // Import History (T141-T142)
  // ============================================================================

  /**
   * T141: Get import history
   */
  factory.register({
    channel: 'bulk-import:get-history',
    schema: schemas.bulkImport.getHistory,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      if (!services.bulkImportService) {
        return {
          success: false,
          error: 'Bulk Import service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      const result = await services.bulkImportService.getImportHistory(params);

      if (!result.success) {
        throw new Error(result.error || 'Failed to get history');
      }

      return result;
    },
  });

  /**
   * T142: Get import session details
   */
  factory.register({
    channel: 'bulk-import:get-session',
    schema: schemas.bulkImport.getSession,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      if (!services.entityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      const result = await services.entityService.getEntity(params.session_id);

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Session not found');
      }

      return result;
    },
  });

  // ============================================================================
  // Duplicate Detection (T134)
  // ============================================================================

  /**
   * T134: Detect duplicates in CSV data
   */
  factory.register({
    channel: 'bulk-import:detect-duplicates',
    schema: schemas.bulkImport.detectDuplicates,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('[bulk-import:detect-duplicates] Detecting duplicates', {
        row_count: params.rows.length,
      });

      if (!services.duplicateDetectionService) {
        return {
          success: false,
          error: 'Duplicate Detection service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      const result =
        await services.duplicateDetectionService.batchDetectDuplicates(
          params.rows
        );

      if (!result.success) {
        throw new Error(result.error || 'Duplicate detection failed');
      }

      return result;
    },
  });

  logger.info('✅ Bulk Import IPC handlers registered');
}
