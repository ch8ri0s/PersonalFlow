import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating Knowledge Graph schema...');

  // Check if old entities table exists and rename it
  const entitiesTableExists = db
    .prepare(
      `
    SELECT name FROM sqlite_master
    WHERE type='table' AND name='entities'
  `
    )
    .get();

  const legacyTableExists = db
    .prepare(
      `
    SELECT name FROM sqlite_master
    WHERE type='table' AND name='entities_legacy'
  `
    )
    .get();

  // If entities_legacy already exists, we're retrying the migration
  if (legacyTableExists && !entitiesTableExists) {
    console.log('Found entities_legacy from previous attempt, using it...');
  } else if (entitiesTableExists && !legacyTableExists) {
    console.log('Found existing entities table, backing it up...');

    // Rename existing entities table to preserve data
    db.exec(`ALTER TABLE entities RENAME TO entities_legacy`);

    // Drop old indexes and triggers that reference the old entities table
    const indexesAndTriggers = db
      .prepare(
        `
      SELECT name, type FROM sqlite_master
      WHERE (type='index' OR type='trigger')
      AND sql LIKE '%entities%'
    `
      )
      .all();

    for (const item of indexesAndTriggers as any[]) {
      if (
        item.name &&
        !item.name.includes('_legacy') &&
        !item.name.includes('_kg_')
      ) {
        try {
          if (item.type === 'index') {
            db.exec(`DROP INDEX IF EXISTS ${item.name}`);
          } else if (item.type === 'trigger') {
            db.exec(`DROP TRIGGER IF EXISTS ${item.name}`);
          }
        } catch (e) {
          console.log(`Warning: Could not drop ${item.type} ${item.name}:`, e);
        }
      }
    }
  } else if (entitiesTableExists && legacyTableExists) {
    console.log(
      'Both entities and entities_legacy exist, dropping entities and rebuilding...'
    );
    db.exec(`DROP TABLE IF EXISTS entities`);
  }

  const tableExists = legacyTableExists || entitiesTableExists;

  // Create all tables in a transaction
  db.transaction(() => {
    // 1. Entities table - stores all data with KG structure
    db.exec(`
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties JSON NOT NULL,
        embedding BLOB,

        -- Knowledge Graph metadata
        confidence REAL DEFAULT 1.0 CHECK (confidence >= 0 AND confidence <= 1),
        source TEXT DEFAULT 'manual',
        source_metadata JSON,

        -- Encryption support
        is_encrypted BOOLEAN DEFAULT 0,
        encryption_key_id TEXT,
        encrypted_properties BLOB,

        -- Temporal tracking
        valid_from DATETIME DEFAULT CURRENT_TIMESTAMP,
        valid_to DATETIME,
        is_current BOOLEAN DEFAULT 1,

        -- Audit fields
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_by TEXT,
        updated_by TEXT
      )
    `);

    // 2. Relations table - stores all relationships
    db.exec(`
      CREATE TABLE IF NOT EXISTS relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties JSON,

        -- Relationship strength and confidence
        strength REAL DEFAULT 0.5 CHECK (strength >= 0 AND strength <= 1),
        confidence REAL DEFAULT 1.0 CHECK (confidence >= 0 AND confidence <= 1),

        -- Source tracking
        source TEXT DEFAULT 'manual',
        source_metadata JSON,

        -- Temporal validity
        valid_from DATETIME DEFAULT CURRENT_TIMESTAMP,
        valid_to DATETIME,
        is_current BOOLEAN DEFAULT 1,

        -- Audit
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_by TEXT,

        -- Foreign keys
        FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
      )
    `);

    // 3. Observations table - stores facts and events about entities
    db.exec(`
      CREATE TABLE IF NOT EXISTS observations (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,

        -- Observation types aligned with KG best practices
        type TEXT NOT NULL CHECK (type IN ('preference', 'behavior', 'fact', 'insight', 'pattern')),
        category TEXT,

        content TEXT NOT NULL,
        properties JSON,

        -- Confidence and source
        confidence REAL DEFAULT 1.0 CHECK (confidence >= 0 AND confidence <= 1),
        source TEXT DEFAULT 'manual',
        source_metadata JSON,

        -- For AI-inferred observations
        inference_model TEXT,
        inference_version TEXT,
        evidence JSON,

        -- Temporal
        observed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        valid_until DATETIME,
        is_current BOOLEAN DEFAULT 1,

        -- Audit
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_by TEXT,
        verified_by TEXT,
        verified_at DATETIME,

        -- Foreign key
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
      )
    `);
  })();

  console.log('Created core KG tables');

  // Create indexes - verify tables exist first
  try {
    // Indexes for entities
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_kg_entities_type ON entities(type)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_kg_entities_name ON entities(name)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_kg_entities_current ON entities(is_current)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_kg_entities_created ON entities(created_at)`
    );

    // Indexes for relations
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_kg_relations_from ON relations(from_entity_id)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_kg_relations_to ON relations(to_entity_id)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_kg_relations_type ON relations(relation_type)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_kg_relations_current ON relations(is_current)`
    );

    // Indexes for observations
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_kg_observations_entity ON observations(entity_id)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_kg_observations_type ON observations(type)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_kg_observations_confidence ON observations(confidence)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_kg_observations_date ON observations(observed_at)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_kg_observations_category ON observations(category)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_kg_observations_current ON observations(is_current)`
    );

    console.log('Created KG indexes');
  } catch (e) {
    console.log(
      'Warning: Some indexes could not be created, but tables are ready:',
      e
    );
  }

  // Migrate data from legacy entities table if it exists
  if (tableExists) {
    console.log('Migrating data from legacy entities table...');

    db.transaction(() => {
      // Migrate existing entities to new structure
      const stmt = db.prepare(`
        INSERT INTO entities (id, type, name, properties, embedding, created_at, updated_at)
        SELECT
          id,
          type,
          name,
          COALESCE(properties, '{}'),
          embedding,
          created_at,
          updated_at
        FROM entities_legacy
      `);

      const result = stmt.run();
      console.log(`Migrated ${result.changes} entities from legacy table`);
    })();
  }

  console.log('Knowledge Graph schema created successfully');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping Knowledge Graph schema...');

  db.transaction(() => {
    // Drop KG indexes - try each one individually
    try {
      db.exec(`DROP INDEX IF EXISTS idx_kg_observations_current`);
    } catch (e) {}
    try {
      db.exec(`DROP INDEX IF EXISTS idx_kg_observations_category`);
    } catch (e) {}
    try {
      db.exec(`DROP INDEX IF EXISTS idx_kg_observations_date`);
    } catch (e) {}
    try {
      db.exec(`DROP INDEX IF EXISTS idx_kg_observations_confidence`);
    } catch (e) {}
    try {
      db.exec(`DROP INDEX IF EXISTS idx_kg_observations_type`);
    } catch (e) {}
    try {
      db.exec(`DROP INDEX IF EXISTS idx_kg_observations_entity`);
    } catch (e) {}

    try {
      db.exec(`DROP INDEX IF EXISTS idx_kg_relations_current`);
    } catch (e) {}
    try {
      db.exec(`DROP INDEX IF EXISTS idx_kg_relations_type`);
    } catch (e) {}
    try {
      db.exec(`DROP INDEX IF EXISTS idx_kg_relations_to`);
    } catch (e) {}
    try {
      db.exec(`DROP INDEX IF EXISTS idx_kg_relations_from`);
    } catch (e) {}

    try {
      db.exec(`DROP INDEX IF EXISTS idx_kg_entities_created`);
    } catch (e) {}
    try {
      db.exec(`DROP INDEX IF EXISTS idx_kg_entities_current`);
    } catch (e) {}
    try {
      db.exec(`DROP INDEX IF EXISTS idx_kg_entities_name`);
    } catch (e) {}
    try {
      db.exec(`DROP INDEX IF EXISTS idx_kg_entities_type`);
    } catch (e) {}

    // Drop tables
    db.exec(`DROP TABLE IF EXISTS observations`);
    db.exec(`DROP TABLE IF EXISTS relations`);
    db.exec(`DROP TABLE IF EXISTS entities`);

    // Restore legacy entities table if it exists
    const legacyExists = db
      .prepare(
        `
      SELECT name FROM sqlite_master
      WHERE type='table' AND name='entities_legacy'
    `
      )
      .get();

    if (legacyExists) {
      db.exec(`ALTER TABLE entities_legacy RENAME TO entities`);
      console.log('Restored legacy entities table');
    }
  })();

  console.log('Knowledge Graph schema dropped successfully');
}
