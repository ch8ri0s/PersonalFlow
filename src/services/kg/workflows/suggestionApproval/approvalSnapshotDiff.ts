// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.6 — what an approval touched, and how. Pure: no I/O.
 *
 * `diffSnapshots` compares before/after neighbourhood snapshots of rows that
 * already existed:
 * - present in both with any differing column → `updated`
 * - present before, absent after (a hard delete) → `deleted`
 * A row present only after is not reported here: creations are found by the
 * rowid watermark (`SuggestionApprovalSnapshotRepository.rowsCreatedSince`),
 * which also tells a pre-existing row newly linked to the target apart from a
 * new one.
 */
import type {
  RowSnapshot,
  SnapshotTable,
} from '../../../../repositories/aiSuggestion/SuggestionApprovalSnapshotRepository';

export type TouchedChange = 'created' | 'updated' | 'deleted';

export interface TouchedRow {
  entity_id: string;
  change: TouchedChange;
  /** Known for watermark and snapshot rows; absent for an applier's own claim. */
  table?: SnapshotTable;
  /** The row before the approval; `null` when the approval created it. */
  before: Record<string, unknown> | null;
}

function keyOf(snapshot: RowSnapshot): string {
  return `${snapshot.table}:${snapshot.id}`;
}

function sameRow(
  a: Record<string, unknown>,
  b: Record<string, unknown>
): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

export function diffSnapshots(
  before: RowSnapshot[],
  after: RowSnapshot[]
): TouchedRow[] {
  const afterByKey = new Map(after.map((s) => [keyOf(s), s]));
  const touched: TouchedRow[] = [];
  for (const old of before) {
    const now = afterByKey.get(keyOf(old));
    if (!now) {
      touched.push({
        entity_id: old.id,
        change: 'deleted',
        table: old.table,
        before: old.row,
      });
    } else if (!sameRow(old.row, now.row)) {
      touched.push({
        entity_id: old.id,
        change: 'updated',
        table: old.table,
        before: old.row,
      });
    }
  }
  return touched;
}
