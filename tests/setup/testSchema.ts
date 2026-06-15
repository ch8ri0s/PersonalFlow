/**
 * Test Schema for Knowledge Graph Integration Tests
 * Exports the core KG schema for use in integration tests
 * Extracted from migration 20251001000000-create-kg-core-tables.ts
 */

export const KG_SCHEMA = `
-- Core Knowledge Graph Tables

CREATE TABLE IF NOT EXISTS entities (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  name TEXT,
  properties JSON,
  embedding BLOB,
  confidence REAL DEFAULT 1.0,
  source TEXT,
  source_metadata JSON,
  is_current INTEGER DEFAULT 1,
  is_encrypted INTEGER DEFAULT 0,
  encryption_key_id TEXT DEFAULT '',
  valid_from DATETIME,
  valid_to DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  deleted_at DATETIME,
  created_by TEXT,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS relations (
  id TEXT PRIMARY KEY,
  from_entity_id TEXT NOT NULL,
  to_entity_id TEXT NOT NULL,
  relation_type TEXT NOT NULL,
  properties JSON,
  confidence REAL DEFAULT 1.0,
  source TEXT,
  tier TEXT NOT NULL DEFAULT 'unknown',
  is_current INTEGER DEFAULT 1,
  valid_from DATETIME,
  valid_to DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  deleted_at DATETIME,
  created_by TEXT,
  updated_by TEXT,
  FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
  FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS observations (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  observed_at DATETIME NOT NULL,
  observer_type TEXT NOT NULL,
  observation_type TEXT NOT NULL,
  data JSON,
  confidence REAL DEFAULT 1.0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
);

-- Performance Indexes

CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);
CREATE INDEX IF NOT EXISTS idx_entities_created ON entities(created_at);
CREATE INDEX IF NOT EXISTS idx_entities_deleted ON entities(deleted_at);

CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity_id);
CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity_id);
CREATE INDEX IF NOT EXISTS idx_relations_type ON relations(relation_type);
CREATE INDEX IF NOT EXISTS idx_relations_created ON relations(created_at);

CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id);
CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(observation_type);
CREATE INDEX IF NOT EXISTS idx_observations_observed ON observations(observed_at);
`;
