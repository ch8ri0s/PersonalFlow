/**
 * Migration: knowledge-graph-tables
 * Created at: 2025-08-05T12:03:50.000Z
 * Creates required tables for Knowledge Graph Service
 */
import { Database } from 'better-sqlite3-multiple-ciphers';
import { logger } from '../../utils/logger';

export async function up(db: Database): Promise<void> {
  logger.info('🔄 Creating Knowledge Graph tables...');
  
  db.exec(`
    -- Create observations table for tracking entity observations
    CREATE TABLE IF NOT EXISTS observations (
      id TEXT PRIMARY KEY NOT NULL,
      entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      observer_type TEXT NOT NULL,
      observer_id TEXT,
      observation_type TEXT NOT NULL,
      content TEXT NOT NULL,
      metadata TEXT, -- JSON as TEXT
      confidence REAL DEFAULT 1.0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Create entity_relations table (specific for KG service)
    CREATE TABLE IF NOT EXISTS entity_relations (
      id TEXT PRIMARY KEY NOT NULL,
      source_entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      target_entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      relation_type TEXT NOT NULL,
      properties TEXT, -- JSON as TEXT
      confidence REAL DEFAULT 1.0,
      start_date DATE,
      end_date DATE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(source_entity_id, target_entity_id, relation_type)
    );

    -- Create contact_entities table for linking contacts to entities
    CREATE TABLE IF NOT EXISTS contact_entities (
      id TEXT PRIMARY KEY NOT NULL,
      contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      relationship_type TEXT DEFAULT 'represents',
      confidence REAL DEFAULT 1.0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(contact_id, entity_id)
    );

    -- Create company_entities table for linking companies to entities
    CREATE TABLE IF NOT EXISTS company_entities (
      id TEXT PRIMARY KEY NOT NULL,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      relationship_type TEXT DEFAULT 'represents',
      confidence REAL DEFAULT 1.0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(company_id, entity_id)
    );

    -- Create indexes for performance
    CREATE INDEX IF NOT EXISTS idx_observations_entity_id ON observations(entity_id);
    CREATE INDEX IF NOT EXISTS idx_observations_observer ON observations(observer_type, observer_id);
    CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(observation_type);
    CREATE INDEX IF NOT EXISTS idx_observations_created_at ON observations(created_at);
    
    CREATE INDEX IF NOT EXISTS idx_entity_relations_source ON entity_relations(source_entity_id);
    CREATE INDEX IF NOT EXISTS idx_entity_relations_target ON entity_relations(target_entity_id);
    CREATE INDEX IF NOT EXISTS idx_entity_relations_type ON entity_relations(relation_type);
    CREATE INDEX IF NOT EXISTS idx_entity_relations_dates ON entity_relations(start_date, end_date);
    
    CREATE INDEX IF NOT EXISTS idx_contact_entities_contact_id ON contact_entities(contact_id);
    CREATE INDEX IF NOT EXISTS idx_contact_entities_entity_id ON contact_entities(entity_id);
    CREATE INDEX IF NOT EXISTS idx_contact_entities_type ON contact_entities(relationship_type);
    
    CREATE INDEX IF NOT EXISTS idx_company_entities_company_id ON company_entities(company_id);
    CREATE INDEX IF NOT EXISTS idx_company_entities_entity_id ON company_entities(entity_id);
    CREATE INDEX IF NOT EXISTS idx_company_entities_type ON company_entities(relationship_type);
  `);
  
  logger.info('✅ Knowledge Graph tables created successfully!');
}

export async function down(db: Database): Promise<void> {
  logger.info('🔄 Dropping Knowledge Graph tables...');
  
  db.exec(`
    -- Drop indexes first
    DROP INDEX IF EXISTS idx_company_entities_type;
    DROP INDEX IF EXISTS idx_company_entities_entity_id;
    DROP INDEX IF EXISTS idx_company_entities_company_id;
    DROP INDEX IF EXISTS idx_contact_entities_type;
    DROP INDEX IF EXISTS idx_contact_entities_entity_id;
    DROP INDEX IF EXISTS idx_contact_entities_contact_id;
    DROP INDEX IF EXISTS idx_entity_relations_dates;
    DROP INDEX IF EXISTS idx_entity_relations_type;
    DROP INDEX IF EXISTS idx_entity_relations_target;
    DROP INDEX IF EXISTS idx_entity_relations_source;
    DROP INDEX IF EXISTS idx_observations_created_at;
    DROP INDEX IF EXISTS idx_observations_type;
    DROP INDEX IF EXISTS idx_observations_observer;
    DROP INDEX IF EXISTS idx_observations_entity_id;
    
    -- Drop tables in reverse order
    DROP TABLE IF EXISTS company_entities;
    DROP TABLE IF EXISTS contact_entities;
    DROP TABLE IF EXISTS entity_relations;
    DROP TABLE IF EXISTS observations;
  `);
  
  logger.info('✅ Knowledge Graph tables rollback completed!');
}