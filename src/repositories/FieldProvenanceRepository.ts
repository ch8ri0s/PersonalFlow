// SPDX-License-Identifier: EUPL-1.2
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import type { FieldProvenanceRow } from '../types/merge-source';

type ProvenanceInput = Omit<FieldProvenanceRow, 'entity_id'>;

export class FieldProvenanceRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  /**
   * Write or overwrite the given fields' rows, leaving the entity's other
   * fields alone. For writers that touch only some fields.
   */
  upsertBatch(entityId: string, rows: ProvenanceInput[]): void {
    if (rows.length === 0) return;
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO entity_field_provenance
        (entity_id, field, source, confidence, set_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const row of rows) {
      stmt.run(entityId, row.field, row.source, row.confidence, row.set_at);
    }
  }

  /**
   * DW-363 — replace the entity's whole provenance set with `rows`, in one
   * transaction (a SAVEPOINT inside an open one). For writers that recompute
   * every field: a field the recompute no longer covers (its winning record
   * was tombstoned, say) loses its row instead of keeping a stale source.
   * An empty `rows` clears the set; callers must not pass one that means
   * "nothing computed".
   */
  replaceForEntity(entityId: string, rows: ProvenanceInput[]): void {
    this.db.withTransaction(() => {
      this.deleteByEntity(entityId);
      this.upsertBatch(entityId, rows);
    });
  }

  getByEntity(entityId: string): FieldProvenanceRow[] {
    const stmt = this.db.prepare(`
      SELECT entity_id, field, source, confidence, set_at
      FROM entity_field_provenance
      WHERE entity_id = ?
    `);
    return stmt.all(entityId) as FieldProvenanceRow[];
  }

  deleteByEntity(entityId: string): void {
    const stmt = this.db.prepare(
      `DELETE FROM entity_field_provenance WHERE entity_id = ?`
    );
    stmt.run(entityId);
  }
}
