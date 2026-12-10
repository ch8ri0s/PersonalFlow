// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared helpers for the bulk-import handler subtree.
 *
 * Phase 2.10 split — extracted from `bulkImportHandlers.ts`.
 *
 * `assertPathWithinHome` is used by both `uploadHandlers`
 * (`bulk-import:upload-csv`, `bulk-import:get-preview`) and
 * `validationHandlers` (`bulk-import:generate-error-report` for
 * `output_path`).
 *
 * `parseCsvFromSession` + `applyColumnMappings` collapse the ~38-LOC
 * "load session → re-parse CSV → apply column mappings" pipeline that
 * was duplicated between `bulk-import:validate` and
 * `bulk-import:execute`. The two handlers differ only in their
 * filename policy (validate falls back to `'unknown.csv'`, execute
 * throws on missing), so the helper accepts an optional
 * `filenameFallback`.
 */

import * as fsSync from 'node:fs';
import * as path from 'node:path';
import { app } from 'electron';
import { toKgImportField } from '../../../../types/bulkImport';
import type { BulkImportHandlerServices } from '../bulk-import-services.types';

/**
 * `requires` entries shared by the bulk-import handler files — one message per
 * service, checked by IPCHandlerFactory before the handler runs.
 */
export function bulkImportRequirements(services: BulkImportHandlerServices) {
  return {
    bulkImport: {
      service: () => services.bulkImportService,
      error: 'Bulk Import service not available',
    },
    csvParser: {
      service: () => services.csvParserService,
      error: 'CSV Parser service not available',
    },
    entity: {
      service: () => services.entityService,
      error: 'Entity service not available',
    },
  };
}

/**
 * Validates that a file path is within the user's home directory.
 * Uses realpathSync to resolve symlinks before checking (prevents symlink attacks).
 * Defence-in-depth: complements the Zod schema refine in schemas.ts.
 * Note: realpathSync throws if the file does not exist, which is a desirable fail-safe.
 */
export function assertPathWithinHome(file_path: string): string {
  const resolved = fsSync.realpathSync(file_path);
  const home_path = app.getPath('home');
  if (!resolved.startsWith(home_path + path.sep) && resolved !== home_path) {
    throw new Error('File path must be within user home directory');
  }
  return resolved;
}

/**
 * Load an ImportSession entity by id, validate its stored CSV content,
 * and re-parse the full CSV (no preview limit). Returns the parsed
 * rows for downstream mapping transformation.
 *
 * Caller must have already short-circuited on missing
 * `entityService` / `csvParserService` — this helper assumes both are
 * present and asserts that via `!` (TS non-null) at the call site
 * rather than re-checking inside.
 *
 * The `filenameFallback` option lets `bulk-import:validate` accept a
 * synthetic `'unknown.csv'` when the session is missing a filename
 * (it's only used as a parser hint there); `bulk-import:execute`
 * passes nothing, so missing filenames throw.
 */
export async function parseCsvFromSession(
  services: BulkImportHandlerServices,
  session_id: string,
  options: { filenameFallback?: string } = {}
): Promise<{ rows: any[]; filename: string }> {
  // Caller is responsible for service-availability guards before calling.
  // Legacy validate handler unconditionally threw 'Session not found'
  // (ignoring upstream error); legacy execute propagated
  // `sessionResult.error || 'Session not found'`. Tests assert the
  // 'Session not found' wording in both suites, so we unify on it.
  const sessionResult = await services.entityService!.getEntity(session_id);
  if (!sessionResult.success || !sessionResult.data) {
    throw new Error('Session not found');
  }

  const session = sessionResult.data;
  const csvContent = session.properties?.csv_content;
  const rawFilename = session.properties?.filename;

  if (!csvContent) {
    throw new Error('CSV content not found in session');
  }
  if (typeof csvContent !== 'string') {
    throw new TypeError(
      `CSV content is not a string, got ${typeof csvContent}`
    );
  }

  let filename: string;
  if (typeof rawFilename === 'string' && rawFilename.length > 0) {
    filename = rawFilename;
  } else if (options.filenameFallback) {
    filename = options.filenameFallback;
  } else {
    throw new Error('Filename not found in session');
  }

  const parseResult = await services.csvParserService!.parseCSVContent(
    csvContent,
    filename,
    9999999 // No preview limit - parse all rows
  );

  if (!parseResult.success || !parseResult.data) {
    throw new Error(parseResult.error || 'Failed to parse CSV');
  }

  return { rows: parseResult.data.preview_rows, filename };
}

/**
 * Apply column mappings to raw CSV rows to produce contact records.
 * Pure function — no service dependencies. Rows missing every mapped
 * value are filtered out (the legacy `hasData` guard).
 */
export function applyColumnMappings(
  rows: any[],
  mappings: Array<{
    csv_column_name: string;
    /** null / absent = the user chose "don't import" for this column. */
    mapped_to_field?: string | null;
  }>
): any[] {
  const transformedData: any[] = [];
  for (const row of rows) {
    const contactData: any = {};
    let hasData = false;

    for (const mapping of mappings) {
      if (mapping.mapped_to_field && row[mapping.csv_column_name]) {
        contactData[toKgImportField(mapping.mapped_to_field)] =
          row[mapping.csv_column_name];
        hasData = true;
      }
    }

    if (hasData) {
      transformedData.push(contactData);
    }
  }
  return transformedData;
}
