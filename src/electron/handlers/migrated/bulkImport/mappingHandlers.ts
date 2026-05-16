// SPDX-License-Identifier: EUPL-1.2
/**
 * Column mapping handlers for the bulk-import workflow.
 *
 * Channels:
 *  - `bulk-import:auto-detect-mappings` (T047): infer CSV column →
 *    contact field mappings from the column names.
 *  - `bulk-import:configure-mapping` (T048): validate and persist a
 *    user-confirmed mapping set.
 *
 * Phase 2.10 split — extracted verbatim from `bulkImportHandlers.ts`.
 */

import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import { logger } from '../../../../utils/logger';
import { schemas } from '../../../validation/schemas';
import type { BulkImportHandlerServices } from '../bulk-import-services.types';

export function registerBulkImportMappingHandlers(
  factory: IPCHandlerFactory,
  services: BulkImportHandlerServices
): void {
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
}
