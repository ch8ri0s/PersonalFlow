const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// Import schema definitions
const { TABLES, INDEXES, VIEWS, SCHEMA_VERSION } = require('../dist/utils/dbSchema');

// Database path
const dbPath = path.join(__dirname, '..', 'src', 'database', 'PersonalFlow.db');
console.log('Database path:', dbPath);

// Ensure directory exists
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

try {
  // Create database
  const db = new Database(dbPath);
  
  console.log('Initializing database...');
  
  // Set up database configuration
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('foreign_keys = ON');
  db.pragma('page_size = 4096');
  db.pragma('cache_size = -2000');
  db.pragma('synchronous = NORMAL');
  db.pragma('temp_store = MEMORY');
  db.pragma('mmap_size = 268435456');
  
  // Initialize schema within transaction
  db.exec('BEGIN TRANSACTION');
  
  try {
    // Create tables
    console.log('Creating tables...');
    Object.entries(TABLES).forEach(([name, sql]) => {
      console.log(`  Creating table: ${name}`);
      db.exec(sql);
    });
    
    // Create indexes
    console.log('Creating indexes...');
    INDEXES.forEach((sql, index) => {
      console.log(`  Creating index ${index + 1}/${INDEXES.length}`);
      db.exec(sql);
    });
    
    // Create views
    console.log('Creating views...');
    Object.entries(VIEWS).forEach(([name, sql]) => {
      console.log(`  Creating view: ${name}`);
      db.exec(sql);
    });
    
    // Set schema version
    db.pragma(`user_version = ${SCHEMA_VERSION}`);
    
    db.exec('COMMIT');
    console.log('Schema initialization completed successfully');
    
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  
  // Now run migrations
  console.log('\nRunning migrations...');
  
  // Create migration tracking table
  db.exec(`
    CREATE TABLE IF NOT EXISTS migrations_lock (
      id INTEGER PRIMARY KEY
    );
  `);
  
  db.exec(`
    CREATE TABLE IF NOT EXISTS migrations_meta (
      name TEXT PRIMARY KEY,
      executed_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);
  
  // Get list of migration files
  const migrationsDir = path.join(__dirname, '..', 'src', 'database', 'migrations');
  const migrationFiles = fs.readdirSync(migrationsDir)
    .filter(file => file.endsWith('.ts'))
    .sort();
  
  console.log(`Found ${migrationFiles.length} migration files`);
  
  // For now, let's manually run the knowledge graph migration
  const knowledgeGraphMigration = migrationFiles.find(f => f.includes('add-knowledge-graph-tables'));
  if (knowledgeGraphMigration) {
    console.log(`Running knowledge graph migration: ${knowledgeGraphMigration}`);
    
    // Since we can't easily import TypeScript in this script, let's recreate the migration
    console.log('Creating knowledge graph tables...');
    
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
    console.log('Created entities table');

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
    console.log('Created observations table');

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
    console.log('Created entity_relations table');

    // 4. Create contact_entities bridge table
    db.exec(`
      CREATE TABLE IF NOT EXISTS contact_entities (
        contact_id TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        is_primary BOOLEAN DEFAULT TRUE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (contact_id, entity_id),
        FOREIGN KEY (contact_id) REFERENCES people (id) ON DELETE CASCADE,
        FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
      );
    `);
    console.log('Created contact_entities bridge table');

    // 5. Create company_entities bridge table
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

    // 6. Create knowledge_graph_metadata table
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

    // Create indexes for knowledge graph tables
    console.log('Creating knowledge graph indexes...');
    const kgIndexes = [
      `CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);`,
      `CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);`,
      `CREATE INDEX IF NOT EXISTS idx_entities_type_subtype ON entities(type, subtype);`,
      `CREATE INDEX IF NOT EXISTS idx_entities_confidence ON entities(confidence_score);`,
      `CREATE INDEX IF NOT EXISTS idx_entities_source ON entities(source);`,
      `CREATE INDEX IF NOT EXISTS idx_entities_updated ON entities(updated_at);`,
      `CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id);`,
      `CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(observation_type);`,
      `CREATE INDEX IF NOT EXISTS idx_observations_category ON observations(category);`,
      `CREATE INDEX IF NOT EXISTS idx_observations_content ON observations(content);`,
      `CREATE INDEX IF NOT EXISTS idx_observations_confidence ON observations(confidence_score);`,
      `CREATE INDEX IF NOT EXISTS idx_observations_source ON observations(source);`,
      `CREATE INDEX IF NOT EXISTS idx_observations_validated ON observations(validated_by_user);`,
      `CREATE INDEX IF NOT EXISTS idx_observations_updated ON observations(updated_at);`,
      `CREATE INDEX IF NOT EXISTS idx_entity_relations_from ON entity_relations(from_entity_id);`,
      `CREATE INDEX IF NOT EXISTS idx_entity_relations_to ON entity_relations(to_entity_id);`,
      `CREATE INDEX IF NOT EXISTS idx_entity_relations_type ON entity_relations(relation_type);`,
      `CREATE INDEX IF NOT EXISTS idx_entity_relations_type_subtype ON entity_relations(relation_type, relation_subtype);`,
      `CREATE INDEX IF NOT EXISTS idx_entity_relations_strength ON entity_relations(strength);`,
      `CREATE INDEX IF NOT EXISTS idx_entity_relations_confidence ON entity_relations(confidence_score);`,
      `CREATE INDEX IF NOT EXISTS idx_entity_relations_dates ON entity_relations(start_date, end_date);`,
      `CREATE INDEX IF NOT EXISTS idx_entity_relations_interaction ON entity_relations(last_interaction_date);`,
      `CREATE INDEX IF NOT EXISTS idx_entity_relations_validated ON entity_relations(validated_by_user);`,
      `CREATE INDEX IF NOT EXISTS idx_contact_entities_contact ON contact_entities(contact_id);`,
      `CREATE INDEX IF NOT EXISTS idx_contact_entities_entity ON contact_entities(entity_id);`,
      `CREATE INDEX IF NOT EXISTS idx_contact_entities_primary ON contact_entities(is_primary);`,
      `CREATE INDEX IF NOT EXISTS idx_company_entities_company ON company_entities(company_id);`,
      `CREATE INDEX IF NOT EXISTS idx_company_entities_entity ON company_entities(entity_id);`,
      `CREATE INDEX IF NOT EXISTS idx_company_entities_primary ON company_entities(is_primary);`,
      `CREATE INDEX IF NOT EXISTS idx_observations_entity_type ON observations(entity_id, observation_type);`,
      `CREATE INDEX IF NOT EXISTS idx_relations_from_type ON entity_relations(from_entity_id, relation_type);`,
      `CREATE INDEX IF NOT EXISTS idx_relations_to_type ON entity_relations(to_entity_id, relation_type);`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_entities_primary_unique ON contact_entities(contact_id) WHERE is_primary = TRUE;`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_company_entities_primary_unique ON company_entities(company_id) WHERE is_primary = TRUE;`
    ];
    
    kgIndexes.forEach(sql => {
      db.exec(sql);
    });
    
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
    
    // Mark migration as executed
    db.exec(`INSERT INTO migrations_meta (name) VALUES ('${knowledgeGraphMigration}')`);
    
    console.log('Knowledge graph migration completed successfully');
  }
  
  // Now check the database structure
  console.log('\n=== Final Database Structure ===');
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
  console.log(`Total tables: ${tables.length}`);
  tables.forEach(table => {
    const count = db.prepare(`SELECT COUNT(*) as count FROM ${table.name}`).get();
    console.log(`  - ${table.name}: ${count.count} records`);
  });
  
  db.close();
  console.log('\n✅ Database initialization completed successfully!');
  
} catch (error) {
  console.error('❌ Error initializing database:', error);
  process.exit(1);
}