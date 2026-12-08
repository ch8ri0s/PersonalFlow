// SPDX-License-Identifier: EUPL-1.2
/**
 * Bulk Import IPC Handlers (Factory Pattern) — orchestrator.
 *
 * The 12 bulk-import channels are decomposed across five sub-handler
 * files under `./bulkImport/` (Phase 2.10 split, mirroring the
 * `./contact/` precedent):
 *
 *  - `bulkImport/uploadHandlers`     — upload-csv / get-preview
 *  - `bulkImport/mappingHandlers`    — auto-detect / configure-mapping
 *  - `bulkImport/validationHandlers` — validate / generate-error-report
 *  - `bulkImport/executionHandlers`  — execute / get-progress / cancel
 *  - `bulkImport/vcardHandlers`      — import-vcard (Story 90.1)
 *  - `bulkImport/sessionHandlers`    — get-history / get-session /
 *                                       detect-duplicates
 *
 * Shared helpers (`assertPathWithinHome`) live in
 * `bulkImport/bulkImportHelpers`. The `inflightImports` Map for
 * cancellation lives inside `executionHandlers` because the three
 * channels that touch it (execute, get-progress, cancel-import) all
 * live there.
 *
 * Public entrypoint preserved: existing call sites (`registerHandlers`,
 * tests) keep importing `registerBulkImportHandlers` from this path.
 *
 * Feature: 001-csv-bulk-import
 */

import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { logger } from '../../../utils/logger';
import type { BulkImportHandlerServices } from './bulk-import-services.types';
import { registerBulkImportUploadHandlers } from './bulkImport/uploadHandlers';
import { registerBulkImportMappingHandlers } from './bulkImport/mappingHandlers';
import { registerBulkImportValidationHandlers } from './bulkImport/validationHandlers';
import { registerBulkImportExecutionHandlers } from './bulkImport/executionHandlers';
import { registerBulkImportSessionHandlers } from './bulkImport/sessionHandlers';
import { registerBulkImportVCardHandlers } from './bulkImport/vcardHandlers';

export function registerBulkImportHandlers(
  factory: IPCHandlerFactory,
  services: BulkImportHandlerServices
): void {
  registerBulkImportUploadHandlers(factory, services);
  registerBulkImportMappingHandlers(factory, services);
  registerBulkImportValidationHandlers(factory, services);
  registerBulkImportExecutionHandlers(factory, services);
  registerBulkImportSessionHandlers(factory, services);
  registerBulkImportVCardHandlers(factory, services);

  logger.info('✅ Bulk Import IPC handlers registered');
}
