// SPDX-License-Identifier: EUPL-1.2
/**
 * Import execution + progress + cancellation handlers.
 *
 * Channels:
 *  - `bulk-import:execute` (T096): re-parse session CSV, transform via
 *    mappings, run the bulk-import service, return aggregate stats.
 *  - `bulk-import:get-progress` (T097): poll session entity for
 *    status / row counts.
 *  - `bulk-import:cancel-import` (Story 10.1 W3): fire the
 *    AbortController registered by execute.
 *
 * Phase 2.10 split — extracted from `bulkImportHandlers.ts`. The
 * session-CSV-parse + mapping-transform pipeline lives in
 * `bulkImportHelpers` (shared with `validationHandlers`).
 *
 * The `inflightImports` Map is module-local because cancellation only
 * makes sense within a single Electron main-process lifetime —
 * restarting the app naturally drops any pending imports. The three
 * channels share state so they live in the same file.
 */

import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import { logger } from '../../../../utils/logger';
import { schemas } from '../../../validation/schemas';
import type { BulkImportHandlerServices } from '../bulk-import-services.types';
import { applyColumnMappings, parseCsvFromSession } from './bulkImportHelpers';
import { broadcastKgChange } from '../../utils/kgChangeBroadcast';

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

export function registerBulkImportExecutionHandlers(
  factory: IPCHandlerFactory,
  services: BulkImportHandlerServices
): void {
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

      // 1. Load session + re-parse full CSV (execute is strict — no
      //    fallback filename; helper throws if missing).
      const { rows } = await parseCsvFromSession(services, params.session_id);

      // 2. Apply column mappings → contact records
      const transformedData = applyColumnMappings(rows, params.mappings);

      // 3. Transform to BulkImportItem[] format
      const items = transformedData.map((data) => ({
        entity_type: 'Contact',
        data,
        source: `csv_import_${params.session_id}`,
      }));

      // 4. Execute bulk import with cancellation wiring (W3).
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
          duplicate_handling: params.import_options.duplicate_handling,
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

      // Refresh live list views. A bulk import can create/update
      // hundreds of entities, but the renderer's UnifiedDataFacade
      // invalidates its cache per entity TYPE (not per id) — so one
      // broadcast per distinct affected type is enough. Emitting one per
      // row would clear the same cache hundreds of times and trigger a
      // refetch storm. Without any broadcast, imported contacts stay
      // invisible in the Contacts list until the user reloads.
      const affectedEntities = [
        ...(result.data?.created ?? []),
        ...(result.data?.updated ?? []),
        ...(result.data?.merged ?? []),
      ];
      const broadcastTypes = new Set<string>();
      for (const entity of affectedEntities) {
        if (broadcastTypes.has(entity.type)) continue;
        broadcastTypes.add(entity.type);
        broadcastKgChange({
          entityType: entity.type,
          operation: 'created',
          entityId: entity.id,
        });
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
}
