// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.1 — `bulk-import:import-vcard`.
 *
 * Thin boundary: Zod validates the base64 files (1..50 files, ≤7 MB of raw bytes in total) and the
 * duplicate mode, then `importVCardFiles` decodes, parses, collapses and runs
 * the bulk-import engine. Open graph views refresh from the entity facade's
 * own `kg:change` after each batch commit (AD-28) — no broadcast here.
 */

import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import { schemas } from '../../../validation/schemas';
import { importVCardFiles } from '../../../../services/kg/workflows/vcard/VCardImportService';
import type { BulkImportHandlerServices } from '../bulk-import-services.types';
import { bulkImportRequirements } from './bulkImportHelpers';

export function registerBulkImportVCardHandlers(
  factory: IPCHandlerFactory,
  services: BulkImportHandlerServices
): void {
  const requirements = bulkImportRequirements(services);

  factory.register({
    channel: 'bulk-import:import-vcard',
    schema: schemas.bulkImport.importVCard,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    requires: requirements.bulkImport,
    handler: async (params, _event, _context, bulkImportService) => {
      const report = await importVCardFiles(bulkImportService, {
        files: params.files,
        duplicate_handling: params.duplicate_handling,
        user_id: params.user_id,
      });
      return { success: true, data: report };
    },
  });
}
