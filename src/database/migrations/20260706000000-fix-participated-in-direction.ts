// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Data migration: flip wrong-direction `participated_in` relations (#589).
 *
 * CalendarSyncService (calendar-core plugin) created attendee links as
 * Meeting -> Contact (`from_entity_id` = meeting, `to_entity_id` = contact),
 * while EVERY contact-list cache consumer expects the canonical
 * Contact -> Meeting direction:
 *   - ContactListService.refreshContactCache rebuild SQL
 *   - trigger 12b `trg_contact_cache_interaction_insert`
 *     (20260609000000-fix-contact-list-cache-triggers.ts)
 *   - EntityCacheService.recalculateActivityFields
 *   - contactDetailHandlers.fetchLastInteraction / fetchBatchLastInteractions
 *   - RelationshipInferenceService (co-attendance scoring)
 *   - RelationshipHelperService.addParticipantToMeeting (the manual writer,
 *     which always wrote the canonical direction)
 * The result: calendar-synced meetings never populated
 * `last_interaction_date` / `meeting_count` on contact_list_cache.
 *
 * The code fix makes CalendarSyncService write Contact -> Meeting going
 * forward; this migration repairs rows already on disk:
 *   1. Wrong-direction rows whose flipped counterpart ALREADY exists (a
 *      manual addParticipantToMeeting link plus a calendar-sync link for the
 *      same contact+meeting) are tombstoned instead of flipped, so the flip
 *      cannot violate the idx_relations_unique_active UNIQUE index on
 *      (from_entity_id, to_entity_id, relation_type) WHERE deleted_at IS NULL.
 *   2. Remaining active rows with a Meeting on the from side are flipped
 *      in place (SQLite evaluates UPDATE right-hand sides against the
 *      original row, so the two-column swap is safe).
 *   3. contact_list_cache aggregates (meeting_count, last_interaction_date,
 *      last_interaction_type) are recomputed for the affected contacts —
 *      the flip is an UPDATE on relations that changes neither is_current
 *      nor inserts rows, so none of the cache triggers fire for it.
 *
 * Only `Meeting`-from-side rows are touched: the calendar sync is the sole
 * writer that produced the inverted direction, and it only creates Meeting
 * entities.
 */

export async function up(db: Database.Database): Promise<void> {
  console.log('Fixing participated_in relation direction (#589)...');

  // 0. Capture affected contact ids BEFORE mutating, for the cache refresh.
  db.exec(`DROP TABLE IF EXISTS temp._pf_589_contacts;`);
  db.exec(`
    CREATE TEMP TABLE _pf_589_contacts AS
      SELECT DISTINCT r.to_entity_id AS contact_id
      FROM relations r
      JOIN entities m ON m.id = r.from_entity_id
      WHERE r.relation_type = 'participated_in'
        AND m.type = 'Meeting'
        AND r.is_current = 1
        AND r.deleted_at IS NULL;
  `);

  // 1. Tombstone wrong-direction rows whose flipped counterpart already
  //    exists (mirrors the RelationCRUDRepository soft-delete column set).
  const tombstoned = db
    .prepare(
      `
      UPDATE relations
      SET is_current = 0,
          deleted_at = CURRENT_TIMESTAMP,
          valid_to = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      WHERE relation_type = 'participated_in'
        AND is_current = 1
        AND deleted_at IS NULL
        AND from_entity_id IN (SELECT id FROM entities WHERE type = 'Meeting')
        AND EXISTS (
          SELECT 1 FROM relations r2
          WHERE r2.relation_type = 'participated_in'
            AND r2.deleted_at IS NULL
            AND r2.from_entity_id = relations.to_entity_id
            AND r2.to_entity_id = relations.from_entity_id
        )
    `
    )
    .run();

  // 2. Flip the remaining active Meeting-from-side rows to Contact -> Meeting.
  const flipped = db
    .prepare(
      `
      UPDATE relations
      SET from_entity_id = to_entity_id,
          to_entity_id = from_entity_id,
          updated_at = CURRENT_TIMESTAMP
      WHERE relation_type = 'participated_in'
        AND is_current = 1
        AND deleted_at IS NULL
        AND from_entity_id IN (SELECT id FROM entities WHERE type = 'Meeting')
    `
    )
    .run();

  // 3. Recompute the cache aggregates the wrong direction starved. Subqueries
  //    mirror trigger 12b in 20260609000000-fix-contact-list-cache-triggers.ts.
  //    Contacts without a cache row are skipped (the rebuild covers them).
  db.exec(`
    UPDATE contact_list_cache
    SET
      meeting_count = (
        SELECT COUNT(*)
        FROM relations r
        JOIN entities e ON r.to_entity_id = e.id
        WHERE r.from_entity_id = contact_list_cache.id
          AND r.relation_type = 'participated_in'
          AND e.type = 'Meeting'
          AND r.is_current = 1
          AND e.is_current = 1
      ),
      last_interaction_date = (
        SELECT r.created_at
        FROM relations r
        JOIN entities e ON r.to_entity_id = e.id
        WHERE r.from_entity_id = contact_list_cache.id
          AND r.relation_type IN ('participated_in', 'has_note')
          AND r.is_current = 1
          AND e.is_current = 1
        ORDER BY r.created_at DESC, r.rowid DESC
        LIMIT 1
      ),
      last_interaction_type = (
        SELECT e.type
        FROM relations r
        JOIN entities e ON r.to_entity_id = e.id
        WHERE r.from_entity_id = contact_list_cache.id
          AND r.relation_type IN ('participated_in', 'has_note')
          AND r.is_current = 1
          AND e.is_current = 1
        ORDER BY r.created_at DESC, r.rowid DESC
        LIMIT 1
      ),
      cached_at = CURRENT_TIMESTAMP
    WHERE id IN (SELECT contact_id FROM _pf_589_contacts);
  `);

  db.exec(`DROP TABLE IF EXISTS temp._pf_589_contacts;`);

  // eslint-disable-next-line no-console
  console.log(
    `[fix-participated-in-direction] flipped=${flipped.changes} tombstonedDuplicates=${tombstoned.changes}`
  );
}

export function down(_db: Database.Database): void {
  // No-op: after the flip there is no way to distinguish rows that were
  // flipped by this migration from rows that were always written in the
  // canonical Contact -> Meeting direction (e.g. by
  // RelationshipHelperService.addParticipantToMeeting), so reverting would
  // corrupt correct data. The tombstoned duplicates carry deleted_at and are
  // recoverable manually if ever needed.
}
