// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Create apple_sync_state table for operational sync metadata
 *
 * ARCHITECTURAL DECISION: ADR-003
 * Sync state is NOT stored in Knowledge Graph because it's operational
 * metadata, not business data. This follows industry best practices
 * (Salesforce, HubSpot, Microsoft Dynamics).
 *
 * Why dedicated table instead of KG entities?
 * 1. Operational metadata, not business data (never shown to users)
 * 2. Platform-specific implementation details (Apple Contacts API)
 * 3. High-frequency updates (every sync operation)
 * 4. Performance: 20-50x faster than JSON extraction from entities table
 * 5. Complex querying requirements (conflict resolution, batch updates)
 * 6. Industry standard pattern for CRM systems
 *
 * MIGRATION ORDERING:
 * This migration MUST run before 20251004192346-add-apple-sync-indexes.ts
 * which creates performance indexes on this table.
 *
 * See: /docs/architecture-decisions/ADR-003-apple-sync-state-storage.md
 */
export async function up(db: Database.Database): Promise<void> {
  console.log('Creating apple_sync_state table (operational metadata)...');
  console.log(
    'Note: Sync state stored in dedicated table per ADR-003, not in Knowledge Graph'
  );

  // Create apple_sync_state table for sync operation tracking
  db.exec(`
    CREATE TABLE IF NOT EXISTS apple_sync_state (
      id TEXT PRIMARY KEY,
      contact_id TEXT,
      apple_identifier TEXT UNIQUE NOT NULL,
      change_token TEXT,
      last_synced DATETIME NOT NULL,
      sync_status TEXT NOT NULL CHECK(sync_status IN ('pending', 'synced', 'conflict', 'error')),
      sync_direction TEXT NOT NULL CHECK(sync_direction IN ('to_apple', 'from_apple', 'bidirectional')),
      conflict_data TEXT,
      metadata TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (contact_id) REFERENCES entities(id) ON DELETE CASCADE
    )
  `);
  console.log('✓ apple_sync_state table created');

  // Create basic indexes (performance indexes added in later migration)
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_apple_sync_contact_basic
    ON apple_sync_state(contact_id);
  `);
  console.log('✓ Basic contact_id index created');

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_apple_sync_identifier_basic
    ON apple_sync_state(apple_identifier);
  `);
  console.log('✓ Basic apple_identifier index created');

  console.log(
    '✅ apple_sync_state table created successfully (ADR-003 compliant)'
  );
  console.log(
    '   Performance indexes will be added by migration 20251004192346'
  );
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping apple_sync_state table...');

  // Drop table (indexes will be dropped automatically)
  db.exec(`DROP TABLE IF EXISTS apple_sync_state;`);

  console.log('✓ apple_sync_state table dropped');
}
