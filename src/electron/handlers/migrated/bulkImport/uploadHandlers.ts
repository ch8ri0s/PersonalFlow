// SPDX-License-Identifier: EUPL-1.2
/**
 * CSV upload + preview handlers for the bulk-import workflow.
 *
 * Channels:
 *  - `bulk-import:upload-csv` (T026): parse file, create ImportSession.
 *  - `bulk-import:get-preview` (T027): regenerate a small preview from
 *    a path already on disk.
 *
 * Phase 2.10 split — extracted verbatim from `bulkImportHandlers.ts`.
 */

import * as fs from 'node:fs/promises';
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import { logger } from '../../../../utils/logger';
import { schemas } from '../../../validation/schemas';
import type { BulkImportHandlerServices } from '../bulk-import-services.types';
import { assertPathWithinHome } from './bulkImportHelpers';

export function registerBulkImportUploadHandlers(
  factory: IPCHandlerFactory,
  services: BulkImportHandlerServices
): void {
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
}
