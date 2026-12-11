// SPDX-License-Identifier: EUPL-1.2
/**
 * CSV import progress for the onboarding import dialog (Story 93.5). Pure.
 *
 * The bulk-import engine reports no progress this path can read (the
 * session entity `get-progress` polls is never updated, DW-1221), so
 * progress is the stored contact count's growth since the import started
 * over the uploaded row total. Rows that merge into or skip an existing
 * contact do not grow the count, so such an import may never reach 75%
 * (DW-1220); the report still arrives.
 */

/** The thresholds announced, each at most once. */
export const PROGRESS_QUARTILES = [25, 50, 75] as const;

export interface CsvProgressInput {
  /** Stored contact count when the import started (null: unknown). */
  baseline: number | null;
  /** The live stored contact count (null: unknown). */
  storedCount: number | null;
  /** Data rows in the uploaded file. */
  totalRows: number;
}

/** Whole percent 0–100, or null when it cannot be known. */
export function csvImportPercent({
  baseline,
  storedCount,
  totalRows,
}: CsvProgressInput): number | null {
  if (baseline === null || storedCount === null || totalRows <= 0) return null;
  const added = Math.max(0, storedCount - baseline);
  return Math.min(100, Math.floor((added / totalRows) * 100));
}

/**
 * The quartile to announce now: the highest threshold above
 * `lastAnnounced` that `percent` has reached, or null. A jump over several
 * thresholds announces only the highest (the lower ones count as announced).
 */
export function quartileToAnnounce(
  lastAnnounced: number,
  percent: number | null
): number | null {
  if (percent === null) return null;
  let next: number | null = null;
  for (const quartile of PROGRESS_QUARTILES) {
    if (quartile > lastAnnounced && quartile <= percent) next = quartile;
  }
  return next;
}
