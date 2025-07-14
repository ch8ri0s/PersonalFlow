const Database = require('better-sqlite3');
const path = require('path');
const os = require('os');

// Get the database path (same as the application uses)
const userData = path.join(os.homedir(), 'Library', 'Application Support', 'personalflow');
const dbPath = path.join(userData, 'database.db');

console.log('Running knowledge graph migration...');
console.log('Database path:', dbPath);

try {
  const db = new Database(dbPath);
  
  // Check if entities table already exists
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='entities'").all();
  
  if (tables.length > 0) {
    console.log('Entities table already exists!');
    db.close();
    process.exit(0);
  }

  console.log('Creating entities table and knowledge graph schema...');

  // Run the knowledge graph migration (simplified)
  
  // 1. Create entities table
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
  console.log('✓ Created entities table');

  // 2. Create observations table
  db.exec(`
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
  `);
  console.log('✓ Created observations table');

  // 3. Create entity_relations table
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
  `);
  console.log('✓ Created entity_relations table');

  // 4. Create bridge tables
  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_entities (
      contact_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      is_primary BOOLEAN DEFAULT TRUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (contact_id, entity_id),
      FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
    );
  `);
  console.log('✓ Created contact_entities table');

  db.exec(`
    CREATE TABLE IF NOT EXISTS company_entities (
      company_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      is_primary BOOLEAN DEFAULT TRUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (company_id, entity_id),
      FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
    );
  `);
  console.log('✓ Created company_entities table');

  // 5. Create metadata table
  db.exec(`
    CREATE TABLE IF NOT EXISTS knowledge_graph_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      value_type TEXT DEFAULT 'string' CHECK (value_type IN ('string', 'number', 'boolean', 'json')),
      description TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);
  console.log('✓ Created knowledge_graph_metadata table');

  // Insert initial metadata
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
  console.log('✓ Inserted initial metadata');

  // Record the migration as executed
  db.exec(`
    CREATE TABLE IF NOT EXISTS migrations (
      name TEXT PRIMARY KEY,
      executed_at TEXT NOT NULL
    );
  `);
  
  db.exec(`
    INSERT OR REPLACE INTO migrations (name, executed_at) VALUES 
    ('20250101000000-add-knowledge-graph-tables', datetime('now'));
  `);
  console.log('✓ Recorded migration in migrations table');

  db.close();
  
  console.log('\n🎉 Knowledge graph migration completed successfully!');
  console.log('The enhanced contact service should now work properly.');
  
} catch (error) {
  console.error('Migration failed:', error.message);
  process.exit(1);
}