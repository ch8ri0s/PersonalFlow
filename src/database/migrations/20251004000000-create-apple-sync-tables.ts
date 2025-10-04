import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating Apple Contacts sync tables...');

  // Create apple_sync_state table
  db.exec(`
    CREATE TABLE IF NOT EXISTS apple_sync_state (
      id TEXT PRIMARY KEY,
      contact_id TEXT REFERENCES entities(id) ON DELETE CASCADE,
      apple_identifier TEXT UNIQUE NOT NULL,
      change_token TEXT,
      last_synced DATETIME NOT NULL,
      sync_status TEXT NOT NULL CHECK(sync_status IN ('pending', 'synced', 'conflict', 'error')),
      sync_direction TEXT NOT NULL CHECK(sync_direction IN ('to_apple', 'from_apple', 'bidirectional')),
      conflict_data JSON,
      metadata JSON,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Create indexes for performance
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_apple_sync_contact ON apple_sync_state(contact_id);
    CREATE INDEX IF NOT EXISTS idx_apple_sync_status ON apple_sync_state(sync_status);
    CREATE INDEX IF NOT EXISTS idx_apple_sync_identifier ON apple_sync_state(apple_identifier);
    CREATE INDEX IF NOT EXISTS idx_apple_sync_last_synced ON apple_sync_state(last_synced DESC);
    CREATE INDEX IF NOT EXISTS idx_apple_sync_direction ON apple_sync_state(sync_direction);
  `);

  // Create apple_sync_config table for storing sync settings
  db.exec(`
    CREATE TABLE IF NOT EXISTS apple_sync_config (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      sync_enabled BOOLEAN DEFAULT 0,
      auto_sync_interval INTEGER DEFAULT 3600000,
      conflict_resolution TEXT DEFAULT 'manual' CHECK(conflict_resolution IN ('prefer_local', 'prefer_apple', 'manual', 'newest')),
      sync_direction TEXT DEFAULT 'bidirectional' CHECK(sync_direction IN ('to_apple', 'from_apple', 'bidirectional')),
      auto_deduplicate BOOLEAN DEFAULT 1,
      create_missing BOOLEAN DEFAULT 1,
      last_full_sync DATETIME,
      metadata JSON,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Create apple_sync_log table for audit trail
  db.exec(`
    CREATE TABLE IF NOT EXISTS apple_sync_log (
      id TEXT PRIMARY KEY,
      sync_state_id TEXT REFERENCES apple_sync_state(id) ON DELETE CASCADE,
      operation TEXT NOT NULL CHECK(operation IN ('create', 'update', 'delete', 'conflict', 'error')),
      direction TEXT NOT NULL CHECK(direction IN ('to_apple', 'from_apple')),
      details JSON,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_apple_sync_log_state ON apple_sync_log(sync_state_id);
    CREATE INDEX IF NOT EXISTS idx_apple_sync_log_operation ON apple_sync_log(operation);
    CREATE INDEX IF NOT EXISTS idx_apple_sync_log_created ON apple_sync_log(created_at DESC);
  `);

  console.log('Apple Contacts sync tables created successfully');
  console.log('✓ apple_sync_state table (sync state tracking)');
  console.log('✓ apple_sync_config table (sync configuration)');
  console.log('✓ apple_sync_log table (audit trail)');
  console.log('✓ Performance indexes created');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping Apple Contacts sync tables...');

  db.exec(`
    DROP TABLE IF EXISTS apple_sync_log;
    DROP TABLE IF EXISTS apple_sync_config;
    DROP TABLE IF EXISTS apple_sync_state;
  `);

  console.log('Apple Contacts sync tables dropped');
}
