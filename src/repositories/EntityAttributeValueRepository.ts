// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityAttributeValueRepository — `entity_attribute_values`, one row per
 * CURRENT custom-attribute value (ADR-0047 decision 2).
 *
 * Only `AttributeValueService` and the merge carry-over write through this
 * repository (ADR-0047 decision 3, "one writer"); both run the codec first.
 * No try/catch: callers hold the transaction.
 *
 * @module repositories/EntityAttributeValueRepository
 */
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import type { StoredAttributeValue } from '../services/kg/records/records.types';

const COLUMNS = `entity_id, attribute_id, value_text, value_number, value_json, value_set_at, set_by`;

export class EntityAttributeValueRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  get(entity_id: string, attribute_id: string): StoredAttributeValue | null {
    const rows: StoredAttributeValue[] = this.db
      .prepare(
        `SELECT ${COLUMNS} FROM entity_attribute_values
         WHERE entity_id = ? AND attribute_id = ?`
      )
      .all(entity_id, attribute_id);
    return rows[0] ?? null;
  }

  listForEntity(entity_id: string): StoredAttributeValue[] {
    return this.db
      .prepare(
        `SELECT ${COLUMNS} FROM entity_attribute_values WHERE entity_id = ?`
      )
      .all(entity_id);
  }

  listForEntities(entity_ids: readonly string[]): StoredAttributeValue[] {
    if (entity_ids.length === 0) return [];
    return this.db
      .prepare(
        `SELECT ${COLUMNS} FROM entity_attribute_values
         WHERE entity_id IN (SELECT value FROM json_each(?))`
      )
      .all(JSON.stringify(entity_ids));
  }

  upsert(row: StoredAttributeValue): void {
    this.db
      .prepare(
        `INSERT INTO entity_attribute_values (${COLUMNS})
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(entity_id, attribute_id) DO UPDATE SET
           value_text = excluded.value_text,
           value_number = excluded.value_number,
           value_json = excluded.value_json,
           value_set_at = excluded.value_set_at,
           set_by = excluded.set_by`
      )
      .run(
        row.entity_id,
        row.attribute_id,
        row.value_text,
        row.value_number,
        row.value_json,
        row.value_set_at,
        row.set_by
      );
  }

  /** @returns true when a row was removed. */
  delete(entity_id: string, attribute_id: string): boolean {
    const result = this.db
      .prepare(
        `DELETE FROM entity_attribute_values WHERE entity_id = ? AND attribute_id = ?`
      )
      .run(entity_id, attribute_id);
    return result.changes > 0;
  }
}
