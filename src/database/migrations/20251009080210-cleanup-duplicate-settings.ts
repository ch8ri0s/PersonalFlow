// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: cleanup-duplicate-settings
 * Created at: 2025-10-09T08:02:10.258Z
 */
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  // Step 1: Find and delete duplicate settings, keeping only the most recent one for each key
  db.exec(`
    -- Create temporary table to identify which settings to keep
    CREATE TEMP TABLE settings_to_keep AS
    SELECT
      id,
      type,
      name,
      properties,
      MAX(created_at) as latest_created
    FROM entities
    WHERE type = 'Setting'
    GROUP BY json_extract(properties, '$.key'), COALESCE(json_extract(properties, '$.user_id'), 'NULL');

    -- Delete duplicate settings (older ones)
    DELETE FROM entities
    WHERE id IN (
      SELECT e.id
      FROM entities e
      WHERE e.type = 'Setting'
        AND e.id NOT IN (SELECT id FROM settings_to_keep)
    );

    -- Clean up temp table
    DROP TABLE settings_to_keep;

    -- Step 2: Create a unique index on (key, user_id) to prevent future duplicates
    -- We use COALESCE to handle NULL user_id values properly
    CREATE UNIQUE INDEX IF NOT EXISTS idx_settings_unique_key_user
    ON entities(
      json_extract(properties, '$.key'),
      COALESCE(json_extract(properties, '$.user_id'), 'NULL')
    )
    WHERE type = 'Setting';
  `);

  // eslint-disable-next-line no-console
  console.log(
    '[MIGRATION] Cleaned up duplicate settings and added unique constraint'
  );
}

export async function down(db: Database.Database): Promise<void> {
  // Remove the unique index
  db.exec(`
    DROP INDEX IF EXISTS idx_settings_unique_key_user;
  `);

  // eslint-disable-next-line no-console
  console.log('[MIGRATION] Removed unique constraint on settings');
}
