// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityFieldProvenanceRepository
 *
 * Read/write API for the entity_field_provenance cache table.
 * This is a **cache** — rebuildable from observations at any time.
 * Powers the "where did this value come from?" UI and merge source badges.
 */

import type { IDatabaseAccess } from '../types/IDatabaseAccess';

export interface FieldProvenance {
  entity_id: string;
  field_path: string;
  value: unknown;
  source: string | null;
  hlc: string | null;
  observation_id: string | null;
  updated_at: string;
}

export class EntityFieldProvenanceRepository {
  private db: IDatabaseAccess;

  constructor(db: IDatabaseAccess) {
    this.db = db;
  }

  getByEntity(entity_id: string): FieldProvenance[] {
    const sql = `
      SELECT * FROM entity_field_provenance
      WHERE entity_id = ?
      ORDER BY field_path
    `;

    const rows = this.db.prepare(sql).all(entity_id) as Array<
      Omit<FieldProvenance, 'value'> & { value: string | null }
    >;

    return rows.map((row) => ({
      ...row,
      value: row.value ? JSON.parse(row.value) : null,
    }));
  }

  getByEntityField(
    entity_id: string,
    field_path: string
  ): FieldProvenance | null {
    const sql = `
      SELECT * FROM entity_field_provenance
      WHERE entity_id = ? AND field_path = ?
    `;

    const row = this.db.prepare(sql).get(entity_id, field_path) as
      | (Omit<FieldProvenance, 'value'> & { value: string | null })
      | undefined;

    if (!row) return null;

    return {
      ...row,
      value: row.value ? JSON.parse(row.value) : null,
    };
  }

  upsert(provenance: Omit<FieldProvenance, 'updated_at'>): void {
    const sql = `
      INSERT INTO entity_field_provenance (
        entity_id, field_path, value, source, hlc, observation_id
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(entity_id, field_path) DO UPDATE SET
        value = excluded.value,
        source = excluded.source,
        hlc = excluded.hlc,
        observation_id = excluded.observation_id,
        updated_at = CURRENT_TIMESTAMP
    `;

    this.db
      .prepare(sql)
      .run(
        provenance.entity_id,
        provenance.field_path,
        JSON.stringify(provenance.value),
        provenance.source,
        provenance.hlc,
        provenance.observation_id
      );
  }

  upsertBatch(provenances: Array<Omit<FieldProvenance, 'updated_at'>>): void {
    if (provenances.length === 0) return;

    const sql = `
      INSERT INTO entity_field_provenance (
        entity_id, field_path, value, source, hlc, observation_id
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(entity_id, field_path) DO UPDATE SET
        value = excluded.value,
        source = excluded.source,
        hlc = excluded.hlc,
        observation_id = excluded.observation_id,
        updated_at = CURRENT_TIMESTAMP
    `;

    const stmt = this.db.prepare(sql);
    this.db.withTransaction(() => {
      for (const p of provenances) {
        stmt.run(
          p.entity_id,
          p.field_path,
          JSON.stringify(p.value),
          p.source,
          p.hlc,
          p.observation_id
        );
      }
    });
  }

  deleteByEntity(entity_id: string): void {
    const sql = `DELETE FROM entity_field_provenance WHERE entity_id = ?`;
    this.db.prepare(sql).run(entity_id);
  }
}
