-- Knowledge Graph Schema Migration
-- This script creates the core knowledge graph tables for PersonalFlow CRM

-- Enable foreign keys
PRAGMA foreign_keys = ON;

-- 1. Create entities table - Core knowledge graph nodes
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

-- 2. Create observations table - Discrete facts about entities
CREATE TABLE IF NOT EXISTS observations (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  content TEXT NOT NULL,
  observation_type TEXT NOT NULL CHECK (observation_type IN ('identity', 'behavior', 'preference', 'goal', 'fact', 'skill', 'interest', 'communication_style', 'availability')),
  category TEXT,
  value_type TEXT DEFAULT 'text' CHECK (value_type IN ('text', 'number', 'boolean', 'date', 'json')),
  structured_value JSON,
  confidence_score REAL DEFAULT 1.0 CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
  source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'ai_inference', 'email_parsing', 'calendar_analysis', 'linkedin_scraping', 'conversation')),
  source_reference TEXT,
  tags TEXT,
  validated_by_user BOOLEAN DEFAULT FALSE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
);

-- 3. Create entity_relations table - Rich relationship tracking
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
  metadata JSON,
  source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'ai_inference', 'email_parsing', 'calendar_analysis', 'linkedin_scraping', 'company_tracking')),
  source_reference TEXT,
  interaction_count INTEGER DEFAULT 0,
  last_interaction_date DATETIME,
  tags TEXT,
  validated_by_user BOOLEAN DEFAULT FALSE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (from_entity_id) REFERENCES entities (id) ON DELETE CASCADE,
  FOREIGN KEY (to_entity_id) REFERENCES entities (id) ON DELETE CASCADE,
  CHECK (from_entity_id != to_entity_id)
);

-- 4. Create contact_entities bridge table
CREATE TABLE IF NOT EXISTS contact_entities (
  contact_id TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  is_primary BOOLEAN DEFAULT TRUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (contact_id, entity_id),
  FOREIGN KEY (contact_id) REFERENCES people (id) ON DELETE CASCADE,
  FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
);

-- 5. Create company_entities bridge table
CREATE TABLE IF NOT EXISTS company_entities (
  company_id TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  is_primary BOOLEAN DEFAULT TRUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (company_id, entity_id),
  FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
  FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
);

-- 6. Create knowledge_graph_metadata table
CREATE TABLE IF NOT EXISTS knowledge_graph_metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  value_type TEXT DEFAULT 'string' CHECK (value_type IN ('string', 'number', 'boolean', 'json')),
  description TEXT,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 7. Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);
CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
CREATE INDEX IF NOT EXISTS idx_entities_type_subtype ON entities(type, subtype);
CREATE INDEX IF NOT EXISTS idx_entities_confidence ON entities(confidence_score);
CREATE INDEX IF NOT EXISTS idx_entities_source ON entities(source);
CREATE INDEX IF NOT EXISTS idx_entities_updated ON entities(updated_at);

CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id);
CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(observation_type);
CREATE INDEX IF NOT EXISTS idx_observations_category ON observations(category);
CREATE INDEX IF NOT EXISTS idx_observations_content ON observations(content);
CREATE INDEX IF NOT EXISTS idx_observations_confidence ON observations(confidence_score);
CREATE INDEX IF NOT EXISTS idx_observations_source ON observations(source);
CREATE INDEX IF NOT EXISTS idx_observations_validated ON observations(validated_by_user);
CREATE INDEX IF NOT EXISTS idx_observations_updated ON observations(updated_at);

CREATE INDEX IF NOT EXISTS idx_entity_relations_from ON entity_relations(from_entity_id);
CREATE INDEX IF NOT EXISTS idx_entity_relations_to ON entity_relations(to_entity_id);
CREATE INDEX IF NOT EXISTS idx_entity_relations_type ON entity_relations(relation_type);
CREATE INDEX IF NOT EXISTS idx_entity_relations_type_subtype ON entity_relations(relation_type, relation_subtype);
CREATE INDEX IF NOT EXISTS idx_entity_relations_strength ON entity_relations(strength);
CREATE INDEX IF NOT EXISTS idx_entity_relations_confidence ON entity_relations(confidence_score);
CREATE INDEX IF NOT EXISTS idx_entity_relations_dates ON entity_relations(start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_entity_relations_interaction ON entity_relations(last_interaction_date);
CREATE INDEX IF NOT EXISTS idx_entity_relations_validated ON entity_relations(validated_by_user);

CREATE INDEX IF NOT EXISTS idx_contact_entities_contact ON contact_entities(contact_id);
CREATE INDEX IF NOT EXISTS idx_contact_entities_entity ON contact_entities(entity_id);
CREATE INDEX IF NOT EXISTS idx_contact_entities_primary ON contact_entities(is_primary);

CREATE INDEX IF NOT EXISTS idx_company_entities_company ON company_entities(company_id);
CREATE INDEX IF NOT EXISTS idx_company_entities_entity ON company_entities(entity_id);
CREATE INDEX IF NOT EXISTS idx_company_entities_primary ON company_entities(is_primary);

-- Composite indexes for common queries
CREATE INDEX IF NOT EXISTS idx_observations_entity_type ON observations(entity_id, observation_type);
CREATE INDEX IF NOT EXISTS idx_relations_from_type ON entity_relations(from_entity_id, relation_type);
CREATE INDEX IF NOT EXISTS idx_relations_to_type ON entity_relations(to_entity_id, relation_type);

-- Unique constraints
CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_entities_primary_unique 
ON contact_entities(contact_id) WHERE is_primary = TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_company_entities_primary_unique 
ON company_entities(company_id) WHERE is_primary = TRUE;

-- 8. Insert initial metadata
INSERT OR REPLACE INTO knowledge_graph_metadata (key, value, value_type, description) VALUES 
('schema_version', '1.0.0', 'string', 'Knowledge graph schema version'),
('created_at', datetime('now'), 'string', 'When knowledge graph was initialized'),
('entity_count', '0', 'number', 'Total number of entities'),
('observation_count', '0', 'number', 'Total number of observations'),
('relation_count', '0', 'number', 'Total number of relations'),
('auto_inference_enabled', 'true', 'boolean', 'Whether AI should automatically infer relationships'),
('confidence_threshold', '0.7', 'number', 'Minimum confidence for auto-accepted inferences');

-- 9. Record migration in migrations table
INSERT OR REPLACE INTO migrations (name, executed_at) 
VALUES ('20250101000000-add-knowledge-graph-tables.sql', datetime('now'));

-- Show results
SELECT 'Knowledge Graph Schema Migration Completed Successfully!' as status;
SELECT 'Created tables:' as info;
SELECT name FROM sqlite_master WHERE type='table' AND name IN ('entities', 'observations', 'entity_relations', 'contact_entities', 'company_entities', 'knowledge_graph_metadata');
