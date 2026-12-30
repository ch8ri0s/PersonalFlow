// SPDX-License-Identifier: EUPL-1.2
/**
 * The CSV import preview (DW-1132): what the import will do with each row,
 * before anything is written.
 *
 * Inputs are the two read-only checks the wizard runs on the session's
 * mapped rows: `bulk-import:validate` (per-row errors, repeats inside the
 * file) and `bulk-import:detect-duplicates` (the existing contact each row
 * would match, found by the matcher `execute` runs). Both number rows the
 * same way (1-based over the mapped rows), and so does the import report.
 * A row the matcher finds to be an earlier row of the file is forecast as a
 * match of the contact that earlier row creates (`sameAsRow`), as commit
 * will find it (DW-1294: the same matcher decides, not the email alone).
 * Under `update` handling a row uses the check's update forecast where it
 * sent one (DW-1305).
 *
 * Pure: no React, no IPC.
 */
import type {
  CsvDuplicatePreview,
  CsvDuplicatePreviewRow,
} from '../../ipc/operations/miscOperations';

export type DuplicateHandling = 'skip' | 'update' | 'create_anyway';

/** What the import is expected to do with one row. */
export type PreviewAction = 'create' | 'update' | 'skip' | 'error';

export interface PreviewValidationError {
  rowNumber: number;
  fieldName: string;
  errorType: string;
  errorMessage: string;
}

export interface PreviewRow {
  rowNumber: number;
  name: string | null;
  email: string | null;
  action: PreviewAction;
  /** The existing contact this row matches, if any. */
  match: { id: string; name: string | null; email: string | null } | null;
  /**
   * The earlier row of this file that creates the same person (by the
   * import matcher), when that is what this row will match at import; else
   * null.
   */
  sameAsRow: number | null;
  /** Validation errors the import refuses the row for. */
  errors: PreviewValidationError[];
  /**
   * Validation errors the import does not enforce: the row is still saved
   * with the value as written (DW-1296).
   */
  warnings: PreviewValidationError[];
  /** The row's email appears more than once in the file. */
  repeatedInFile: boolean;
}

export interface PreviewCounts {
  create: number;
  update: number;
  skip: number;
  error: number;
  /**
   * Rows that match an existing contact or an earlier row of the file,
   * whatever the handling.
   */
  matched: number;
}

/** Validation's in-file repeat marker: a warning, not a row error. */
export const IN_FILE_DUPLICATE = 'duplicate_in_csv';

/**
 * Fields whose validation errors the import does not enforce. Commit
 * refuses a row without a name or email and a row with an invalid email
 * (entity validation), but saves an invalid phone number as written
 * (DW-1296). Pinned by tests/integration/csv-import-preview.integration.test.ts.
 */
const NOT_ENFORCED_ON_IMPORT = new Set(['phone']);

function actionFor(
  hasErrors: boolean,
  matched: boolean,
  handling: DuplicateHandling
): PreviewAction {
  if (hasErrors) return 'error';
  if (!matched || handling === 'create_anyway') return 'create';
  return handling === 'skip' ? 'skip' : 'update';
}

/**
 * The row as the chosen handling's lookup sees it: update mode's forecast
 * where the check sent one (DW-1305), else the skip lookup's.
 */
function forecastFor(
  row: CsvDuplicatePreviewRow,
  handling: DuplicateHandling
): CsvDuplicatePreviewRow {
  return handling === 'update' && row.update ? { ...row, ...row.update } : row;
}

/** One preview row per mapped row, in file order. */
export function buildImportPreview(
  duplicates: CsvDuplicatePreview,
  validationErrors: PreviewValidationError[],
  handling: DuplicateHandling
): PreviewRow[] {
  const errorsByRow = new Map<number, PreviewValidationError[]>();
  const warningsByRow = new Map<number, PreviewValidationError[]>();
  const repeated = new Set<number>();
  for (const error of validationErrors) {
    if (error.errorType === IN_FILE_DUPLICATE) {
      repeated.add(error.rowNumber);
      continue;
    }
    const byRow = NOT_ENFORCED_ON_IMPORT.has(error.fieldName)
      ? warningsByRow
      : errorsByRow;
    const list = byRow.get(error.rowNumber) ?? [];
    list.push(error);
    byRow.set(error.rowNumber, list);
  }

  // Commit creates rows in file order and checks each row against the
  // contacts that exist at that moment, so a later row that is the same
  // person as an earlier row that creates a contact matches that new contact.
  const actionByRow = new Map<number, PreviewAction>();
  return duplicates.rows.map((checked) => {
    const row = forecastFor(checked, handling);
    const errors = errorsByRow.get(row.rowNumber) ?? [];
    const sameAsRow =
      row.match === null &&
      row.sameAsRow !== null &&
      actionByRow.get(row.sameAsRow) === 'create'
        ? row.sameAsRow
        : null;
    const action = actionFor(
      errors.length > 0,
      row.match !== null || sameAsRow !== null,
      handling
    );
    actionByRow.set(row.rowNumber, action);
    return {
      rowNumber: row.rowNumber,
      name: row.name,
      email: row.email,
      match: row.match,
      sameAsRow,
      errors,
      warnings: warningsByRow.get(row.rowNumber) ?? [],
      repeatedInFile: repeated.has(row.rowNumber),
      action,
    };
  });
}

export function countPreview(rows: PreviewRow[]): PreviewCounts {
  const counts: PreviewCounts = {
    create: 0,
    update: 0,
    skip: 0,
    error: 0,
    matched: 0,
  };
  for (const row of rows) {
    counts[row.action]++;
    if (row.match || row.sameAsRow !== null) counts.matched++;
  }
  return counts;
}
