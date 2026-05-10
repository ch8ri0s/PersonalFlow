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

import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import { logger } from '../../../../utils/logger';
import { schemas } from '../../../validation/schemas';
import type { BulkImportHandlerServices } from '../bulk-import-services.types';
import {
  applyColumnMappings,
  assertPathWithinHome,
  parseCsvFromSession,
} from './bulkImportHelpers';

export function registerBulkImportValidationHandlers(
  factory: IPCHandlerFactory,
  services: BulkImportHandlerServices
): void {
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

      // 1. Load session + re-parse full CSV (helper accepts a fallback
      //    filename because validate uses it only as a parser hint).
      const { rows } = await parseCsvFromSession(services, params.session_id, {
        filenameFallback: 'unknown.csv',
      });

      // 2. Apply column mappings → contact records
      const transformedData = applyColumnMappings(rows, params.mappings);

      // 3. Validate all transformed contacts
      const result = await services.validationService.validateBatchContacts(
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
}
