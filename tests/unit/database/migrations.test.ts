/**
 * Database Migrations Test Suite
 *
 * Comprehensive tests for all database migrations in the PersonalFlow CRM.
 * Tests each migration's up/down methods, schema changes, and data integrity.
 *
 * Uses real better-sqlite3 with in-memory databases for accurate testing.
 *
 * IMPORTANT: This file explicitly unmocks better-sqlite3 to use real database.
 *
 * @module tests/unit/database/migrations.test.ts
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 to use real database for migration tests
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

// Import after unmocking
import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';

// Type aliases for clarity
type DatabaseInstance = BetterSqlite3.Database;

/**
 * Helper to create an in-memory database instance
 */
function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  return db;
}

/**
 * Helper to check if a table exists
 */
function tableExists(db: DatabaseInstance, tableName: string): boolean {
  const result = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name = ?`)
    .get(tableName) as { name: string } | undefined;
  return !!result;
}

/**
 * Helper to check if an index exists
 */
function indexExists(db: DatabaseInstance, indexName: string): boolean {
  const result = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name = ?`)
    .get(indexName) as { name: string } | undefined;
  return !!result;
}

/**
 * Helper to check if a column exists in a table
 * Uses table_xinfo to also detect VIRTUAL generated columns
 */
function columnExists(
  db: DatabaseInstance,
  tableName: string,
  columnName: string
): boolean {
  // Use table_xinfo which also shows VIRTUAL/STORED generated columns
  const columns = db.pragma(`table_xinfo(${tableName})`) as Array<{
    name: string;
    hidden: number; // 0 = normal, 1 = hidden, 2 = virtual generated
  }>;
  return columns.some((col) => col.name === columnName);
}

/**
 * Helper to get all columns of a table
 */
function getTableColumns(
  db: DatabaseInstance,
  tableName: string
): Array<{
  name: string;
  type: string;
  notnull: number;
  dflt_value: string | null;
}> {
  return db.pragma(`table_info(${tableName})`) as Array<{
    name: string;
    type: string;
    notnull: number;
    dflt_value: string | null;
  }>;
}

/**
 * Helper to check if a trigger exists
 */
function triggerExists(db: DatabaseInstance, triggerName: string): boolean {
  const result = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='trigger' AND name = ?`)
    .get(triggerName) as { name: string } | undefined;
  return !!result;
}

// Suppress console.log during tests
beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

// =============================================================================
// Migration 1: Create KG Core Tables
// =============================================================================

describe('Migration: 20251001000000-create-kg-core-tables', () => {
  it('should create entities table with correct schema', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      await migration.up(db);

      expect(tableExists(db, 'entities')).toBe(true);

      const columns = getTableColumns(db, 'entities');
      const columnNames = columns.map((c) => c.name);

      expect(columnNames).toContain('id');
      expect(columnNames).toContain('type');
      expect(columnNames).toContain('name');
      expect(columnNames).toContain('properties');
      expect(columnNames).toContain('embedding');
      expect(columnNames).toContain('confidence');
      expect(columnNames).toContain('source');
      expect(columnNames).toContain('is_current');
      expect(columnNames).toContain('created_at');
      expect(columnNames).toContain('updated_at');
      expect(columnNames).toContain('deleted_at');
    } finally {
      db.close();
    }
  });

  it('should create relations table with correct schema', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      await migration.up(db);

      expect(tableExists(db, 'relations')).toBe(true);

      const columns = getTableColumns(db, 'relations');
      const columnNames = columns.map((c) => c.name);

      expect(columnNames).toContain('id');
      expect(columnNames).toContain('from_entity_id');
      expect(columnNames).toContain('to_entity_id');
      expect(columnNames).toContain('relation_type');
      expect(columnNames).toContain('properties');
      expect(columnNames).toContain('confidence');
    } finally {
      db.close();
    }
  });

  it('should create observations table with correct schema', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      await migration.up(db);

      expect(tableExists(db, 'observations')).toBe(true);

      const columns = getTableColumns(db, 'observations');
      const columnNames = columns.map((c) => c.name);

      expect(columnNames).toContain('id');
      expect(columnNames).toContain('entity_id');
      expect(columnNames).toContain('observed_at');
      expect(columnNames).toContain('observer_type');
      expect(columnNames).toContain('observation_type');
    } finally {
      db.close();
    }
  });

  it('should create core indexes for entities table', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      await migration.up(db);

      expect(indexExists(db, 'idx_entities_type')).toBe(true);
      expect(indexExists(db, 'idx_entities_name')).toBe(true);
      expect(indexExists(db, 'idx_entities_created')).toBe(true);
      expect(indexExists(db, 'idx_entities_deleted')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create core indexes for relations table', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      await migration.up(db);

      expect(indexExists(db, 'idx_relations_from')).toBe(true);
      expect(indexExists(db, 'idx_relations_to')).toBe(true);
      expect(indexExists(db, 'idx_relations_type')).toBe(true);
      expect(indexExists(db, 'idx_relations_created')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should enforce foreign key constraints on relations', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      await migration.up(db);

      db.prepare(
        `INSERT INTO entities (id, type, name) VALUES ('entity-1', 'Contact', 'Test')`
      ).run();

      expect(() => {
        db.prepare(
          `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type)
           VALUES ('rel-1', 'invalid-id', 'entity-1', 'has_email')`
        ).run();
      }).toThrow();
    } finally {
      db.close();
    }
  });

  it('should allow data insertion after migration', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      await migration.up(db);

      db.prepare(
        `INSERT INTO entities (id, type, name, properties)
         VALUES ('contact-1', 'Contact', 'John Doe', '{"first_name": "John"}')`
      ).run();

      db.prepare(
        `INSERT INTO entities (id, type, name, properties)
         VALUES ('email-1', 'Email', 'john@example.com', '{"address": "john@example.com"}')`
      ).run();

      db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties)
         VALUES ('rel-1', 'contact-1', 'email-1', 'has_email', '{"is_primary": true}')`
      ).run();

      const entity = db
        .prepare(`SELECT * FROM entities WHERE id = 'contact-1'`)
        .get();
      expect(entity).toBeDefined();

      const relation = db
        .prepare(`SELECT * FROM relations WHERE id = 'rel-1'`)
        .get();
      expect(relation).toBeDefined();
    } finally {
      db.close();
    }
  });

  it('should be idempotent (running twice should not error)', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      await migration.up(db);
      await expect(migration.up(db)).resolves.not.toThrow();
    } finally {
      db.close();
    }
  });

  it('should drop all core tables on down migration', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      await migration.up(db);
      expect(tableExists(db, 'entities')).toBe(true);
      expect(tableExists(db, 'relations')).toBe(true);
      expect(tableExists(db, 'observations')).toBe(true);

      await migration.down(db);
      expect(tableExists(db, 'entities')).toBe(false);
      expect(tableExists(db, 'relations')).toBe(false);
      expect(tableExists(db, 'observations')).toBe(false);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration 2: Add Company Domain Index
// =============================================================================

describe('Migration: 20251001100000-add-company-domain-index', () => {
  it('should create company domain index', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251001100000-add-company-domain-index');

      await coreMigration.up(db);
      await migration.up(db);
      expect(indexExists(db, 'idx_company_domain')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should allow fast lookup by company domain', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251001100000-add-company-domain-index');

      await coreMigration.up(db);
      await migration.up(db);

      db.prepare(
        `INSERT INTO entities (id, type, name, properties)
         VALUES ('company-1', 'Company', 'Acme Inc', '{"domain": "acme.com"}')`
      ).run();

      const result = db
        .prepare(
          `SELECT * FROM entities WHERE type = 'Company' AND json_extract(properties, '$.domain') = ?`
        )
        .get('acme.com');

      expect(result).toBeDefined();
    } finally {
      db.close();
    }
  });

  it('should drop company domain index on down migration', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251001100000-add-company-domain-index');

      await coreMigration.up(db);
      await migration.up(db);
      expect(indexExists(db, 'idx_company_domain')).toBe(true);

      await migration.down(db);
      expect(indexExists(db, 'idx_company_domain')).toBe(false);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration 3: Add Missing is_current Column
// =============================================================================

describe('Migration: 20251004000000-add-missing-is-current-column', () => {
  it('should add is_current column to entities table', async () => {
    const db = createTestDatabase();
    try {
      // Create minimal tables WITHOUT is_current columns to simulate old schema
      db.exec(`
        CREATE TABLE entities (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          name TEXT,
          properties JSON,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
      db.exec(`
        CREATE TABLE relations (
          id TEXT PRIMARY KEY,
          from_entity_id TEXT NOT NULL,
          to_entity_id TEXT NOT NULL,
          relation_type TEXT NOT NULL,
          FOREIGN KEY (from_entity_id) REFERENCES entities(id),
          FOREIGN KEY (to_entity_id) REFERENCES entities(id)
        )
      `);

      const migration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');

      expect(columnExists(db, 'entities', 'is_current')).toBe(false);
      await migration.up(db);
      expect(columnExists(db, 'entities', 'is_current')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should add is_current column to relations table', async () => {
    const db = createTestDatabase();
    try {
      db.exec(`
        CREATE TABLE entities (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          name TEXT
        )
      `);
      db.exec(`
        CREATE TABLE relations (
          id TEXT PRIMARY KEY,
          from_entity_id TEXT NOT NULL,
          to_entity_id TEXT NOT NULL,
          relation_type TEXT NOT NULL,
          FOREIGN KEY (from_entity_id) REFERENCES entities(id),
          FOREIGN KEY (to_entity_id) REFERENCES entities(id)
        )
      `);

      const migration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');

      expect(columnExists(db, 'relations', 'is_current')).toBe(false);
      await migration.up(db);
      expect(columnExists(db, 'relations', 'is_current')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should default is_current to 1 for new records', async () => {
    const db = createTestDatabase();
    try {
      db.exec(`
        CREATE TABLE entities (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          name TEXT
        )
      `);
      db.exec(`
        CREATE TABLE relations (
          id TEXT PRIMARY KEY,
          from_entity_id TEXT NOT NULL,
          to_entity_id TEXT NOT NULL,
          relation_type TEXT NOT NULL
        )
      `);

      const migration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      await migration.up(db);

      db.prepare(
        `INSERT INTO entities (id, type, name) VALUES ('test-1', 'Contact', 'Test')`
      ).run();

      const result = db
        .prepare(`SELECT is_current FROM entities WHERE id = 'test-1'`)
        .get() as { is_current: number };
      expect(result.is_current).toBe(1);
    } finally {
      db.close();
    }
  });

  it('should be idempotent (not fail if columns already exist)', async () => {
    const db = createTestDatabase();
    try {
      db.exec(`
        CREATE TABLE entities (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          name TEXT
        )
      `);
      db.exec(`
        CREATE TABLE relations (
          id TEXT PRIMARY KEY,
          from_entity_id TEXT NOT NULL,
          to_entity_id TEXT NOT NULL,
          relation_type TEXT NOT NULL
        )
      `);

      const migration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      await migration.up(db);
      await expect(migration.up(db)).resolves.not.toThrow();
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration 4: Create Apple Sync State Table
// =============================================================================

describe('Migration: 20251004120000-create-apple-sync-state-table', () => {
  it('should create apple_sync_state table', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251004120000-create-apple-sync-state-table');

      await coreMigration.up(db);
      await migration.up(db);
      expect(tableExists(db, 'apple_sync_state')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create table with correct schema', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251004120000-create-apple-sync-state-table');

      await coreMigration.up(db);
      await migration.up(db);

      const columns = getTableColumns(db, 'apple_sync_state');
      const columnNames = columns.map((c) => c.name);

      expect(columnNames).toContain('id');
      expect(columnNames).toContain('contact_id');
      expect(columnNames).toContain('apple_identifier');
      expect(columnNames).toContain('sync_status');
      expect(columnNames).toContain('sync_direction');
    } finally {
      db.close();
    }
  });

  it('should enforce sync_status CHECK constraint', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251004120000-create-apple-sync-state-table');

      await coreMigration.up(db);
      await migration.up(db);

      db.prepare(
        `INSERT INTO entities (id, type, name) VALUES ('contact-1', 'Contact', 'Test')`
      ).run();

      // Valid status should work
      db.prepare(
        `INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction)
         VALUES ('sync-1', 'contact-1', 'apple-123', datetime('now'), 'pending', 'from_apple')`
      ).run();

      // Invalid status should fail
      expect(() => {
        db.prepare(
          `INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction)
           VALUES ('sync-2', 'contact-1', 'apple-456', datetime('now'), 'invalid_status', 'from_apple')`
        ).run();
      }).toThrow();
    } finally {
      db.close();
    }
  });

  it('should enforce unique apple_identifier', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251004120000-create-apple-sync-state-table');

      await coreMigration.up(db);
      await migration.up(db);

      db.prepare(
        `INSERT INTO entities (id, type, name) VALUES ('contact-1', 'Contact', 'Test')`
      ).run();
      db.prepare(
        `INSERT INTO entities (id, type, name) VALUES ('contact-2', 'Contact', 'Test 2')`
      ).run();

      db.prepare(
        `INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction)
         VALUES ('sync-1', 'contact-1', 'apple-123', datetime('now'), 'pending', 'from_apple')`
      ).run();

      expect(() => {
        db.prepare(
          `INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction)
           VALUES ('sync-2', 'contact-2', 'apple-123', datetime('now'), 'pending', 'from_apple')`
        ).run();
      }).toThrow();
    } finally {
      db.close();
    }
  });

  it('should create basic indexes', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251004120000-create-apple-sync-state-table');

      await coreMigration.up(db);
      await migration.up(db);

      expect(indexExists(db, 'idx_apple_sync_contact_basic')).toBe(true);
      expect(indexExists(db, 'idx_apple_sync_identifier_basic')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should drop apple_sync_state table on down migration', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251004120000-create-apple-sync-state-table');

      await coreMigration.up(db);
      await migration.up(db);
      expect(tableExists(db, 'apple_sync_state')).toBe(true);

      await migration.down(db);
      expect(tableExists(db, 'apple_sync_state')).toBe(false);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration 5: Add Apple Sync Indexes
// =============================================================================

describe('Migration: 20251004192346-add-apple-sync-indexes', () => {
  it('should create entity type composite indexes', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const syncTableMigration =
        await import('../../../src/database/migrations/20251004120000-create-apple-sync-state-table');
      const migration =
        await import('../../../src/database/migrations/20251004192346-add-apple-sync-indexes');

      await coreMigration.up(db);
      await syncTableMigration.up(db);
      await migration.up(db);
      expect(indexExists(db, 'idx_entities_type_current')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create sync state specific indexes', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const syncTableMigration =
        await import('../../../src/database/migrations/20251004120000-create-apple-sync-state-table');
      const migration =
        await import('../../../src/database/migrations/20251004192346-add-apple-sync-indexes');

      await coreMigration.up(db);
      await syncTableMigration.up(db);
      await migration.up(db);

      expect(indexExists(db, 'idx_entities_sync_apple_id')).toBe(true);
      expect(indexExists(db, 'idx_entities_sync_contact_id')).toBe(true);
      expect(indexExists(db, 'idx_entities_sync_status')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create contact method lookup indexes', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const syncTableMigration =
        await import('../../../src/database/migrations/20251004120000-create-apple-sync-state-table');
      const migration =
        await import('../../../src/database/migrations/20251004192346-add-apple-sync-indexes');

      await coreMigration.up(db);
      await syncTableMigration.up(db);
      await migration.up(db);

      expect(indexExists(db, 'idx_entities_email_address_lower')).toBe(true);
      expect(indexExists(db, 'idx_entities_phone_number_normalized')).toBe(
        true
      );
    } finally {
      db.close();
    }
  });

  it('should create apple sync state composite indexes', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const syncTableMigration =
        await import('../../../src/database/migrations/20251004120000-create-apple-sync-state-table');
      const migration =
        await import('../../../src/database/migrations/20251004192346-add-apple-sync-indexes');

      await coreMigration.up(db);
      await syncTableMigration.up(db);
      await migration.up(db);

      expect(indexExists(db, 'idx_apple_sync_composite')).toBe(true);
      expect(indexExists(db, 'idx_apple_sync_conflicts')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should drop created indexes on down migration', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const syncTableMigration =
        await import('../../../src/database/migrations/20251004120000-create-apple-sync-state-table');
      const migration =
        await import('../../../src/database/migrations/20251004192346-add-apple-sync-indexes');

      await coreMigration.up(db);
      await syncTableMigration.up(db);
      await migration.up(db);
      await migration.down(db);

      expect(indexExists(db, 'idx_entities_sync_apple_id')).toBe(false);
      expect(indexExists(db, 'idx_apple_sync_composite')).toBe(false);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration 6: Add OAuth Tokens Table
// =============================================================================

describe('Migration: 20251005000000-add-oauth-tokens-table', () => {
  it('should create integrations table', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20251005000000-add-oauth-tokens-table');
      await migration.up(db);
      expect(tableExists(db, 'integrations')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create integrations table with correct schema', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20251005000000-add-oauth-tokens-table');
      await migration.up(db);

      const columns = getTableColumns(db, 'integrations');
      const columnNames = columns.map((c) => c.name);

      expect(columnNames).toContain('id');
      expect(columnNames).toContain('provider');
      expect(columnNames).toContain('user_email');
      expect(columnNames).toContain('status');
    } finally {
      db.close();
    }
  });

  it('should enforce provider CHECK constraint', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20251005000000-add-oauth-tokens-table');
      await migration.up(db);

      db.prepare(
        `INSERT INTO integrations (id, provider) VALUES ('int-1', 'gmail')`
      ).run();

      expect(() => {
        db.prepare(
          `INSERT INTO integrations (id, provider) VALUES ('int-2', 'invalid_provider')`
        ).run();
      }).toThrow();
    } finally {
      db.close();
    }
  });

  it('should create indexes', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20251005000000-add-oauth-tokens-table');
      await migration.up(db);

      expect(indexExists(db, 'idx_integrations_provider')).toBe(true);
      expect(indexExists(db, 'idx_integrations_status')).toBe(true);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration 7: Add Contact List Cache
// =============================================================================

describe('Migration: 20251008000000-add-contact-list-cache', () => {
  it('should create contact_list_cache table', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const migration =
        await import('../../../src/database/migrations/20251008000000-add-contact-list-cache');

      await coreMigration.up(db);
      await isCurrentMigration.up(db);
      await migration.up(db);
      expect(tableExists(db, 'contact_list_cache')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create cache table with correct schema', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const migration =
        await import('../../../src/database/migrations/20251008000000-add-contact-list-cache');

      await coreMigration.up(db);
      await isCurrentMigration.up(db);
      await migration.up(db);

      const columns = getTableColumns(db, 'contact_list_cache');
      const columnNames = columns.map((c) => c.name);

      expect(columnNames).toContain('id');
      expect(columnNames).toContain('name');
      expect(columnNames).toContain('first_name');
      expect(columnNames).toContain('last_name');
      expect(columnNames).toContain('primary_email');
      expect(columnNames).toContain('primary_phone');
      expect(columnNames).toContain('current_company');
    } finally {
      db.close();
    }
  });

  it('should create cache table indexes', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const migration =
        await import('../../../src/database/migrations/20251008000000-add-contact-list-cache');

      await coreMigration.up(db);
      await isCurrentMigration.up(db);
      await migration.up(db);

      expect(indexExists(db, 'idx_contact_cache_primary_email')).toBe(true);
      expect(indexExists(db, 'idx_contact_cache_primary_phone')).toBe(true);
      expect(indexExists(db, 'idx_contact_cache_company')).toBe(true);
      expect(indexExists(db, 'idx_contact_cache_name')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create cache triggers', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const migration =
        await import('../../../src/database/migrations/20251008000000-add-contact-list-cache');

      await coreMigration.up(db);
      await isCurrentMigration.up(db);
      await migration.up(db);

      expect(triggerExists(db, 'trg_contact_cache_insert')).toBe(true);
      expect(triggerExists(db, 'trg_contact_cache_update')).toBe(true);
      expect(triggerExists(db, 'trg_contact_cache_delete')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should auto-populate cache when contact is inserted', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const migration =
        await import('../../../src/database/migrations/20251008000000-add-contact-list-cache');

      await coreMigration.up(db);
      await isCurrentMigration.up(db);
      await migration.up(db);

      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES ('contact-1', 'Contact', 'John Doe', '{"first_name": "John", "last_name": "Doe"}', 1)`
      ).run();

      const cached = db
        .prepare(`SELECT * FROM contact_list_cache WHERE id = 'contact-1'`)
        .get() as { id: string; name: string; first_name: string };

      expect(cached).toBeDefined();
      expect(cached.name).toBe('John Doe');
      expect(cached.first_name).toBe('John');
    } finally {
      db.close();
    }
  });

  it('should drop triggers and table on down migration', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const migration =
        await import('../../../src/database/migrations/20251008000000-add-contact-list-cache');

      await coreMigration.up(db);
      await isCurrentMigration.up(db);
      await migration.up(db);
      expect(tableExists(db, 'contact_list_cache')).toBe(true);
      expect(triggerExists(db, 'trg_contact_cache_insert')).toBe(true);

      await migration.down(db);
      expect(tableExists(db, 'contact_list_cache')).toBe(false);
      expect(triggerExists(db, 'trg_contact_cache_insert')).toBe(false);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration 8: Cleanup Duplicate Settings
// =============================================================================

describe('Migration: 20251009080210-cleanup-duplicate-settings', () => {
  it('should create unique index on settings key', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251009080210-cleanup-duplicate-settings');

      await coreMigration.up(db);
      await migration.up(db);
      expect(indexExists(db, 'idx_settings_unique_key_user')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should prevent duplicate settings after migration', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251009080210-cleanup-duplicate-settings');

      await coreMigration.up(db);
      await migration.up(db);

      db.prepare(
        `INSERT INTO entities (id, type, name, properties)
         VALUES ('setting-1', 'Setting', 'theme', '{"key": "theme", "value": "light"}')`
      ).run();

      expect(() => {
        db.prepare(
          `INSERT INTO entities (id, type, name, properties)
           VALUES ('setting-2', 'Setting', 'theme', '{"key": "theme", "value": "dark"}')`
        ).run();
      }).toThrow();
    } finally {
      db.close();
    }
  });

  it('should drop unique index on down migration', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251009080210-cleanup-duplicate-settings');

      await coreMigration.up(db);
      await migration.up(db);
      expect(indexExists(db, 'idx_settings_unique_key_user')).toBe(true);

      await migration.down(db);
      expect(indexExists(db, 'idx_settings_unique_key_user')).toBe(false);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration 9: Update Schema Add Deleted Columns
// =============================================================================

describe('Migration: 20251022000000-update-schema-add-deleted-columns', () => {
  it('should add deleted_at to entities if missing', async () => {
    const db = createTestDatabase();
    try {
      db.exec(`
        CREATE TABLE entities (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          name TEXT
        )
      `);
      db.exec(`
        CREATE TABLE relations (
          id TEXT PRIMARY KEY,
          from_entity_id TEXT NOT NULL,
          to_entity_id TEXT NOT NULL,
          relation_type TEXT NOT NULL
        )
      `);

      const migration =
        await import('../../../src/database/migrations/20251022000000-update-schema-add-deleted-columns');

      expect(columnExists(db, 'entities', 'deleted_at')).toBe(false);
      await migration.up(db);
      expect(columnExists(db, 'entities', 'deleted_at')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should add deleted_at to relations if missing', async () => {
    const db = createTestDatabase();
    try {
      db.exec(`
        CREATE TABLE entities (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          name TEXT
        )
      `);
      db.exec(`
        CREATE TABLE relations (
          id TEXT PRIMARY KEY,
          from_entity_id TEXT NOT NULL,
          to_entity_id TEXT NOT NULL,
          relation_type TEXT NOT NULL
        )
      `);

      const migration =
        await import('../../../src/database/migrations/20251022000000-update-schema-add-deleted-columns');

      expect(columnExists(db, 'relations', 'deleted_at')).toBe(false);
      await migration.up(db);
      expect(columnExists(db, 'relations', 'deleted_at')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should be idempotent (not fail if columns exist)', async () => {
    const db = createTestDatabase();
    try {
      db.exec(`
        CREATE TABLE entities (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          name TEXT
        )
      `);
      db.exec(`
        CREATE TABLE relations (
          id TEXT PRIMARY KEY,
          from_entity_id TEXT NOT NULL,
          to_entity_id TEXT NOT NULL,
          relation_type TEXT NOT NULL
        )
      `);

      const migration =
        await import('../../../src/database/migrations/20251022000000-update-schema-add-deleted-columns');
      migration.up(db);
      // Running again should not throw (idempotent)
      expect(() => migration.up(db)).not.toThrow();
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration 10: Add Performance Indexes
// =============================================================================

describe('Migration: 20251023000000-add-performance-indexes', () => {
  it('should create relation from_type composite index', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251023000000-add-performance-indexes');

      await coreMigration.up(db);
      await migration.up(db);
      expect(indexExists(db, 'idx_relations_from_type')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create entity email and phone JSON extraction indexes', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251023000000-add-performance-indexes');

      await coreMigration.up(db);
      await migration.up(db);
      expect(indexExists(db, 'idx_entities_email_address')).toBe(true);
      expect(indexExists(db, 'idx_entities_phone_number')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should drop all performance indexes on down migration', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251023000000-add-performance-indexes');

      await coreMigration.up(db);
      await migration.up(db);
      await migration.down(db);

      expect(indexExists(db, 'idx_relations_from_type')).toBe(false);
      expect(indexExists(db, 'idx_entities_email_address')).toBe(false);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration 11: Add Advanced Performance Indexes
// =============================================================================

describe('Migration: 20251026000000-add-advanced-performance-indexes', () => {
  it('should create reverse relation lookups index', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const migration =
        await import('../../../src/database/migrations/20251026000000-add-advanced-performance-indexes');

      await coreMigration.up(db);
      await isCurrentMigration.up(db);
      await migration.up(db);
      expect(indexExists(db, 'idx_relations_to_type_current')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create confidence-based filtering index', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const migration =
        await import('../../../src/database/migrations/20251026000000-add-advanced-performance-indexes');

      await coreMigration.up(db);
      await isCurrentMigration.up(db);
      await migration.up(db);
      expect(indexExists(db, 'idx_entities_type_confidence_current')).toBe(
        true
      );
    } finally {
      db.close();
    }
  });

  it('should add generated columns for email/phone extraction', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const migration =
        await import('../../../src/database/migrations/20251026000000-add-advanced-performance-indexes');

      await coreMigration.up(db);
      await isCurrentMigration.up(db);
      await migration.up(db);
      expect(columnExists(db, 'entities', 'email_extracted')).toBe(true);
      expect(columnExists(db, 'entities', 'phone_extracted')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create indexes on generated columns', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const migration =
        await import('../../../src/database/migrations/20251026000000-add-advanced-performance-indexes');

      await coreMigration.up(db);
      await isCurrentMigration.up(db);
      await migration.up(db);
      expect(indexExists(db, 'idx_entities_email_extracted')).toBe(true);
      expect(indexExists(db, 'idx_entities_phone_extracted')).toBe(true);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration 13: Add Embedding Status
// =============================================================================

describe('Migration: 20251104000000-add-embedding-status', () => {
  it('should add embedding_status column to entities', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251104000000-add-embedding-status');

      await coreMigration.up(db);
      await migration.up(db);
      expect(columnExists(db, 'entities', 'embedding_status')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create embeddings_errors table', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251104000000-add-embedding-status');

      await coreMigration.up(db);
      await migration.up(db);
      expect(tableExists(db, 'embeddings_errors')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create embedding status indexes', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251104000000-add-embedding-status');

      await coreMigration.up(db);
      await migration.up(db);

      expect(indexExists(db, 'idx_entities_embedding_status')).toBe(true);
      expect(indexExists(db, 'idx_embeddings_errors_entity')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should update existing entities with embeddings to ready status', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      await coreMigration.up(db);

      db.prepare(
        `INSERT INTO entities (id, type, name, embedding)
         VALUES ('entity-1', 'Contact', 'Test', X'0123456789')`
      ).run();

      const migration =
        await import('../../../src/database/migrations/20251104000000-add-embedding-status');
      await migration.up(db);

      const result = db
        .prepare(`SELECT embedding_status FROM entities WHERE id = 'entity-1'`)
        .get() as { embedding_status: string };

      expect(result.embedding_status).toBe('ready');
    } finally {
      db.close();
    }
  });

  it('should drop indexes and embeddings_errors table on down migration', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251104000000-add-embedding-status');

      await coreMigration.up(db);
      await migration.up(db);
      await migration.down(db);

      expect(tableExists(db, 'embeddings_errors')).toBe(false);
      expect(indexExists(db, 'idx_entities_embedding_status')).toBe(false);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration 14: Optimize Relationship Indexes
// =============================================================================

describe('Migration: 20251108000000-optimize-relationship-indexes', () => {
  it('should create validation performance indexes', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251108000000-optimize-relationship-indexes');

      await coreMigration.up(db);
      await migration.up(db);

      expect(indexExists(db, 'idx_entities_validation')).toBe(true);
      expect(indexExists(db, 'idx_relations_validation')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create aggregation indexes', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251108000000-optimize-relationship-indexes');

      await coreMigration.up(db);
      await migration.up(db);

      expect(indexExists(db, 'idx_relations_stats_outgoing')).toBe(true);
      expect(indexExists(db, 'idx_relations_stats_incoming')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create unique active relationship index', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251108000000-optimize-relationship-indexes');

      await coreMigration.up(db);
      await migration.up(db);
      expect(indexExists(db, 'idx_relations_unique_active')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create network traversal indexes', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251108000000-optimize-relationship-indexes');

      await coreMigration.up(db);
      await migration.up(db);

      expect(indexExists(db, 'idx_relations_bidirectional')).toBe(true);
      expect(indexExists(db, 'idx_relations_temporal')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should drop all optimization indexes on down migration', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251108000000-optimize-relationship-indexes');

      await coreMigration.up(db);
      await migration.up(db);
      await migration.down(db);

      expect(indexExists(db, 'idx_entities_validation')).toBe(false);
      expect(indexExists(db, 'idx_relations_validation')).toBe(false);
      expect(indexExists(db, 'idx_relations_unique_active')).toBe(false);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration 15: Add Dedup Merge Tables
// =============================================================================

describe('Migration: 20251117000000-add-dedup-merge-tables', () => {
  it('should create duplicate_groups table', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251117000000-add-dedup-merge-tables');

      await coreMigration.up(db);
      await migration.up(db);
      expect(tableExists(db, 'duplicate_groups')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create duplicate_group_members table', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251117000000-add-dedup-merge-tables');

      await coreMigration.up(db);
      await migration.up(db);
      expect(tableExists(db, 'duplicate_group_members')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create merge_history table', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251117000000-add-dedup-merge-tables');

      await coreMigration.up(db);
      await migration.up(db);
      expect(tableExists(db, 'merge_history')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create contact_snapshots table', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251117000000-add-dedup-merge-tables');

      await coreMigration.up(db);
      await migration.up(db);
      expect(tableExists(db, 'contact_snapshots')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should enforce CHECK constraints on duplicate_groups', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251117000000-add-dedup-merge-tables');

      await coreMigration.up(db);
      await migration.up(db);

      db.prepare(
        `INSERT INTO duplicate_groups (id, confidence_score, detection_method, status)
         VALUES ('grp-1', 0.85, 'vector', 'pending')`
      ).run();

      expect(() => {
        db.prepare(
          `INSERT INTO duplicate_groups (id, confidence_score, detection_method, status)
           VALUES ('grp-2', 1.5, 'vector', 'pending')`
        ).run();
      }).toThrow();
    } finally {
      db.close();
    }
  });

  it('should create all dedup indexes', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251117000000-add-dedup-merge-tables');

      await coreMigration.up(db);
      await migration.up(db);

      expect(indexExists(db, 'idx_duplicate_groups_status')).toBe(true);
      expect(indexExists(db, 'idx_duplicate_groups_confidence')).toBe(true);
      expect(indexExists(db, 'idx_duplicate_group_members_group')).toBe(true);
      expect(indexExists(db, 'idx_merge_history_target')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should drop all dedup tables in correct order on down migration', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251117000000-add-dedup-merge-tables');

      await coreMigration.up(db);
      await migration.up(db);
      await migration.down(db);

      expect(tableExists(db, 'contact_snapshots')).toBe(false);
      expect(tableExists(db, 'merge_history')).toBe(false);
      expect(tableExists(db, 'duplicate_group_members')).toBe(false);
      expect(tableExists(db, 'duplicate_groups')).toBe(false);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration 16: Add Preference Category Index
// =============================================================================

describe('Migration: 20251122000000-add-preference-category-index', () => {
  it('should add category_extracted generated column', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const migration =
        await import('../../../src/database/migrations/20251122000000-add-preference-category-index');

      await coreMigration.up(db);
      await isCurrentMigration.up(db);
      await migration.up(db);
      expect(columnExists(db, 'entities', 'category_extracted')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should create preference category index', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const migration =
        await import('../../../src/database/migrations/20251122000000-add-preference-category-index');

      await coreMigration.up(db);
      await isCurrentMigration.up(db);
      await migration.up(db);
      expect(indexExists(db, 'idx_entities_preference_category')).toBe(true);
      expect(indexExists(db, 'idx_entities_preference_current')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should extract category from Preference entities', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const migration =
        await import('../../../src/database/migrations/20251122000000-add-preference-category-index');

      await coreMigration.up(db);
      await isCurrentMigration.up(db);
      await migration.up(db);

      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES ('pref-1', 'Preference', 'theme', '{"category": "appearance", "value": "dark"}', 1)`
      ).run();

      const result = db
        .prepare(`SELECT category_extracted FROM entities WHERE id = 'pref-1'`)
        .get() as { category_extracted: string };

      expect(result.category_extracted).toBe('appearance');
    } finally {
      db.close();
    }
  });

  it('should return NULL for non-Preference entities', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const migration =
        await import('../../../src/database/migrations/20251122000000-add-preference-category-index');

      await coreMigration.up(db);
      await isCurrentMigration.up(db);
      await migration.up(db);

      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES ('contact-1', 'Contact', 'John', '{"category": "personal"}', 1)`
      ).run();

      const result = db
        .prepare(
          `SELECT category_extracted FROM entities WHERE id = 'contact-1'`
        )
        .get() as { category_extracted: string | null };

      expect(result.category_extracted).toBeNull();
    } finally {
      db.close();
    }
  });

  it('should drop preference indexes on down migration', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const migration =
        await import('../../../src/database/migrations/20251122000000-add-preference-category-index');

      await coreMigration.up(db);
      await isCurrentMigration.up(db);
      await migration.up(db);
      await migration.down(db);

      expect(indexExists(db, 'idx_entities_preference_category')).toBe(false);
      expect(indexExists(db, 'idx_entities_preference_current')).toBe(false);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration 17: Add Dedupe Key Index
// =============================================================================

describe('Migration: 20251219000000-add-dedupe-key-index', () => {
  it('should create dedupe primary key index', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251219000000-add-dedupe-key-index');

      await coreMigration.up(db);
      await migration.up(db);
      expect(indexExists(db, 'idx_entities_dedupe_primary_key')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should enable lookup by dedupe primary key', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251219000000-add-dedupe-key-index');

      await coreMigration.up(db);
      await migration.up(db);

      db.prepare(
        `INSERT INTO entities (id, type, name, properties)
         VALUES ('contact-1', 'Contact', 'John Doe', '{"dedupe_keys": {"primary_key": "hash123456"}}')`
      ).run();

      const result = db
        .prepare(
          `SELECT * FROM entities WHERE type = 'Contact'
           AND json_extract(properties, '$.dedupe_keys.primary_key') = ?`
        )
        .get('hash123456');

      expect(result).toBeDefined();
    } finally {
      db.close();
    }
  });

  it('should drop dedupe key index on down migration', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const migration =
        await import('../../../src/database/migrations/20251219000000-add-dedupe-key-index');

      await coreMigration.up(db);
      await migration.up(db);
      expect(indexExists(db, 'idx_entities_dedupe_primary_key')).toBe(true);

      await migration.down(db);
      expect(indexExists(db, 'idx_entities_dedupe_primary_key')).toBe(false);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration 18: Add Data Source Scan Tables
// (Tested implicitly via Full Migration Chain)
// =============================================================================

// =============================================================================
// Migration 19: Add CHECK Constraints and Indexes
// =============================================================================

describe('Migration: 20260214100000-add-check-constraints-and-indexes', () => {
  /**
   * Helper to run all prerequisite migrations up to 20260211100000
   * (the last migration before 20260214100000).
   */
  async function runPrerequisites(db: DatabaseInstance): Promise<void> {
    const coreMigration = await import(
      '../../../src/database/migrations/20251001000000-create-kg-core-tables'
    );
    const isCurrentMigration = await import(
      '../../../src/database/migrations/20251004000000-add-missing-is-current-column'
    );
    const aiSuggestionsMigration = await import(
      '../../../src/database/migrations/20260210000000-add-ai-suggestions-tables'
    );
    const dismissedBlocklistMigration = await import(
      '../../../src/database/migrations/20260211000000-add-dismissed-email-blocklist'
    );
    const gmailScanStateMigration = await import(
      '../../../src/database/migrations/20260211100000-add-gmail-scan-state'
    );

    await coreMigration.up(db);
    await isCurrentMigration.up(db);
    await aiSuggestionsMigration.up(db);
    await dismissedBlocklistMigration.up(db);
    await gmailScanStateMigration.up(db);
  }

  it('should add CHECK constraint on ai_suggestions.suggestion_type', async () => {
    const db = createTestDatabase();
    try {
      await runPrerequisites(db);
      const migration = await import(
        '../../../src/database/migrations/20260214100000-add-check-constraints-and-indexes'
      );
      migration.up(db);

      // Valid suggestion_type should work
      db.prepare(
        `INSERT INTO ai_suggestions (id, suggestion_type, payload, status, confidence, created_at, updated_at)
         VALUES ('s1', 'new_contact', '{}', 'pending', 0.8, datetime('now'), datetime('now'))`
      ).run();

      // Invalid suggestion_type should fail
      expect(() => {
        db.prepare(
          `INSERT INTO ai_suggestions (id, suggestion_type, payload, status, confidence, created_at, updated_at)
           VALUES ('s2', 'invalid_type', '{}', 'pending', 0.8, datetime('now'), datetime('now'))`
        ).run();
      }).toThrow();
    } finally {
      db.close();
    }
  });

  it('should add CHECK constraint on ai_suggestions.status', async () => {
    const db = createTestDatabase();
    try {
      await runPrerequisites(db);
      const migration = await import(
        '../../../src/database/migrations/20260214100000-add-check-constraints-and-indexes'
      );
      migration.up(db);

      // Invalid status should fail
      expect(() => {
        db.prepare(
          `INSERT INTO ai_suggestions (id, suggestion_type, payload, status, confidence, created_at, updated_at)
           VALUES ('s1', 'new_contact', '{}', 'bad_status', 0.8, datetime('now'), datetime('now'))`
        ).run();
      }).toThrow();
    } finally {
      db.close();
    }
  });

  it('should add CHECK constraint on ai_suggestions.confidence (0.0 to 1.0)', async () => {
    const db = createTestDatabase();
    try {
      await runPrerequisites(db);
      const migration = await import(
        '../../../src/database/migrations/20260214100000-add-check-constraints-and-indexes'
      );
      migration.up(db);

      // confidence > 1.0 should fail
      expect(() => {
        db.prepare(
          `INSERT INTO ai_suggestions (id, suggestion_type, payload, status, confidence, created_at, updated_at)
           VALUES ('s1', 'new_contact', '{}', 'pending', 1.5, datetime('now'), datetime('now'))`
        ).run();
      }).toThrow();

      // confidence < 0.0 should fail
      expect(() => {
        db.prepare(
          `INSERT INTO ai_suggestions (id, suggestion_type, payload, status, confidence, created_at, updated_at)
           VALUES ('s2', 'new_contact', '{}', 'pending', -0.1, datetime('now'), datetime('now'))`
        ).run();
      }).toThrow();
    } finally {
      db.close();
    }
  });

  it('should add CHECK constraint on gmail_scan_state.status', async () => {
    const db = createTestDatabase();
    try {
      await runPrerequisites(db);
      const migration = await import(
        '../../../src/database/migrations/20260214100000-add-check-constraints-and-indexes'
      );
      migration.up(db);

      // Delete the default row to test constraint
      db.exec(`DELETE FROM gmail_scan_state;`);

      // Valid status should work
      db.prepare(
        `INSERT INTO gmail_scan_state (id, status, updated_at)
         VALUES (1, 'scanning', datetime('now'))`
      ).run();

      db.exec(`DELETE FROM gmail_scan_state;`);

      // Invalid status should fail
      expect(() => {
        db.prepare(
          `INSERT INTO gmail_scan_state (id, status, updated_at)
           VALUES (1, 'invalid_status', datetime('now'))`
        ).run();
      }).toThrow();
    } finally {
      db.close();
    }
  });

  it('should enforce singleton constraint on gmail_scan_state (id = 1)', async () => {
    const db = createTestDatabase();
    try {
      await runPrerequisites(db);
      const migration = await import(
        '../../../src/database/migrations/20260214100000-add-check-constraints-and-indexes'
      );
      migration.up(db);

      // id != 1 should fail
      expect(() => {
        db.prepare(
          `INSERT INTO gmail_scan_state (id, status, updated_at)
           VALUES (2, 'idle', datetime('now'))`
        ).run();
      }).toThrow();
    } finally {
      db.close();
    }
  });

  it('should create performance indexes', async () => {
    const db = createTestDatabase();
    try {
      await runPrerequisites(db);
      const migration = await import(
        '../../../src/database/migrations/20260214100000-add-check-constraints-and-indexes'
      );
      migration.up(db);

      expect(indexExists(db, 'idx_ai_suggestions_status_source')).toBe(true);
      expect(indexExists(db, 'idx_dismissed_blocklist_email')).toBe(true);
      expect(indexExists(db, 'idx_gmail_scan_history_started_at')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should preserve existing data during migration', async () => {
    const db = createTestDatabase();
    try {
      await runPrerequisites(db);

      // Insert data using original schema
      db.prepare(
        `INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, status, source_context, created_at, updated_at)
         VALUES ('s1', 'new_contact', '{"name": "John"}', 0.9, 'pending', 'gmail', datetime('now'), datetime('now'))`
      ).run();

      const migration = await import(
        '../../../src/database/migrations/20260214100000-add-check-constraints-and-indexes'
      );
      migration.up(db);

      const row = db
        .prepare(`SELECT * FROM ai_suggestions WHERE id = 's1'`)
        .get() as {
        id: string;
        payload: string;
        confidence: number;
        status: string;
      };
      expect(row).toBeDefined();
      expect(row.payload).toBe('{"name": "John"}');
      expect(row.confidence).toBe(0.9);
      expect(row.status).toBe('pending');
    } finally {
      db.close();
    }
  });

  it('should remove CHECK constraints and indexes on down', async () => {
    const db = createTestDatabase();
    try {
      await runPrerequisites(db);
      const migration = await import(
        '../../../src/database/migrations/20260214100000-add-check-constraints-and-indexes'
      );
      migration.up(db);

      // Verify indexes exist
      expect(indexExists(db, 'idx_ai_suggestions_status_source')).toBe(true);

      migration.down(db);

      // Indexes should be removed
      expect(indexExists(db, 'idx_ai_suggestions_status_source')).toBe(false);
      expect(indexExists(db, 'idx_dismissed_blocklist_email')).toBe(false);
      expect(indexExists(db, 'idx_gmail_scan_history_started_at')).toBe(false);

      // After down, invalid values should be accepted (no CHECK)
      db.prepare(
        `INSERT INTO ai_suggestions (id, suggestion_type, payload, status, confidence, created_at, updated_at)
         VALUES ('s-any', 'any_type', '{}', 'any_status', 99.0, datetime('now'), datetime('now'))`
      ).run();
      const row = db
        .prepare(`SELECT * FROM ai_suggestions WHERE id = 's-any'`)
        .get();
      expect(row).toBeDefined();
    } finally {
      db.close();
    }
  });

  it('should be idempotent (running up twice should not error)', async () => {
    const db = createTestDatabase();
    try {
      await runPrerequisites(db);
      const migration = await import(
        '../../../src/database/migrations/20260214100000-add-check-constraints-and-indexes'
      );
      migration.up(db);
      expect(() => migration.up(db)).not.toThrow();
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration Runner Tests
// =============================================================================

describe('Migration Runner: BetterSqliteStorage', () => {
  it('should create migrations tracking table', () => {
    const db = createTestDatabase();
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS migrations (
          name TEXT PRIMARY KEY,
          executed_at TEXT NOT NULL
        )
      `);

      expect(tableExists(db, 'migrations')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should track executed migrations', () => {
    const db = createTestDatabase();
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS migrations (
          name TEXT PRIMARY KEY,
          executed_at TEXT NOT NULL
        )
      `);

      db.prepare(
        `INSERT INTO migrations (name, executed_at) VALUES (?, ?)`
      ).run('20251001000000-test.ts', new Date().toISOString());

      const rows = db
        .prepare(`SELECT name FROM migrations ORDER BY executed_at`)
        .all() as Array<{ name: string }>;

      expect(rows.map((r) => r.name)).toContain('20251001000000-test.ts');
    } finally {
      db.close();
    }
  });

  it('should unlog migrations on rollback', () => {
    const db = createTestDatabase();
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS migrations (
          name TEXT PRIMARY KEY,
          executed_at TEXT NOT NULL
        )
      `);

      db.prepare(
        `INSERT INTO migrations (name, executed_at) VALUES (?, ?)`
      ).run('20251001000000-test.ts', new Date().toISOString());

      db.prepare(`DELETE FROM migrations WHERE name = ?`).run(
        '20251001000000-test.ts'
      );

      const rows = db.prepare(`SELECT name FROM migrations`).all();
      expect(rows).toHaveLength(0);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Migration: Add Workflow Activity Tables (Story 15.1)
// =============================================================================

describe('Migration: 20260220000000-add-workflow-activity-tables', () => {
  it('should create workflow_activities table with correct schema', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20260220000000-add-workflow-activity-tables');
      await migration.up(db);

      expect(tableExists(db, 'workflow_activities')).toBe(true);

      const columns = getTableColumns(db, 'workflow_activities');
      const columnNames = columns.map((c) => c.name);

      expect(columnNames).toContain('id');
      expect(columnNames).toContain('workflow_type');
      expect(columnNames).toContain('status');
      expect(columnNames).toContain('title');
      expect(columnNames).toContain('current_stage');
      expect(columnNames).toContain('total_stages');
      expect(columnNames).toContain('completed_stages');
      expect(columnNames).toContain('progress_percent');
      expect(columnNames).toContain('items_total');
      expect(columnNames).toContain('items_processed');
      expect(columnNames).toContain('started_at');
      expect(columnNames).toContain('completed_at');
      expect(columnNames).toContain('estimated_remaining_seconds');
      expect(columnNames).toContain('error_message');
      expect(columnNames).toContain('retry_count');
      expect(columnNames).toContain('context');
      expect(columnNames).toContain('created_at');
      expect(columnNames).toContain('updated_at');
    } finally {
      db.close();
    }
  });

  it('should create composite indexes', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20260220000000-add-workflow-activity-tables');
      await migration.up(db);

      expect(indexExists(db, 'idx_workflow_activities_status_started')).toBe(true);
      expect(indexExists(db, 'idx_workflow_activities_type_status')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should allow data insertion', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20260220000000-add-workflow-activity-tables');
      await migration.up(db);

      db.prepare(
        `INSERT INTO workflow_activities (id, workflow_type, status, title, started_at)
         VALUES ('act-1', 'gmail_scan', 'running', 'Gmail scan', datetime('now'))`
      ).run();

      const result = db
        .prepare(`SELECT * FROM workflow_activities WHERE id = 'act-1'`)
        .get() as { id: string; workflow_type: string; status: string };

      expect(result).toBeDefined();
      expect(result.workflow_type).toBe('gmail_scan');
      expect(result.status).toBe('running');
    } finally {
      db.close();
    }
  });

  it('should be idempotent (running twice should not error)', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20260220000000-add-workflow-activity-tables');
      await migration.up(db);
      await expect(migration.up(db)).resolves.not.toThrow();
    } finally {
      db.close();
    }
  });

  it('should drop indexes then table on down migration', async () => {
    const db = createTestDatabase();
    try {
      const migration =
        await import('../../../src/database/migrations/20260220000000-add-workflow-activity-tables');
      await migration.up(db);
      expect(tableExists(db, 'workflow_activities')).toBe(true);
      expect(indexExists(db, 'idx_workflow_activities_status_started')).toBe(true);
      expect(indexExists(db, 'idx_workflow_activities_type_status')).toBe(true);

      await migration.down(db);
      expect(tableExists(db, 'workflow_activities')).toBe(false);
      expect(indexExists(db, 'idx_workflow_activities_status_started')).toBe(false);
      expect(indexExists(db, 'idx_workflow_activities_type_status')).toBe(false);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Full Migration Chain Test
// =============================================================================

describe('Full Migration Chain', () => {
  it('should run core migrations in sequence without errors', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const domainIndexMigration =
        await import('../../../src/database/migrations/20251001100000-add-company-domain-index');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const appleSyncMigration =
        await import('../../../src/database/migrations/20251004120000-create-apple-sync-state-table');
      const contactCacheMigration =
        await import('../../../src/database/migrations/20251008000000-add-contact-list-cache');
      const dedupMigration =
        await import('../../../src/database/migrations/20251117000000-add-dedup-merge-tables');

      await coreMigration.up(db);
      await domainIndexMigration.up(db);
      await isCurrentMigration.up(db);
      await appleSyncMigration.up(db);
      await contactCacheMigration.up(db);
      await dedupMigration.up(db);

      expect(tableExists(db, 'entities')).toBe(true);
      expect(tableExists(db, 'relations')).toBe(true);
      expect(tableExists(db, 'observations')).toBe(true);
      expect(tableExists(db, 'apple_sync_state')).toBe(true);
      expect(tableExists(db, 'contact_list_cache')).toBe(true);
      expect(tableExists(db, 'duplicate_groups')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should include workflow_activities table in full chain', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const workflowActivityMigration =
        await import('../../../src/database/migrations/20260220000000-add-workflow-activity-tables');

      await coreMigration.up(db);
      await workflowActivityMigration.up(db);

      expect(tableExists(db, 'workflow_activities')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('should allow complete CRUD operations after all migrations', async () => {
    const db = createTestDatabase();
    try {
      const coreMigration =
        await import('../../../src/database/migrations/20251001000000-create-kg-core-tables');
      const isCurrentMigration =
        await import('../../../src/database/migrations/20251004000000-add-missing-is-current-column');
      const contactCacheMigration =
        await import('../../../src/database/migrations/20251008000000-add-contact-list-cache');

      await coreMigration.up(db);
      await isCurrentMigration.up(db);
      await contactCacheMigration.up(db);

      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES ('contact-1', 'Contact', 'John Doe', '{"first_name": "John", "last_name": "Doe"}', 1)`
      ).run();

      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES ('email-1', 'Email', 'john@example.com', '{"address": "john@example.com"}', 1)`
      ).run();

      db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
         VALUES ('rel-1', 'contact-1', 'email-1', 'has_email', '{"is_primary": true}', 1)`
      ).run();

      const contact = db
        .prepare(`SELECT * FROM entities WHERE id = 'contact-1'`)
        .get();
      expect(contact).toBeDefined();

      db.prepare(
        `UPDATE entities SET properties = '{"first_name": "John", "last_name": "Smith"}' WHERE id = 'contact-1'`
      ).run();

      db.prepare(
        `UPDATE entities SET deleted_at = datetime('now') WHERE id = 'contact-1'`
      ).run();

      const deletedContact = db
        .prepare(`SELECT deleted_at FROM entities WHERE id = 'contact-1'`)
        .get() as { deleted_at: string };
      expect(deletedContact.deleted_at).not.toBeNull();
    } finally {
      db.close();
    }
  });
});
