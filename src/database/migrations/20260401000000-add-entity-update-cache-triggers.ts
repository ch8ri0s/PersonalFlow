// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Migration: Add Entity Update/Delete Cache Triggers
 *
 * Extends contact_list_cache with triggers that fire when related entities
 * (Company, Email, Phone, Tag) are renamed or soft-deleted. The original
 * migration (20251008000000) only covered contact entity and relation changes.
 *
 * Fixes: stale cache when a company is renamed, email/phone/tag entities
 * are deleted, or tag names change.
 */

export async function up(db: Database.Database): Promise<void> {
  console.log('Adding entity update/delete cache triggers...');

  // TRIGGER 13: Company entity name update
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS trg_contact_cache_company_name_update
    AFTER UPDATE OF name ON entities
    WHEN NEW.type = 'Company' AND NEW.is_current = 1
    BEGIN
      UPDATE contact_list_cache
      SET
        current_company = NEW.name,
        cached_at = CURRENT_TIMESTAMP
      WHERE current_company_id = NEW.id;
    END;
  `);

  // TRIGGER 14: Company entity soft-delete
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS trg_contact_cache_company_soft_delete
    AFTER UPDATE ON entities
    WHEN NEW.type = 'Company'
      AND NEW.is_current = 0
      AND OLD.is_current = 1
    BEGIN
      UPDATE contact_list_cache
      SET
        current_company = NULL,
        current_company_id = NULL,
        current_position = NULL,
        cached_at = CURRENT_TIMESTAMP
      WHERE current_company_id = NEW.id;
    END;
  `);

  // TRIGGER 15: Email entity soft-delete — recalculate primary_email and email_count
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS trg_contact_cache_email_soft_delete
    AFTER UPDATE ON entities
    WHEN NEW.type = 'Email'
      AND NEW.is_current = 0
      AND OLD.is_current = 1
    BEGIN
      UPDATE contact_list_cache
      SET
        primary_email = (
          SELECT e.name
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = contact_list_cache.id
            AND r.relation_type = 'has_email'
            AND r.is_current = 1
            AND e.is_current = 1
          ORDER BY json_extract(r.properties, '$.is_primary') DESC, e.created_at ASC
          LIMIT 1
        ),
        email_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = contact_list_cache.id
            AND r.relation_type = 'has_email'
            AND r.is_current = 1
            AND e.is_current = 1
        ),
        cached_at = CURRENT_TIMESTAMP
      WHERE id IN (
        SELECT r.from_entity_id
        FROM relations r
        WHERE r.to_entity_id = NEW.id
          AND r.relation_type = 'has_email'
          AND r.is_current = 1
      );
    END;
  `);

  // TRIGGER 16: Phone entity soft-delete — recalculate primary_phone and phone_count
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS trg_contact_cache_phone_soft_delete
    AFTER UPDATE ON entities
    WHEN NEW.type = 'Phone'
      AND NEW.is_current = 0
      AND OLD.is_current = 1
    BEGIN
      UPDATE contact_list_cache
      SET
        primary_phone = (
          SELECT e.name
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = contact_list_cache.id
            AND r.relation_type = 'has_phone'
            AND r.is_current = 1
            AND e.is_current = 1
          ORDER BY json_extract(r.properties, '$.is_primary') DESC, e.created_at ASC
          LIMIT 1
        ),
        phone_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = contact_list_cache.id
            AND r.relation_type = 'has_phone'
            AND r.is_current = 1
            AND e.is_current = 1
        ),
        cached_at = CURRENT_TIMESTAMP
      WHERE id IN (
        SELECT r.from_entity_id
        FROM relations r
        WHERE r.to_entity_id = NEW.id
          AND r.relation_type = 'has_phone'
          AND r.is_current = 1
      );
    END;
  `);

  // TRIGGER 17: Tag entity name update — recalculate tags JSON array
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS trg_contact_cache_tag_name_update
    AFTER UPDATE OF name ON entities
    WHEN NEW.type = 'Tag' AND NEW.is_current = 1
    BEGIN
      UPDATE contact_list_cache
      SET
        tags = (
          SELECT json_group_array(e.name)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = contact_list_cache.id
            AND r.relation_type = 'tagged_with'
            AND r.is_current = 1
            AND e.is_current = 1
        ),
        cached_at = CURRENT_TIMESTAMP
      WHERE id IN (
        SELECT r.from_entity_id
        FROM relations r
        WHERE r.to_entity_id = NEW.id
          AND r.relation_type = 'tagged_with'
          AND r.is_current = 1
      );
    END;
  `);

  // TRIGGER 18: Tag entity soft-delete — recalculate tags and tag_count
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS trg_contact_cache_tag_soft_delete
    AFTER UPDATE ON entities
    WHEN NEW.type = 'Tag'
      AND NEW.is_current = 0
      AND OLD.is_current = 1
    BEGIN
      UPDATE contact_list_cache
      SET
        tag_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = contact_list_cache.id
            AND r.relation_type = 'tagged_with'
            AND r.is_current = 1
            AND e.is_current = 1
        ),
        tags = (
          SELECT json_group_array(e.name)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = contact_list_cache.id
            AND r.relation_type = 'tagged_with'
            AND r.is_current = 1
            AND e.is_current = 1
        ),
        cached_at = CURRENT_TIMESTAMP
      WHERE id IN (
        SELECT r.from_entity_id
        FROM relations r
        WHERE r.to_entity_id = NEW.id
          AND r.relation_type = 'tagged_with'
          AND r.is_current = 1
      );
    END;
  `);

  console.log('  Entity update/delete cache triggers created');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping entity update/delete cache triggers...');

  db.exec(`
    DROP TRIGGER IF EXISTS trg_contact_cache_company_name_update;
    DROP TRIGGER IF EXISTS trg_contact_cache_company_soft_delete;
    DROP TRIGGER IF EXISTS trg_contact_cache_email_soft_delete;
    DROP TRIGGER IF EXISTS trg_contact_cache_phone_soft_delete;
    DROP TRIGGER IF EXISTS trg_contact_cache_tag_name_update;
    DROP TRIGGER IF EXISTS trg_contact_cache_tag_soft_delete;
  `);

  console.log('  Entity update/delete cache triggers removed');
}
