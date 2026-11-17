// SPDX-License-Identifier: EUPL-1.2
import type { IDatabaseAccess } from '../types/IDatabaseAccess';

/**
 * Story 72.1 (AD-22): store + read side for the `entity_sensitivity`
 * satellite. Row presence means the entity is Sensitive (private from every
 * AI assistant); unmarking deletes the row. The FK cascade only applies if
 * the entity row is ever hard-deleted: rows of soft-deleted entities remain.
 *
 * Writers are pinned (`tests/unit/architecture/sensitivity-single-writer.test.ts`):
 * only `EntitySensitivityService` (user toggle) and the merge carry-over /
 * undo restore may call {@link mark} / {@link unmark}. No Agent Surface path.
 *
 * Holds no try/catch: transaction-participating, so errors propagate and
 * the caller's transaction rolls back.
 */
export class EntitySensitivityRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  isSensitive(entityId: string): boolean {
    const rows = this.db
      .prepare(`SELECT 1 AS x FROM entity_sensitivity WHERE entity_id = ?`)
      .all(entityId) as unknown[];
    return rows.length > 0;
  }

  /** The subset of `entityIds` that is Sensitive. */
  getSensitiveIds(entityIds: readonly string[]): string[] {
    if (entityIds.length === 0) return [];
    const marks = entityIds.map(() => '?').join(',');
    const rows = this.db
      .prepare(
        `SELECT entity_id FROM entity_sensitivity WHERE entity_id IN (${marks})`
      )
      .all(...entityIds) as { entity_id: string }[];
    return rows.map((r) => r.entity_id);
  }

  /** Mark Sensitive. Idempotent: an existing row keeps its first `marked_at`. */
  mark(entityId: string, markedAt: string): void {
    this.db
      .prepare(
        `INSERT INTO entity_sensitivity (entity_id, marked_at) VALUES (?, ?)
         ON CONFLICT(entity_id) DO NOTHING`
      )
      .run(entityId, markedAt);
  }

  /** Unmark: delete the row (absence means not Sensitive). */
  unmark(entityId: string): void {
    this.db
      .prepare(`DELETE FROM entity_sensitivity WHERE entity_id = ?`)
      .run(entityId);
  }

  /**
   * Stored `type` of a current (not soft-deleted) entity, or null when the
   * id is unknown or soft-deleted. The service validates it against
   * `Contact` / `Company`.
   */
  getCurrentEntityType(entityId: string): string | null {
    const rows = this.db
      .prepare(
        `SELECT type FROM entities
         WHERE id = ? AND is_current = 1 AND deleted_at IS NULL`
      )
      .all(entityId) as { type: string }[];
    return rows[0]?.type ?? null;
  }
}
