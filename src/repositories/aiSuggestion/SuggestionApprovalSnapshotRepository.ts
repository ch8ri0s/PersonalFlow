// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.6 (AD-24) — reads the before-values an approval needs.
 *
 * Some appliers are opaque (`(payload) => { success }`: the LinkedIn field
 * conflict, employment conflict and LinkedIn-DMA job-change engines). For
 * those, `SuggestionWorkflowService` snapshots the target entity's
 * neighbourhood — the entity row, every relation touching it, and its
 * observations — before the applier runs and again after, and the diff tells
 * which rows were created or changed. The "before" copy of each changed row is
 * what lands in `ai_suggestion_audit.before_json`.
 *
 * Rows are read with `SELECT *` so the snapshot follows the live schema
 * (columns added by later migrations included); binary values such as
 * `entities.embedding` are dropped because they cannot be stored as JSON and
 * are derived data. A table this database does not have (a narrow test
 * schema) contributes no rows. Read-only and transaction-participating: no
 * try/catch.
 */
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';

export type SnapshotTable = 'entities' | 'relations' | 'observations';

export interface RowSnapshot {
  table: SnapshotTable;
  id: string;
  row: Record<string, unknown>;
}

type RawRow = Record<string, unknown> & { id: string };

/** Drop values JSON cannot hold (BLOB columns arrive as Buffers). */
function jsonSafe(row: RawRow): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (value instanceof Uint8Array) continue;
    out[key] = value;
  }
  return out;
}

export class SuggestionApprovalSnapshotRepository {
  private present?: Set<string>;

  constructor(private readonly db: IDatabaseAccess) {}

  /** The entity row, the relations touching it, and its observations. */
  snapshotEntityNeighbourhood(entity_id: string): RowSnapshot[] {
    const snapshots: RowSnapshot[] = [];
    const add = (table: SnapshotTable, rows: () => RawRow[]): void => {
      if (!this.hasTable(table)) return;
      for (const row of rows()) {
        snapshots.push({ table, id: row.id, row: jsonSafe(row) });
      }
    };

    add('entities', () =>
      this.rows(`SELECT * FROM entities WHERE id = ?`, [entity_id])
    );
    // Two index seeks instead of an OR across columns; a self-loop appears in
    // both halves, so the second half skips it.
    add('relations', () =>
      this.rows(
        `SELECT * FROM relations WHERE from_entity_id = ?
         UNION ALL
         SELECT * FROM relations WHERE to_entity_id = ? AND from_entity_id <> ?`,
        [entity_id, entity_id, entity_id]
      )
    );
    add('observations', () =>
      this.rows(`SELECT * FROM observations WHERE entity_id = ?`, [entity_id])
    );
    return snapshots;
  }

  private hasTable(table: SnapshotTable): boolean {
    this.present ??= new Set(
      this.rows<{ name: string }>(
        `SELECT name FROM sqlite_master WHERE type = 'table'
         AND name IN ('entities', 'relations', 'observations')`,
        []
      ).map((r) => r.name)
    );
    return this.present.has(table);
  }

  private rows<T = RawRow>(sql: string, params: unknown[]): T[] {
    return this.db.prepare(sql).all(...params) as T[];
  }
}
