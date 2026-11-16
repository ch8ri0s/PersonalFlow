/**
 * Minimal KG core schema (entities / relations / observations) for unit
 * tests that run the facades against an in-memory better-sqlite3 database.
 * Canonical column shape (relations without the dropped `valid_from`);
 * pair with `createTransactionEnabledDatabaseWrapper` (facade-factory), which
 * provisions the migrated cache / source-record satellites.
 */
import type Database from 'better-sqlite3';

export function createKgCoreSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties JSON DEFAULT '{}',
      embedding BLOB,
      confidence REAL DEFAULT 1.0,
      source TEXT DEFAULT 'manual',
      valid_from DATETIME,
      valid_to DATETIME,
      is_current INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      created_by TEXT,
      updated_by TEXT,
      last_verified_at DATETIME
    );
    CREATE INDEX idx_entities_type ON entities(type);

    CREATE TABLE relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties JSON DEFAULT '{}',
      confidence REAL DEFAULT 1.0,
      strength REAL,
      source TEXT,
      is_current INTEGER DEFAULT 1,
      valid_to DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      created_by TEXT,
      updated_by TEXT,
      FOREIGN KEY (from_entity_id) REFERENCES entities(id),
      FOREIGN KEY (to_entity_id) REFERENCES entities(id)
    );

    CREATE TABLE observations (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      observed_at DATETIME NOT NULL,
      observer_type TEXT NOT NULL,
      observation_type TEXT NOT NULL,
      data JSON,
      confidence REAL DEFAULT 1.0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (entity_id) REFERENCES entities(id)
    );
  `);
}
