// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 95.1: one person-to-person vocabulary. The legacy IPC-only type
 * `colleagues` becomes the shared `colleague_of` (symmetric), so the app and
 * MCP `link-contacts` read the same relations.
 *
 * 1. A live legacy row whose fact is already held is soft-deleted first
 *    (mirrors the RelationCRUDRepository soft-delete column set):
 *    - a `colleague_of` A→B with `deleted_at IS NULL`, whatever its
 *      `is_current` — `idx_relations_unique_active` ignores `is_current`, so
 *      the rename would otherwise fail;
 *    - a current `colleague_of` B→A (symmetric: the same fact).
 * 2. Every remaining `colleagues` row (soft-deleted ones too, so a later
 *    restore cannot bring the legacy type back) is renamed in place: id,
 *    properties and dates are kept.
 *
 * Existing reverse pairs of legacy rows (A→B and B→A) are both renamed and
 * kept: the one-row-per-fact rule applies to new creates only.
 *
 * Idempotent: once no `colleagues` row is left, both statements match
 * nothing. Self-contained (type-only imports).
 */
export function up(db: Database.Database): void {
  db.prepare(
    `
    UPDATE relations
    SET is_current = 0,
        deleted_at = CURRENT_TIMESTAMP,
        valid_to = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
    WHERE relation_type = 'colleagues'
      AND deleted_at IS NULL
      AND (
        EXISTS (
          SELECT 1 FROM relations r2
          WHERE r2.relation_type = 'colleague_of'
            AND r2.deleted_at IS NULL
            AND r2.from_entity_id = relations.from_entity_id
            AND r2.to_entity_id = relations.to_entity_id
        )
        OR EXISTS (
          SELECT 1 FROM relations r2
          WHERE r2.relation_type = 'colleague_of'
            AND r2.deleted_at IS NULL
            AND r2.is_current = 1
            AND r2.from_entity_id = relations.to_entity_id
            AND r2.to_entity_id = relations.from_entity_id
        )
      )
  `
  ).run();

  db.prepare(
    `
    UPDATE relations
    SET relation_type = 'colleague_of'
    WHERE relation_type = 'colleagues'
  `
  ).run();
}

/**
 * No-op: the renamed rows are indistinguishable from `colleague_of` rows
 * written since, and `colleagues` is no longer accepted anywhere.
 */
export function down(): void {
  // Intentionally empty (see above).
}
