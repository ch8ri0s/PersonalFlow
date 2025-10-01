#!/usr/bin/env node

/**
 * Initialize a fresh KG-only database with core tables
 */

const path = require('path');
const Database = require('better-sqlite3');

const dbPath = path.join(__dirname, '..', 'electron-data-dev', 'database-dev.db');

console.log(`📂 Creating fresh KG database: ${dbPath}\n`);

try {
  const db = new Database(dbPath);
  
  console.log('🔄 Creating core Knowledge Graph tables...\n');
  
  // Create migrations tracking table
  db.exec(`
    CREATE TABLE IF NOT EXISTS migrations (
      name TEXT PRIMARY KEY,
      executed_at TEXT NOT NULL
    )
  `);
  
  // Create entities table
  db.exec(`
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
    )
  `);
  
  // Create relations table  
  db.exec(`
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
    )
  `);
  
  // Create observations table
  db.exec(`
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
    )
  `);
  
  // Create workflow_executions table
  db.exec(`
    CREATE TABLE IF NOT EXISTS workflow_executions (
      id TEXT PRIMARY KEY,
      workflow_name TEXT NOT NULL,
      status TEXT NOT NULL,
      current_step TEXT,
      context JSON,
      results JSON,
      error TEXT,
      started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      completed_at DATETIME,
      user_id TEXT
    )
  `);
  
  // Create essential indexes
  console.log('📊 Creating indexes...\n');
  
  db.exec(`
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
    
    CREATE INDEX IF NOT EXISTS idx_workflow_executions_status ON workflow_executions(status);
    CREATE INDEX IF NOT EXISTS idx_workflow_executions_user ON workflow_executions(user_id);
  `);
  
  // Create FTS table for entity search
  console.log('🔍 Creating full-text search...\n');
  
  db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS entities_fts USING fts5(
      id UNINDEXED,
      name,
      properties,
      content='entities',
      content_rowid='rowid'
    )
  `);
  
  // Record this as a migration
  const now = new Date().toISOString();
  db.prepare('INSERT OR IGNORE INTO migrations (name, executed_at) VALUES (?, ?)').run(
    '20251001000000-create-kg-core-tables.ts',
    now
  );
  
  db.close();
  
  console.log('✅ Knowledge Graph database created successfully!\n');
  console.log('Tables created:');
  console.log('  ✓ entities');
  console.log('  ✓ relations');
  console.log('  ✓ observations');
  console.log('  ✓ workflow_executions');
  console.log('  ✓ entities_fts (full-text search)');
  console.log('  ✓ migrations (tracking)\n');
  
  console.log('🎉 Database is ready for KG-first operations!');
  
} catch (error) {
  console.error('\n❌ Failed to create database:', error.message);
  console.error(error.stack);
  process.exit(1);
}
