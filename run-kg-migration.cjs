const Database = require('better-sqlite3');
const path = require('path');

// Database path
const DB_PATH = path.join(__dirname, 'userData', 'database.db');

console.log('🧠 Knowledge Graph Migration Runner');
console.log('Database path:', DB_PATH);

try {
  // Connect to database
  const db = new Database(DB_PATH);
  console.log('✅ Connected to database');

  // Check if migration already exists
  const existingMigrations = db.prepare(`
    SELECT name FROM migrations WHERE name LIKE '%knowledge-graph%'
  `).all();

  if (existingMigrations.length > 0) {
    console.log('⚠️  Knowledge graph migration already exists:', existingMigrations.map(m => m.name));
    console.log('Skipping schema migration...');
  } else {
    console.log('🔄 Running knowledge graph schema migration...');
    
    // Run the schema migration
    runSchemaMigration(db);
    
    // Log the migration
    db.prepare(`
      INSERT INTO migrations (name, executed_at) VALUES (?, ?)
    `).run('20250101000000-add-knowledge-graph-tables.ts', new Date().toISOString());
    
    console.log('✅ Schema migration completed');
  }

  // Check current table status
  console.log('\n📊 Current database tables:');
  const tables = db.prepare(`
    SELECT name FROM sqlite_master WHERE type='table' ORDER BY name
  `).all();
  
  tables.forEach(table => {
    const count = db.prepare(`SELECT COUNT(*) as count FROM ${table.name}`).get();
    console.log(`  - ${table.name}: ${count.count} records`);
  });

  console.log('\n🎉 Migration check completed successfully!');
  db.close();

} catch (error) {
  console.error('❌ Migration failed:', error);
  process.exit(1);
}

function runSchemaMigration(db) {
  console.log('Creating entities table...');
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
    )
  `);

  console.log('Creating observations table...');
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
    )
  `);

  console.log('Creating entity_relations table...');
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
    )
  `);

  console.log('Creating bridge tables...');
  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_entities (
      contact_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      is_primary BOOLEAN DEFAULT TRUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (contact_id, entity_id),
      FOREIGN KEY (contact_id) REFERENCES people (id) ON DELETE CASCADE,
      FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS company_entities (
      company_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      is_primary BOOLEAN DEFAULT TRUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (company_id, entity_id),
      FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
      FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS knowledge_graph_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      value_type TEXT DEFAULT 'string' CHECK (value_type IN ('string', 'number', 'boolean', 'json')),
      description TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  console.log('Creating indexes...');
  const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name)',
    'CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type)',
    'CREATE INDEX IF NOT EXISTS idx_entities_confidence ON entities(confidence_score)',
    'CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id)',
    'CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(observation_type)',
    'CREATE INDEX IF NOT EXISTS idx_entity_relations_from ON entity_relations(from_entity_id)',
    'CREATE INDEX IF NOT EXISTS idx_entity_relations_to ON entity_relations(to_entity_id)',
    'CREATE INDEX IF NOT EXISTS idx_entity_relations_type ON entity_relations(relation_type)',
    'CREATE INDEX IF NOT EXISTS idx_contact_entities_contact ON contact_entities(contact_id)',
    'CREATE INDEX IF NOT EXISTS idx_contact_entities_entity ON contact_entities(entity_id)',
    'CREATE INDEX IF NOT EXISTS idx_company_entities_company ON company_entities(company_id)',
    'CREATE INDEX IF NOT EXISTS idx_company_entities_entity ON company_entities(entity_id)'
  ];

  indexes.forEach(index => {
    db.exec(index);
  });

  console.log('Inserting initial metadata...');
  db.exec(`
    INSERT OR REPLACE INTO knowledge_graph_metadata (key, value, value_type, description) VALUES 
    ('schema_version', '1.0.0', 'string', 'Knowledge graph schema version'),
    ('created_at', datetime('now'), 'string', 'When knowledge graph was initialized'),
    ('entity_count', '0', 'number', 'Total number of entities'),
    ('observation_count', '0', 'number', 'Total number of observations'),
    ('relation_count', '0', 'number', 'Total number of relations'),
    ('auto_inference_enabled', 'true', 'boolean', 'Whether AI should automatically infer relationships'),
    ('confidence_threshold', '0.7', 'number', 'Minimum confidence for auto-accepted inferences')
  `);
}
