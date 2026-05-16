// SPDX-License-Identifier: EUPL-1.2
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import type { FieldProvenanceRow } from '../types/merge-source';

export class FieldProvenanceRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  upsertBatch(
    entityId: string,
    rows: Omit<FieldProvenanceRow, 'entity_id'>[]
  ): void {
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
