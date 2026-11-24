// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.6 — turn before/after neighbourhood snapshots into the rows an
 * opaque applier created or changed. Pure: no I/O.
 *
 * - present after, absent before → created (`before: null`)
 * - present in both with any differing column → changed (`before` = old row)
 * - present before, absent after (a hard delete) → changed (`before` = old row)
 */
import type { RowSnapshot } from '../../../../repositories/aiSuggestion/SuggestionApprovalSnapshotRepository';

export interface TouchedRow {
  entity_id: string;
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
  const beforeByKey = new Map(before.map((s) => [keyOf(s), s]));
  const afterKeys = new Set(after.map(keyOf));
  const touched: TouchedRow[] = [];

  for (const snapshot of after) {
    const old = beforeByKey.get(keyOf(snapshot));
    if (!old) {
      touched.push({ entity_id: snapshot.id, before: null });
    } else if (!sameRow(old.row, snapshot.row)) {
      touched.push({ entity_id: snapshot.id, before: old.row });
    }
  }
  for (const snapshot of before) {
    if (!afterKeys.has(keyOf(snapshot))) {
      touched.push({ entity_id: snapshot.id, before: snapshot.row });
    }
  }
  return touched;
}
