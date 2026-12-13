// SPDX-License-Identifier: EUPL-1.2
/**
 * Session + history + duplicate-detection handlers.
 *
 * Channels:
 *  - `bulk-import:get-history` (T141): list completed sessions.
 *  - `bulk-import:get-session` (T142): fetch one session entity.
 *  - `bulk-import:detect-duplicates` (T134, DW-1132): pre-check the
 *    session's mapped rows against existing contacts, with the matcher
 *    execute uses, so the import preview shows what commit will match.
 *
 * Phase 2.10 split — extracted verbatim from `bulkImportHandlers.ts`.
 */

import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import { logger } from '../../../../utils/logger';
import { schemas } from '../../../validation/schemas';
import type { BulkImportHandlerServices } from '../bulk-import-services.types';
import type { Entity } from '../../../../services/kg/EntityService.types';
import {
  applyColumnMappings,
  bulkImportRequirements,
  parseCsvFromSession,
} from './bulkImportHelpers';

export function registerBulkImportSessionHandlers(
  factory: IPCHandlerFactory,
  services: BulkImportHandlerServices
): void {
  const requirements = bulkImportRequirements(services);

  /**
   * T141: Get import history
   */
  factory.register({
    channel: 'bulk-import:get-history',
    schema: schemas.bulkImport.getHistory,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    requires: requirements.bulkImport,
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
    requires: requirements.entity,
    handler: async (params, _event, _context, entityService) => {
      const result = await entityService.getEntity(params.session_id);

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Session not found');
      }

      return result;
    },
  });

  /**
   * T134 / DW-1132: the import preview's duplicate check against existing
   * contacts. Re-parses the session CSV and applies the mappings exactly
   * as `bulk-import:validate` and `bulk-import:execute` do (same row
   * numbering), then asks `BulkImportService.previewDuplicates` — the
   * matcher execute runs before each create — which contact each row would
   * match. Read-only: nothing is written.
   */
  factory.register({
    channel: 'bulk-import:detect-duplicates',
    schema: schemas.bulkImport.detectDuplicates,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    requires: [
      requirements.bulkImport,
      requirements.csvParser,
      requirements.entity,
    ],
    handler: async (params, _event, _context, [bulkImportService]) => {
      const { rows } = await parseCsvFromSession(services, params.session_id, {
        filenameFallback: 'unknown.csv',
      });
      const records = applyColumnMappings(rows, params.mappings);
      logger.debug('[bulk-import:detect-duplicates] Checking rows', {
        session_id: params.session_id,
        row_count: records.length,
      });

      // The same items and item rules execute uses (same source, strict
      // email), so the one matcher sees the same rows (DW-1294).
      const result = await bulkImportService.previewDuplicates(
        records.map((data) => ({
          entity_type: 'Contact',
          data,
          source: `csv_import_${params.session_id}`,
        })),
        { refuse_invalid_email: true }
      );
      if (!result.success || !result.data) {
        throw new Error(result.error || 'Duplicate detection failed');
      }

      return {
        success: true,
        data: {
          session_id: params.session_id,
          total_rows: records.length,
          rows: result.data.map(
            ({
              index,
              match,
              same_as_index,
            }: {
              index: number;
              match: Entity | null;
              same_as_index: number | null;
            }) => ({
              row_number: index + 1,
              ...previewRowIdentity(records[index]),
              match: match ? matchSummary(match) : null,
              // The earlier row whose new contact commit will find for this
              // row: decided by the matcher, not by email alone.
              same_as_row: same_as_index === null ? null : same_as_index + 1,
            })
          ),
        },
      };
    },
  });
}

type ImportRecord = Record<string, unknown>;

const textOf = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

/** What the preview shows to name a file row. */
function previewRowIdentity(record: ImportRecord | undefined) {
  const first = textOf(record?.first_name);
  const last = textOf(record?.last_name);
  const name = [first, last].filter(Boolean).join(' ');
  return {
    name: name === '' ? null : name,
    email: textOf(record?.email),
  };
}

/** The existing contact a row matches, as the preview names it. */
function matchSummary(entity: Entity) {
  const properties = (entity.properties ?? {}) as ImportRecord;
  return {
    id: entity.id,
    name: textOf(entity.name) ?? previewRowIdentity(properties).name,
    email: textOf(properties.email),
  };
}
