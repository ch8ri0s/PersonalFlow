// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Migration: Fix contact_list_cache relation triggers
 *
 * The original cache migration (20251008000000) shipped three trigger bugs
 * that left the contact-list cache stale after enrichment mutations. Because
 * `CREATE TRIGGER IF NOT EXISTS` no-ops on databases that already ran the
 * original migration, these fixes must be delivered as a forward migration
 * (DROP + CREATE) so existing user databases pick them up — not by editing
 * the shipped migration in place.
 *
 * Fixes (each was covered by a previously-skipped test in
 * tests/integration/ContactListCache.test.ts):
 *   - trg_contact_cache_company_update: dropped the
 *     `json_extract(NEW.properties,'$.is_current')=1` guard so a works_at
 *     properties update that only changes the position still refreshes the
 *     cache (test 35).
 *   - trg_contact_cache_relation_delete: on soft-delete, also recalculates
 *     current_company / current_company_id / current_position, meeting_count,
 *     and last_interaction_date/type; and emits NULL (not '[]') for empty tags
 *     so the "tag removal" path clears correctly (tests 36, 41).
 *   - trg_contact_cache_interaction_insert (NEW): maintains meeting_count /
 *     note_count / last_interaction_date / last_interaction_type when a
 *     participated_in or has_note relation is inserted (tests 45-49).
 */

export async function up(db: Database.Database): Promise<void> {
  console.log('Fixing contact_list_cache relation triggers...');

  // TRIGGER 9 (fixed): refresh company/position on any current works_at update.
  db.exec(`DROP TRIGGER IF EXISTS trg_contact_cache_company_update;`);
  db.exec(`
    CREATE TRIGGER trg_contact_cache_company_update
    AFTER UPDATE ON relations
    WHEN NEW.relation_type = 'works_at'
      AND NEW.is_current = 1
    BEGIN
      UPDATE contact_list_cache
      SET
        current_company = (
          SELECT e.name
          FROM entities e
          WHERE e.id = NEW.to_entity_id
        ),
        current_company_id = NEW.to_entity_id,
        current_position = json_extract(NEW.properties, '$.position'),
        cached_at = CURRENT_TIMESTAMP
      WHERE id = NEW.from_entity_id;
    END;
  `);

  // TRIGGER 12 (fixed): full recalculation on relation soft-delete.
  db.exec(`DROP TRIGGER IF EXISTS trg_contact_cache_relation_delete;`);
  db.exec(`
    CREATE TRIGGER trg_contact_cache_relation_delete
    AFTER UPDATE ON relations
    WHEN NEW.is_current = 0 AND OLD.is_current = 1
    BEGIN
      UPDATE contact_list_cache
      SET
        primary_email = (
          SELECT json_extract(e.properties, '$.address')
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'has_email'
            AND r.is_current = 1
            AND e.is_current = 1
            AND json_extract(r.properties, '$.is_primary') = 1
          LIMIT 1
        ),
        email_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'has_email'
            AND r.is_current = 1
            AND e.is_current = 1
        ),
        primary_phone = (
          SELECT json_extract(e.properties, '$.number')
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'has_phone'
            AND r.is_current = 1
            AND e.is_current = 1
            AND json_extract(r.properties, '$.is_primary') = 1
          LIMIT 1
        ),
        phone_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'has_phone'
            AND r.is_current = 1
            AND e.is_current = 1
        ),
        tag_count = (
          SELECT COUNT(*)
          FROM relations r
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'tagged_with'
            AND r.is_current = 1
        ),
        tags = (
          SELECT CASE
            WHEN COUNT(*) = 0 THEN NULL
            ELSE json_group_array(e.name)
          END
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'tagged_with'
            AND r.is_current = 1
            AND e.is_current = 1
        ),
        note_count = (
          SELECT COUNT(*)
          FROM relations r
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'has_note'
            AND r.is_current = 1
        ),
        meeting_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'participated_in'
            AND e.type = 'Meeting'
            AND r.is_current = 1
            AND e.is_current = 1
        ),
        last_interaction_date = (
          SELECT r.created_at
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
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
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type IN ('participated_in', 'has_note')
            AND r.is_current = 1
            AND e.is_current = 1
          ORDER BY r.created_at DESC, r.rowid DESC
          LIMIT 1
        ),
        current_company = (
          SELECT e.name
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'works_at'
            AND r.is_current = 1
            AND e.is_current = 1
          ORDER BY r.created_at DESC, r.rowid DESC
          LIMIT 1
        ),
        current_company_id = (
          SELECT r.to_entity_id
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'works_at'
            AND r.is_current = 1
            AND e.is_current = 1
          ORDER BY r.created_at DESC, r.rowid DESC
          LIMIT 1
        ),
        current_position = (
          SELECT json_extract(r.properties, '$.position')
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'works_at'
            AND r.is_current = 1
            AND e.is_current = 1
          ORDER BY r.created_at DESC, r.rowid DESC
          LIMIT 1
        ),
        cached_at = CURRENT_TIMESTAMP
      WHERE id = NEW.from_entity_id;
    END;
  `);

  // TRIGGER 12b (new): maintain interaction fields on participated_in/has_note insert.
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS trg_contact_cache_interaction_insert
    AFTER INSERT ON relations
    WHEN NEW.relation_type IN ('participated_in', 'has_note')
      AND NEW.is_current = 1
    BEGIN
      UPDATE contact_list_cache
      SET
        meeting_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'participated_in'
            AND e.type = 'Meeting'
            AND r.is_current = 1
            AND e.is_current = 1
        ),
        note_count = (
          SELECT COUNT(*)
          FROM relations r
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'has_note'
            AND r.is_current = 1
        ),
        last_interaction_date = (
          SELECT r.created_at
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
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
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type IN ('participated_in', 'has_note')
            AND r.is_current = 1
            AND e.is_current = 1
          ORDER BY r.created_at DESC, r.rowid DESC
          LIMIT 1
        ),
        cached_at = CURRENT_TIMESTAMP
      WHERE id = NEW.from_entity_id;
    END;
  `);
}

export async function down(db: Database.Database): Promise<void> {
  // Restore the original (pre-fix) trigger definitions and drop the new one.
  db.exec(`DROP TRIGGER IF EXISTS trg_contact_cache_interaction_insert;`);

  db.exec(`DROP TRIGGER IF EXISTS trg_contact_cache_company_update;`);
  db.exec(`
    CREATE TRIGGER trg_contact_cache_company_update
    AFTER UPDATE ON relations
    WHEN NEW.relation_type = 'works_at'
      AND json_extract(NEW.properties, '$.is_current') = 1
      AND NEW.is_current = 1
    BEGIN
      UPDATE contact_list_cache
      SET
        current_company = (
          SELECT e.name
          FROM entities e
          WHERE e.id = NEW.to_entity_id
        ),
        current_company_id = NEW.to_entity_id,
        current_position = json_extract(NEW.properties, '$.position'),
        cached_at = CURRENT_TIMESTAMP
      WHERE id = NEW.from_entity_id;
    END;
  `);

  db.exec(`DROP TRIGGER IF EXISTS trg_contact_cache_relation_delete;`);
  db.exec(`
    CREATE TRIGGER trg_contact_cache_relation_delete
    AFTER UPDATE ON relations
    WHEN NEW.is_current = 0 AND OLD.is_current = 1
    BEGIN
      UPDATE contact_list_cache
      SET
        primary_email = (
          SELECT json_extract(e.properties, '$.address')
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'has_email'
            AND r.is_current = 1
            AND e.is_current = 1
            AND json_extract(r.properties, '$.is_primary') = 1
          LIMIT 1
        ),
        email_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'has_email'
            AND r.is_current = 1
            AND e.is_current = 1
        ),
        primary_phone = (
          SELECT json_extract(e.properties, '$.number')
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'has_phone'
            AND r.is_current = 1
            AND e.is_current = 1
            AND json_extract(r.properties, '$.is_primary') = 1
          LIMIT 1
        ),
        phone_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'has_phone'
            AND r.is_current = 1
            AND e.is_current = 1
        ),
        tag_count = (
          SELECT COUNT(*)
          FROM relations r
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'tagged_with'
            AND r.is_current = 1
        ),
        tags = (
          SELECT json_group_array(e.name)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'tagged_with'
            AND r.is_current = 1
            AND e.is_current = 1
        ),
        note_count = (
          SELECT COUNT(*)
          FROM relations r
          WHERE r.from_entity_id = NEW.from_entity_id
            AND r.relation_type = 'has_note'
            AND r.is_current = 1
        ),
        cached_at = CURRENT_TIMESTAMP
      WHERE id = NEW.from_entity_id;
    END;
  `);
}
