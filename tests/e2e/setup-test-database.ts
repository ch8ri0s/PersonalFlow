/**
 * E2E Test Database Setup
 * Creates and initializes a test database for Playwright E2E tests
 */

import Database from 'better-sqlite3';
import { mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

// Get directory paths
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const TEST_DATA_DIR = join(__dirname, '../../electron-data-test');
const TEST_DB_PATH = join(TEST_DATA_DIR, 'database-dev.db');

// Knowledge Graph Schema - matches 20251001000000-create-kg-core-tables.ts
const KG_SCHEMA = `
-- Core Knowledge Graph Tables

CREATE TABLE IF NOT EXISTS entities (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  name TEXT,
  properties JSON,
  embedding BLOB,
  confidence REAL DEFAULT 1.0,
  source TEXT,
  is_current INTEGER DEFAULT 1,
  valid_from DATETIME,
  valid_to DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  deleted_at DATETIME,
  created_by TEXT,
  updated_by TEXT,
  encrypted_properties TEXT
);

CREATE TABLE IF NOT EXISTS relations (
  id TEXT PRIMARY KEY,
  from_entity_id TEXT NOT NULL,
  to_entity_id TEXT NOT NULL,
  relation_type TEXT NOT NULL,
  properties JSON,
  confidence REAL DEFAULT 1.0,
  source TEXT,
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

-- Indexes for performance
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

export async function setupTestDatabase() {
  console.log('Setting up E2E test database...');

  // Create test data directory if it doesn't exist
  if (!existsSync(TEST_DATA_DIR)) {
    mkdirSync(TEST_DATA_DIR, { recursive: true });
    console.log(`Created test data directory: ${TEST_DATA_DIR}`);
  }

  // Create all required subdirectories
  const requiredDirs = ['models', 'exports', 'backups', 'logs'];
  for (const dir of requiredDirs) {
    const dirPath = join(TEST_DATA_DIR, dir);
    if (!existsSync(dirPath)) {
      mkdirSync(dirPath, { recursive: true });
      console.log(`Created subdirectory: ${dir}`);
    }
  }

  // Create or recreate database
  const db = new Database(TEST_DB_PATH);

  // Enable foreign keys
  db.pragma('foreign_keys = ON');

  // Execute schema
  db.exec(KG_SCHEMA);
  console.log('Knowledge Graph schema applied');

  // Insert a test user entity
  const userId = 'test-user-001';
  const timestamp = new Date().toISOString();

  db.prepare(
    `
    INSERT OR REPLACE INTO entities (id, type, name, properties, confidence, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `
  ).run(
    userId,
    'User',
    'Test User',
    JSON.stringify({ email: 'test@example.com', role: 'admin' }),
    1.0,
    timestamp,
    timestamp
  );

  console.log('Test user entity created');

  db.close();
  console.log(`Test database initialized at: ${TEST_DB_PATH}`);
  console.log('E2E test database setup complete!');

  return TEST_DB_PATH;
}

// Run setup if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  setupTestDatabase()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('Failed to setup test database:', error);
      process.exit(1);
    });
}
