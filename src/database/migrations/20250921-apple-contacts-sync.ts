/**
 * Migration: Apple Contacts Sync Tables
 * Adds tables for Apple Contacts integration and two-way sync
 */

import { Database } from 'better-sqlite3-multiple-ciphers';
import { logger } from '../../utils/logger';

export async function up(db: Database): Promise<void> {
  logger.info('🔄 Creating Apple Contacts sync tables...');

  db.exec(`
      CREATE TABLE IF NOT EXISTS apple_sync_state (
        id INTEGER PRIMARY KEY,
        last_sync_token TEXT,
        last_sync_time DATETIME,
        sync_in_progress INTEGER DEFAULT 0,
        total_contacts INTEGER DEFAULT 0,
        synced_contacts INTEGER DEFAULT 0,
        sync_direction TEXT DEFAULT 'two-way',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

    -- Sync mapping table - maps PersonalFlow contacts to Apple Contacts
      CREATE TABLE IF NOT EXISTS apple_sync_mapping (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        contact_id INTEGER NOT NULL,
        apple_contact_id TEXT NOT NULL,
        last_synced DATETIME,
        sync_enabled INTEGER DEFAULT 1,
        sync_direction TEXT DEFAULT 'two-way',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
        UNIQUE(contact_id, apple_contact_id)
      );

    -- Sync conflicts table - stores unresolved sync conflicts
      CREATE TABLE IF NOT EXISTS apple_sync_conflicts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        contact_id INTEGER,
        apple_contact_id TEXT,
        field TEXT NOT NULL,
        local_value TEXT,
        remote_value TEXT,
        similarity_score REAL,
        resolved INTEGER DEFAULT 0,
        resolution TEXT,
        resolved_by TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        resolved_at DATETIME,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      );

    -- Sync configuration table - stores user preferences
      CREATE TABLE IF NOT EXISTS apple_sync_config (
        id INTEGER PRIMARY KEY,
        sync_enabled INTEGER DEFAULT 0,
        sync_direction TEXT DEFAULT 'import',
        conflict_resolution TEXT DEFAULT 'manual',
        duplicate_threshold REAL DEFAULT 0.85,
        included_fields TEXT,
        excluded_fields TEXT,
        sync_groups TEXT,
        batch_size INTEGER DEFAULT 50,
        throttle_ms INTEGER DEFAULT 1000,
        privacy_mode TEXT DEFAULT 'strict',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

    -- Sync history table - audit trail of sync operations
      CREATE TABLE IF NOT EXISTS apple_sync_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sync_type TEXT NOT NULL,
        sync_direction TEXT,
        started_at DATETIME NOT NULL,
        completed_at DATETIME,
        imported_count INTEGER DEFAULT 0,
        exported_count INTEGER DEFAULT 0,
        updated_count INTEGER DEFAULT 0,
        conflict_count INTEGER DEFAULT 0,
        error_count INTEGER DEFAULT 0,
        status TEXT DEFAULT 'in_progress',
        error_message TEXT,
        metadata TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

    -- Add Apple Contact fields to contacts table
    ALTER TABLE contacts ADD COLUMN apple_contact_id TEXT;
    ALTER TABLE contacts ADD COLUMN apple_sync_enabled INTEGER DEFAULT 0;
    ALTER TABLE contacts ADD COLUMN last_apple_sync DATETIME;

    -- Create indexes for performance
      CREATE INDEX IF NOT EXISTS idx_sync_mapping_contact
      ON apple_sync_mapping(contact_id);

      CREATE INDEX IF NOT EXISTS idx_sync_mapping_apple
      ON apple_sync_mapping(apple_contact_id);

      CREATE INDEX IF NOT EXISTS idx_sync_conflicts_unresolved
      ON apple_sync_conflicts(resolved)
      WHERE resolved = 0;

      CREATE INDEX IF NOT EXISTS idx_sync_history_status
      ON apple_sync_history(status, created_at DESC);

      CREATE INDEX IF NOT EXISTS idx_contacts_apple_id
      ON contacts(apple_contact_id)
      WHERE apple_contact_id IS NOT NULL;

      -- Insert default configuration
      INSERT OR IGNORE INTO apple_sync_config (id)
      VALUES (1);

      -- Insert initial sync state
      INSERT OR IGNORE INTO apple_sync_state (id)
      VALUES (1);
  `);

  logger.info('✅ Apple Contacts sync tables created successfully');
}

export async function down(db: Database): Promise<void> {
  logger.info('🔄 Rolling back Apple Contacts sync tables...');

  db.exec(`
    -- Drop indexes
    DROP INDEX IF EXISTS idx_contacts_apple_id;
    DROP INDEX IF EXISTS idx_sync_history_status;
    DROP INDEX IF EXISTS idx_sync_conflicts_unresolved;
    DROP INDEX IF EXISTS idx_sync_mapping_apple;
    DROP INDEX IF EXISTS idx_sync_mapping_contact;

    -- Drop tables
    DROP TABLE IF EXISTS apple_sync_history;
    DROP TABLE IF EXISTS apple_sync_config;
    DROP TABLE IF EXISTS apple_sync_conflicts;
    DROP TABLE IF EXISTS apple_sync_mapping;
    DROP TABLE IF EXISTS apple_sync_state;
  `);

  // Note: We cannot easily remove columns from contacts table in SQLite
  // Would need to recreate the table without those columns

  logger.info('✅ Apple Contacts sync tables rolled back successfully');
}