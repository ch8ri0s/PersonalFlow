// SPDX-License-Identifier: EUPL-1.2
/**
 * Session + history + duplicate-detection handlers.
 *
 * Channels:
 *  - `bulk-import:get-history` (T141): list completed sessions.
 *  - `bulk-import:get-session` (T142): fetch one session entity.
 *  - `bulk-import:detect-duplicates` (T134): pre-check a row batch
 *    against existing contacts so the UI can warn before execute.
 *
 * Phase 2.10 split — extracted verbatim from `bulkImportHandlers.ts`.
 */

import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import { logger } from '../../../../utils/logger';
import { schemas } from '../../../validation/schemas';
import type { BulkImportHandlerServices } from '../bulk-import-services.types';

export function registerBulkImportSessionHandlers(
  factory: IPCHandlerFactory,
  services: BulkImportHandlerServices
): void {
  /**
   * T141: Get import history
   */
  factory.register({
    channel: 'bulk-import:get-history',
    schema: schemas.bulkImport.getHistory,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    requires: {
      service: () => services.bulkImportService,
      error: 'Bulk Import service not available',
    },
    handler: async (params, _event, _context, bulkImportService) => {
      const result = await bulkImportService.getImportHistory(params);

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
    requires: {
      service: () => services.entityService,
      error: 'Entity service not available',
    },
    handler: async (params, _event, _context, entityService) => {
      const result = await entityService.getEntity(params.session_id);

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Session not found');
      }

      return result;
    },
  });

  /**
   * T134: Detect duplicates in CSV data
   */
  factory.register({
    channel: 'bulk-import:detect-duplicates',
    schema: schemas.bulkImport.detectDuplicates,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    requires: {
      service: () => services.duplicateDetectionService,
      error: 'Duplicate Detection service not available',
    },
    handler: async (params, _event, _context, duplicateDetectionService) => {
      logger.debug('[bulk-import:detect-duplicates] Detecting duplicates', {
        row_count: params.rows.length,
      });

      const result = await duplicateDetectionService.batchDetectDuplicates(
        params.rows
      );

      if (!result.success) {
        throw new Error(result.error || 'Duplicate detection failed');
      }

      return result;
    },
  });
}
