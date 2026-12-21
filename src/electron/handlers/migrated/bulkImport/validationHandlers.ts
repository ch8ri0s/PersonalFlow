// SPDX-License-Identifier: EUPL-1.2
/**
 * Validation + error-reporting handlers for the bulk-import workflow.
 *
 * Channels:
 *  - `bulk-import:validate` (T070): re-parse session CSV, apply
 *    column mappings, run batch contact validation, persist result.
 *  - `bulk-import:generate-error-report` (T071): export a CSV-style
 *    error report from a previously-computed validation result.
 *
 * Phase 2.10 split — extracted from `bulkImportHandlers.ts`. The
 * session-CSV-parse + mapping-transform pipeline lives in
 * `bulkImportHelpers` (shared with `executionHandlers`).
 */

import * as path from 'node:path';
import { app, dialog } from 'electron';
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import { logger } from '../../../../utils/logger';
import { schemas } from '../../../validation/schemas';
import type { BulkImportHandlerServices } from '../bulk-import-services.types';
import {
  applyColumnMappings,
  assertPathWithinHome,
  parseCsvFromSession,
  bulkImportRequirements,
} from './bulkImportHelpers';

/** Ask where to save the error report; null when the user cancels. */
async function pickErrorReportPath(): Promise<string | null> {
  const defaultPath = path.join(
    app.getPath('downloads'),
    `validation-errors-${new Date().toISOString().slice(0, 10)}.csv`
  );
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'Save Validation Error Report',
    defaultPath,
    filters: [{ name: 'CSV Files', extensions: ['csv'] }],
  });
  return canceled || !filePath ? null : filePath;
}

export function registerBulkImportValidationHandlers(
  factory: IPCHandlerFactory,
  services: BulkImportHandlerServices
): void {
  const requirements = bulkImportRequirements(services);

  const requiresValidationService = {
    service: () => services.validationService,
    error: 'Validation service not available',
  };

  /**
   * T070: Validate CSV data
   */
  factory.register({
    channel: 'bulk-import:validate',
    schema: schemas.bulkImport.validate,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    requires: [
      requiresValidationService,
      requirements.bulkImport,
      requirements.csvParser,
      requirements.entity,
    ],
    handler: async (
      params,
      _event,
      _context,
      [validationService, bulkImportService]
    ) => {
      logger.debug('[bulk-import:validate] Request received', {
        session_id: params.session_id,
        has_mappings: !!params.mappings,
        mapping_count: params.mappings.length,
        check_duplicates: params.check_duplicates,
      });

      // 1. Load session + re-parse full CSV (helper accepts a fallback
      //    filename because validate uses it only as a parser hint).
      const { rows } = await parseCsvFromSession(services, params.session_id, {
        filenameFallback: 'unknown.csv',
      });

      // 2. Apply column mappings → contact records
      const transformedData = applyColumnMappings(rows, params.mappings);

      // 3. Validate all transformed contacts
      const result = await validationService.validateBatchContacts(
        transformedData,
        {
          check_duplicates: params.check_duplicates ?? true,
        }
      );

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Validation failed');
      }

      // 4. Save validation result
      result.data.session_id = params.session_id;
      await bulkImportService.saveValidationResult(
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
    requires: requiresValidationService,
    handler: async (params, _event, _context, validationService) => {
      logger.debug('[bulk-import:generate-error-report] Generating report', {
        error_count: params.validation_result.errors?.length || 0,
      });

      // A renderer-supplied path is checked against the home directory
      // (defence-in-depth). Without one the user picks the file in a save
      // dialog — a path they chose needs no further check.
      let output_path: string;
      if (params.output_path) {
        output_path = assertPathWithinHome(params.output_path);
      } else {
        const picked = await pickErrorReportPath();
        if (!picked) {
          return {
            success: false,
            error: 'Error report cancelled by user',
            code: 'CANCELLED',
          };
        }
        output_path = picked;
      }

      const result = await validationService.generateErrorReport(
        params.validation_result,
        output_path
      );

      if (!result.success) {
        throw new Error(result.error || 'Failed to generate error report');
      }

      return result;
    },
  });
}
