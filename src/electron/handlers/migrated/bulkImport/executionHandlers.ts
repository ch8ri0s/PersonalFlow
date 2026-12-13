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
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import { schemas } from '../../../validation/schemas';
import type { BulkImportHandlerServices } from '../bulk-import-services.types';
import {
  applyColumnMappings,
  parseCsvFromSession,
  bulkImportRequirements,
} from './bulkImportHelpers';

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

/**
 * DW-1132 review: a Stop can reach main before execute's handler has run
 * (both invokes pass through the factory's async checks). It is kept here
 * and used up by the next execute of that session, which then starts
 * aborted. A Stop for a session whose run just finished is not kept, so it
 * cannot stop a later run. Entries expire after STOP_WINDOW_MS.
 */
const STOP_WINDOW_MS = 30_000;
const earlyStops = new Map<string, number>();
const finishedImports = new Map<string, number>();

function forgetExpired(entries: Map<string, number>, now: number): void {
  for (const [sessionId, at] of entries) {
    if (now - at > STOP_WINDOW_MS) entries.delete(sessionId);
  }
}

/** Registers the run's controller, already aborted after an early Stop. */
function startRun(sessionId: string): AbortController {
  const controller = new AbortController();
  inflightImports.set(sessionId, controller);
  finishedImports.delete(sessionId);
  const stoppedAt = earlyStops.get(sessionId);
  earlyStops.delete(sessionId);
  if (stoppedAt !== undefined && Date.now() - stoppedAt <= STOP_WINDOW_MS) {
    controller.abort();
  }
  return controller;
}

function endRun(sessionId: string): void {
  inflightImports.delete(sessionId);
  finishedImports.set(sessionId, Date.now());
}

export function registerBulkImportExecutionHandlers(
  factory: IPCHandlerFactory,
  services: BulkImportHandlerServices
): void {
  const requirements = bulkImportRequirements(services);

  /**
   * T096: Execute CSV import
   */
  factory.register({
    channel: 'bulk-import:execute',
    schema: schemas.bulkImport.execute,
    rateLimit: { maxRequests: 3, windowMs: 60000 },
    requires: [
      requirements.bulkImport,
      requirements.csvParser,
      requirements.entity,
    ],
    handler: async (params, _event, _context, [bulkImportService]) => {
      logger.debug('[bulk-import:execute] Executing import', {
        session_id: params.session_id,
      });

      // Register the AbortController keyed by session_id FIRST (W3,
      // DW-1132 review), so a Stop during the re-parse below already
      // reaches it; the engine checks it before the first batch. The
      // finally-block guarantees cleanup whether the import succeeds,
      // fails, or is cancelled.
      const abortController = startRun(params.session_id);

      let result;
      let items: Array<{
        entity_type: string;
        data: Record<string, unknown>;
        source: string;
      }>;
      try {
        // 1. Load session + re-parse full CSV (execute is strict — no
        //    fallback filename; helper throws if missing).
        const { rows } = await parseCsvFromSession(services, params.session_id);

        // 2. Apply column mappings → contact records, as BulkImportItem[]
        items = applyColumnMappings(rows, params.mappings).map((data) => ({
          entity_type: 'Contact',
          data,
          source: `csv_import_${params.session_id}`,
        }));

        // 3. Execute the bulk import; it stops between batches on abort.
        result = await bulkImportService.bulkImport({
          items,
          batch_size: params.import_options.batch_size || 100,
          auto_deduplicate:
            params.import_options.duplicate_handling !== 'create_anyway',
          duplicate_handling: params.import_options.duplicate_handling,
          create_relations: params.import_options.create_companies,
          user_id: params.import_options.user_id,
          source: `csv_import_${params.session_id}`,
          abort_signal: abortController.signal,
          // A row the validate step flags for its email never writes.
          refuse_invalid_email: true,
        });
      } finally {
        endRun(params.session_id);
      }

      if (!result.success) {
        throw new Error(result.error || 'Import failed');
      }

      // Live list views refresh from the entity service's own kg:change
      // (AD-28): each batch's writes are delivered after its COMMIT and the
      // adapter coalesces a tick into one broadcast per type and operation.

      // `skipped` (Story 90.1, vCard report) stays off the CSV wire shape.
      const { skipped: _skipped, ...csvResult } = result.data;
      return {
        success: true,
        data: {
          ...csvResult,
          session_id: params.session_id,
          // DW-1132: the user stopped the run before every row was
          // processed. Batches committed before the stop stay; the report
          // says so. A stop that lands after the last batch is no stop.
          cancelled:
            abortController.signal.aborted &&
            csvResult.total_processed < items.length,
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
    requires: requirements.entity,
    handler: async (params, _event, _context, entityService) => {
      const result = await entityService.getEntity(params.session_id);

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
    handler: async (
      params
    ): Promise<ServiceResult<{ cancelled: boolean; queued?: boolean }>> => {
      const controller = inflightImports.get(params.session_id);
      if (!controller) {
        const now = Date.now();
        forgetExpired(earlyStops, now);
        forgetExpired(finishedImports, now);
        logger.info(
          '[bulk-import:cancel-import] No in-flight import for session',
          { session_id: params.session_id }
        );
        if (finishedImports.has(params.session_id)) {
          return { success: true, data: { cancelled: false } };
        }
        // Not finished a moment ago: execute has not reached main yet.
        // Kept for the run that has not reached main yet: `queued` lets the
        // renderer keep showing that the stop is on its way.
        earlyStops.set(params.session_id, now);
        return { success: true, data: { cancelled: false, queued: true } };
      }
      controller.abort();
      logger.info('[bulk-import:cancel-import] Cancellation signalled', {
        session_id: params.session_id,
      });
      return { success: true, data: { cancelled: true } };
    },
  });
}
