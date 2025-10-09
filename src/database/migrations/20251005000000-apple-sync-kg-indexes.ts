/**
 * Migration: Apple Contacts Sync - Knowledge Graph Indexes
 *
 * Creates KG-compliant indexes for SyncState and SyncConfig entities
 * to optimize sync state queries.
 *
 * KNOWLEDGE GRAPH ARCHITECTURE:
 * - No custom tables, sync state stored as entities
 * - Uses JSON property extraction for indexed queries
 * - Indexes on relationships for fast traversal
 */

import Database from 'better-sqlite3';

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating Knowledge Graph indexes for Apple Contacts sync...');

  // Index for SyncState entities by apple_identifier
  // Used in: getSyncState(), saveSyncState() to find existing state
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_sync_state_apple_id
    ON entities(json_extract(properties, '$.apple_identifier'))
    WHERE type = 'SyncState';
  `);
  console.log('  ✓ Created index: idx_entities_sync_state_apple_id');

  // Index for SyncState entities by contact_id
  // Used in: finding all sync states for a contact
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_sync_state_contact_id
    ON entities(json_extract(properties, '$.contact_id'))
    WHERE type = 'SyncState';
  `);
  console.log('  ✓ Created index: idx_entities_sync_state_contact_id');

  // Index for SyncState entities by sync_status
  // Used in: getSyncStates() with status filter
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_sync_state_status
    ON entities(json_extract(properties, '$.sync_status'))
    WHERE type = 'SyncState';
  `);
  console.log('  ✓ Created index: idx_entities_sync_state_status');

  // Index for SyncState entities by last_synced timestamp
  // Used in: finding stale sync states for re-sync
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_sync_state_last_synced
    ON entities(json_extract(properties, '$.last_synced'))
    WHERE type = 'SyncState';
  `);
  console.log('  ✓ Created index: idx_entities_sync_state_last_synced');

  // Index for has_sync_state relationships
  // Used in: traversing from Contact to SyncState
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_relations_has_sync_state
    ON relations(from_entity_id, relation_type)
    WHERE relation_type = 'has_sync_state';
  `);
  console.log('  ✓ Created index: idx_relations_has_sync_state');

  // Index for SyncConfig entities by user_id
  // Used in: loading user-specific sync configuration
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_sync_config_user_id
    ON entities(json_extract(properties, '$.user_id'))
    WHERE type = 'SyncConfig';
  `);
  console.log('  ✓ Created index: idx_entities_sync_config_user_id');

  console.log('✅ Apple Contacts sync KG indexes created successfully');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping Apple Contacts sync KG indexes...');

  db.exec('DROP INDEX IF EXISTS idx_entities_sync_state_apple_id;');
  db.exec('DROP INDEX IF EXISTS idx_entities_sync_state_contact_id;');
  db.exec('DROP INDEX IF EXISTS idx_entities_sync_state_status;');
  db.exec('DROP INDEX IF EXISTS idx_entities_sync_state_last_synced;');
  db.exec('DROP INDEX IF EXISTS idx_relations_has_sync_state;');
  db.exec('DROP INDEX IF EXISTS idx_entities_sync_config_user_id;');

  console.log('✅ Apple Contacts sync KG indexes dropped');
}
