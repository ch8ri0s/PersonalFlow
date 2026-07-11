// SPDX-License-Identifier: EUPL-1.2
import type { IDatabaseAccess } from '../types/IDatabaseAccess';

/**
 * Story 52.5 (Phase A): per-field pin store.
 *
 * Backs the survivorship engine's "pin always wins" rule that Phase B will
 * wire into the golden-view read path. A pin is keyed by (entity_id,
 * field) — pinning a field again simply overwrites the previous pinned
 * value and timestamp rather than creating a duplicate row.
 */

export interface FieldPin {
  entityId: string;
  field: string;
  value: unknown;
  pinnedAt: number;
}

interface FieldPinRow {
  entity_id: string;
  field: string;
  value: string | null;
  pinned_at: number;
}

export class FieldPinRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  /**
   * Pin `value` for (entityId, field). Overwrites any existing pin for the
   * same pair in place, refreshing `pinned_at`.
   */
  pin(entityId: string, field: string, value: unknown): void {
    // Pinning `undefined` means "no explicit choice" — clear any existing pin
    // rather than throwing on an undefined SQL bind (JSON.stringify(undefined)
    // is undefined, which better-sqlite3 rejects). (Story 52.5 review)
    if (value === undefined) {
      this.unpin(entityId, field);
      return;
    }
    const stmt = this.db.prepare(`
      INSERT INTO contact_field_pins (entity_id, field, value, pinned_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(entity_id, field) DO UPDATE SET
        value = excluded.value,
        pinned_at = excluded.pinned_at
    `);
    stmt.run(entityId, field, JSON.stringify(value), Date.now());
  }

  getByEntity(entityId: string): FieldPin[] {
    const stmt = this.db.prepare(`
      SELECT entity_id, field, value, pinned_at
      FROM contact_field_pins
      WHERE entity_id = ?
    `);
    const rows = stmt.all(entityId) as FieldPinRow[];
    return rows.map((row) => this.toPin(row));
  }

  /**
   * Remove the pin for (entityId, field), if any. A no-op when no pin
   * exists for the pair.
   */
  unpin(entityId: string, field: string): void {
    const stmt = this.db.prepare(
      `DELETE FROM contact_field_pins WHERE entity_id = ? AND field = ?`
    );
    stmt.run(entityId, field);
  }

  private toPin(row: FieldPinRow): FieldPin {
    return {
      entityId: row.entity_id,
      field: row.field,
      value: row.value === null ? null : JSON.parse(row.value),
      pinnedAt: row.pinned_at,
    };
  }
}
