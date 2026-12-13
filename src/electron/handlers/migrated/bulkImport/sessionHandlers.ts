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
// The normalizer validation's in-file repeat check uses
// (`normalizeEmailForMatch` is this function).
import { normalizeForMatch as normalizeEmailForMatch } from '../../../../shared/matching/normalize';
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

      const result = await bulkImportService.previewDuplicates(
        records.map((data) => ({ entity_type: 'Contact', data }))
      );
      if (!result.success || !result.data) {
        throw new Error(result.error || 'Duplicate detection failed');
      }

      const sameAs = earlierRowWithSameEmail(records);
      return {
        success: true,
        data: {
          session_id: params.session_id,
          total_rows: records.length,
          rows: result.data.map(({ index, match }) => ({
            row_number: index + 1,
            ...previewRowIdentity(records[index]),
            match: match ? matchSummary(match) : null,
            same_as_row: sameAs[index],
          })),
        },
      };
    },
  });
}

type ImportRecord = Record<string, unknown>;

/**
 * Per row, the 1-based number of the first earlier row with the same email
 * (normalized as validation's in-file repeat check does), or null. Commit
 * creates the earlier row first, so its own duplicate check then finds that
 * contact for the later row; the preview cannot see a contact that does
 * not exist yet, so it is told here.
 */
function earlierRowWithSameEmail(
  records: ImportRecord[]
): Array<number | null> {
  const firstRowByEmail = new Map<string, number>();
  return records.map((record, index) => {
    const email = textOf(record.email);
    if (!email) return null;
    const key = normalizeEmailForMatch(email);
    const first = firstRowByEmail.get(key);
    if (first === undefined) {
      firstRowByEmail.set(key, index + 1);
      return null;
    }
    return first;
  });
}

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
