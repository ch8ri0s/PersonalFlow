/**
 * Migration: add-knowledge-graph-tables
 * Created at: 2025-01-01
 * 
 * This migration adds the core knowledge graph functionality to enable
 * semantic memory, observations, and rich relationship tracking.
 */
import { Database } from 'better-sqlite3';

export async function up(db: Database): Promise<void> {
  console.log('Running migration: add-knowledge-graph-tables (up)');

  // 1. Create entities table - Core knowledge graph nodes
  db.exec(`
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('person', 'company', 'event', 'project', 'location', 'skill', 'topic')),
      subtype TEXT,
      metadata JSON,
      confidence_score REAL DEFAULT 1.0 CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
      source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'ai_inference', 'email_parsing', 'calendar_analysis', 'linkedin_scraping', 'import')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);
  console.log('Created entities table');

  // 2. Create observations table - Discrete facts about entities
  db.exec(`
    CREATE TABLE IF NOT EXISTS observations (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      content TEXT NOT NULL,
      observation_type TEXT NOT NULL CHECK (observation_type IN ('identity', 'behavior', 'preference', 'goal', 'fact', 'skill', 'interest', 'communication_style', 'availability')),
      category TEXT, -- subcategory like 'job_title' under 'identity'
      value_type TEXT DEFAULT 'text' CHECK (value_type IN ('text', 'number', 'boolean', 'date', 'json')),
      structured_value JSON, -- for structured data extraction
      confidence_score REAL DEFAULT 1.0 CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
      source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'ai_inference', 'email_parsing', 'calendar_analysis', 'linkedin_scraping', 'conversation')),
      source_reference TEXT, -- reference to source data (email ID, meeting ID, etc.)
      tags TEXT, -- comma-separated tags for categorization
      validated_by_user BOOLEAN DEFAULT FALSE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
    );
  `);
  console.log('Created observations table');

  // 3. Create entity_relations table - Rich relationship tracking
  db.exec(`
    CREATE TABLE IF NOT EXISTS entity_relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      relation_subtype TEXT,
      strength REAL DEFAULT 1.0 CHECK (strength >= 0.0 AND strength <= 1.0),
      confidence_score REAL DEFAULT 1.0 CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
      is_bidirectional BOOLEAN DEFAULT FALSE,
      start_date DATE,
      end_date DATE,
      metadata JSON, -- additional context like 'role', 'department', etc.
      source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'ai_inference', 'email_parsing', 'calendar_analysis', 'linkedin_scraping', 'company_tracking')),
      source_reference TEXT,
      interaction_count INTEGER DEFAULT 0, -- number of interactions supporting this relationship
      last_interaction_date DATETIME,
      tags TEXT,
      validated_by_user BOOLEAN DEFAULT FALSE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (from_entity_id) REFERENCES entities (id) ON DELETE CASCADE,
      FOREIGN KEY (to_entity_id) REFERENCES entities (id) ON DELETE CASCADE,
      CHECK (from_entity_id != to_entity_id) -- prevent self-references
    );
  `);
  console.log('Created entity_relations table');

  // 4. Create contact_entities bridge table - Link existing contacts to knowledge graph
  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_entities (
      contact_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      is_primary BOOLEAN DEFAULT TRUE, -- main entity for this contact
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (contact_id, entity_id),
      FOREIGN KEY (contact_id) REFERENCES people (id) ON DELETE CASCADE,
      FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
    );
  `);
  console.log('Created contact_entities bridge table');

  // 5. Create company_entities bridge table - Link existing companies to knowledge graph
  db.exec(`
    CREATE TABLE IF NOT EXISTS company_entities (
      company_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      is_primary BOOLEAN DEFAULT TRUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (company_id, entity_id),
      FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
    );
  `);
  console.log('Created company_entities bridge table');

  // 6. Create knowledge_graph_metadata table - Track knowledge graph statistics and config
  db.exec(`
    CREATE TABLE IF NOT EXISTS knowledge_graph_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      value_type TEXT DEFAULT 'string' CHECK (value_type IN ('string', 'number', 'boolean', 'json')),
      description TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);
  console.log('Created knowledge_graph_metadata table');

  // 7. Create indexes for performance
  console.log('Creating indexes...');
  
  // Entities indexes
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entities_type_subtype ON entities(type, subtype);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entities_confidence ON entities(confidence_score);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entities_source ON entities(source);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entities_updated ON entities(updated_at);`);

  // Observations indexes
  db.exec(`CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(observation_type);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_observations_category ON observations(category);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_observations_content ON observations(content);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_observations_confidence ON observations(confidence_score);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_observations_source ON observations(source);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_observations_validated ON observations(validated_by_user);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_observations_updated ON observations(updated_at);`);

  // Entity relations indexes
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entity_relations_from ON entity_relations(from_entity_id);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entity_relations_to ON entity_relations(to_entity_id);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entity_relations_type ON entity_relations(relation_type);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entity_relations_type_subtype ON entity_relations(relation_type, relation_subtype);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entity_relations_strength ON entity_relations(strength);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entity_relations_confidence ON entity_relations(confidence_score);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entity_relations_dates ON entity_relations(start_date, end_date);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entity_relations_interaction ON entity_relations(last_interaction_date);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entity_relations_validated ON entity_relations(validated_by_user);`);

  // Bridge table indexes
  db.exec(`CREATE INDEX IF NOT EXISTS idx_contact_entities_contact ON contact_entities(contact_id);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_contact_entities_entity ON contact_entities(entity_id);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_contact_entities_primary ON contact_entities(is_primary);`);
  
  db.exec(`CREATE INDEX IF NOT EXISTS idx_company_entities_company ON company_entities(company_id);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_company_entities_entity ON company_entities(entity_id);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_company_entities_primary ON company_entities(is_primary);`);

  // Composite indexes for common queries
  db.exec(`CREATE INDEX IF NOT EXISTS idx_observations_entity_type ON observations(entity_id, observation_type);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_relations_from_type ON entity_relations(from_entity_id, relation_type);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_relations_to_type ON entity_relations(to_entity_id, relation_type);`);
  
  // Unique constraints
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_entities_primary_unique 
           ON contact_entities(contact_id) WHERE is_primary = TRUE;`);
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_company_entities_primary_unique 
           ON company_entities(company_id) WHERE is_primary = TRUE;`);

  console.log('Created all indexes');

  // 8. Insert initial metadata
  db.exec(`
    INSERT OR REPLACE INTO knowledge_graph_metadata (key, value, value_type, description) VALUES 
    ('schema_version', '1.0.0', 'string', 'Knowledge graph schema version'),
    ('created_at', datetime('now'), 'string', 'When knowledge graph was initialized'),
    ('entity_count', '0', 'number', 'Total number of entities'),
    ('observation_count', '0', 'number', 'Total number of observations'),
    ('relation_count', '0', 'number', 'Total number of relations'),
    ('auto_inference_enabled', 'true', 'boolean', 'Whether AI should automatically infer relationships'),
    ('confidence_threshold', '0.7', 'number', 'Minimum confidence for auto-accepted inferences');
  `);
  console.log('Inserted initial metadata');

  console.log('Migration add-knowledge-graph-tables completed successfully');
  console.log('Knowledge graph foundation is ready for semantic memory and relationship intelligence!');
}

export async function down(db: Database): Promise<void> {
  console.log('Running migration: add-knowledge-graph-tables (down)');

  // Drop indexes first (order doesn't matter for indexes)
  const indexes = [
    'idx_entities_name', 'idx_entities_type', 'idx_entities_type_subtype',
    'idx_entities_confidence', 'idx_entities_source', 'idx_entities_updated',
    'idx_observations_entity', 'idx_observations_type', 'idx_observations_category',
    'idx_observations_content', 'idx_observations_confidence', 'idx_observations_source',
    'idx_observations_validated', 'idx_observations_updated',
    'idx_entity_relations_from', 'idx_entity_relations_to', 'idx_entity_relations_type',
    'idx_entity_relations_type_subtype', 'idx_entity_relations_strength',
    'idx_entity_relations_confidence', 'idx_entity_relations_dates',
    'idx_entity_relations_interaction', 'idx_entity_relations_validated',
    'idx_contact_entities_contact', 'idx_contact_entities_entity', 'idx_contact_entities_primary',
    'idx_company_entities_company', 'idx_company_entities_entity', 'idx_company_entities_primary',
    'idx_observations_entity_type', 'idx_relations_from_type', 'idx_relations_to_type',
    'idx_contact_entities_primary_unique', 'idx_company_entities_primary_unique'
  ];

  for (const index of indexes) {
    try {
      db.exec(`DROP INDEX IF EXISTS ${index};`);
    } catch (error) {
      console.log(`Could not drop index ${index}: ${error}`);
    }
  }

  // Drop tables in reverse order due to foreign key dependencies
  db.exec(`DROP TABLE IF EXISTS knowledge_graph_metadata;`);
  db.exec(`DROP TABLE IF EXISTS company_entities;`);
  db.exec(`DROP TABLE IF EXISTS contact_entities;`);
  db.exec(`DROP TABLE IF EXISTS entity_relations;`);
  db.exec(`DROP TABLE IF EXISTS observations;`);
  db.exec(`DROP TABLE IF EXISTS entities;`);

  console.log('Migration add-knowledge-graph-tables rollback completed');
}
