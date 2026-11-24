// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.6 (AD-24) — reads what an approval created and what it changed.
 *
 * Created rows: `watermark()` records the highest rowid of `entities`,
 * `relations` and `observations` before the applier runs; every row above it
 * afterwards was inserted during the approval (rowids only grow past the
 * current maximum). This catches side-effect rows too — a Company an engine
 * created, field-provenance observations — and never mistakes an
 * already-existing row a service handed back for a new one.
 *
 * Changed rows: some appliers are opaque (`(payload) => { success }`: the
 * LinkedIn field conflict, employment conflict and LinkedIn-DMA job-change
 * engines). For those, `SuggestionWorkflowService` snapshots the target
 * entity's neighbourhood — the entity row, every relation touching it, the
 * entity at the far end of each such relation, and its observations — before
 * and after; the diff names the rows that changed, with their old values.
 *
 * Known limit, shared with the transaction itself (MEMORY
 * "async-tx-shared-depth-counter"): a write from an unrelated async chain on
 * the same connection during the approval is attributed to it.
 *
 * Rows are read with `SELECT *` so snapshots follow the live schema; binary
 * values and the derived `embedding` column are dropped (not JSON, not user
 * data). A table this database does not have (a narrow test schema)
 * contributes nothing. Read-only and transaction-participating: no try/catch.
 */
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';

export type SnapshotTable = 'entities' | 'relations' | 'observations';

const TABLES: readonly SnapshotTable[] = [
  'entities',
  'relations',
  'observations',
];

export interface RowSnapshot {
  table: SnapshotTable;
  id: string;
  row: Record<string, unknown>;
}

export interface RowRef {
  table: SnapshotTable;
  id: string;
}

/** Highest rowid per present table when the approval started. */
export type RowWatermark = Partial<Record<SnapshotTable, number>>;

type RawRow = Record<string, unknown> & { id: string };

/** Drop values JSON cannot hold and the derived embedding column. */
function jsonSafe(row: RawRow): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (key === 'embedding' || value instanceof Uint8Array) continue;
    out[key] = value;
  }
  return out;
}

export class SuggestionApprovalSnapshotRepository {
  private present?: Set<string>;

  constructor(private readonly db: IDatabaseAccess) {}

  /** The current highest rowid of each present table (0 when empty). */
  watermark(): RowWatermark {
    const mark: RowWatermark = {};
    for (const table of TABLES) {
      if (!this.hasTable(table)) continue;
      const [row] = this.rows<{ n: number | null }>(
        `SELECT MAX(rowid) AS n FROM ${table}`,
        []
      );
      mark[table] = row?.n ?? 0;
    }
    return mark;
  }

  /** Every row inserted after `mark`, in insertion order per table. */
  rowsCreatedSince(mark: RowWatermark): RowRef[] {
    const out: RowRef[] = [];
    for (const table of TABLES) {
      const since = mark[table];
      if (since === undefined) continue;
      for (const row of this.rows<{ id: string }>(
        `SELECT id FROM ${table} WHERE rowid > ? ORDER BY rowid`,
        [since]
      )) {
        out.push({ table, id: row.id });
      }
    }
    return out;
  }

  /**
   * The entity row, the relations touching it, the entities at their far
   * ends, and the entity's observations.
   */
  snapshotEntityNeighbourhood(entity_id: string): RowSnapshot[] {
    const snapshots: RowSnapshot[] = [];
    const add = (table: SnapshotTable, rows: () => RawRow[]): void => {
      if (!this.hasTable(table)) return;
      for (const row of rows()) {
        snapshots.push({ table, id: row.id, row: jsonSafe(row) });
      }
    };

    const farEnds = new Set<string>();
    add('relations', () => {
      // Two index seeks instead of an OR across columns; a self-loop appears
      // in both halves, so the second half skips it.
      const rows = this.rows(
        `SELECT * FROM relations WHERE from_entity_id = ?
         UNION ALL
         SELECT * FROM relations WHERE to_entity_id = ? AND from_entity_id <> ?`,
        [entity_id, entity_id, entity_id]
      );
      for (const row of rows) {
        const other =
          row.from_entity_id === entity_id
            ? row.to_entity_id
            : row.from_entity_id;
        if (typeof other === 'string' && other !== entity_id)
          farEnds.add(other);
      }
      return rows;
    });
    const entityIds = [entity_id, ...farEnds];
    add('entities', () =>
      this.rows(
        `SELECT * FROM entities WHERE id IN (${entityIds.map(() => '?').join(', ')})`,
        entityIds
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
