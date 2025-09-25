import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  console.log('Adding vector embedding support to Knowledge Graph...');

  db.transaction(() => {
    // Check if columns already exist
    const tableInfo = db.prepare(`PRAGMA table_info(entities)`).all() as any[];
    const existingColumns = new Set(tableInfo.map(col => col.name));

    // Add vector-specific columns if they don't exist
    if (!existingColumns.has('embedding_model')) {
      db.exec(`ALTER TABLE entities ADD COLUMN embedding_model TEXT`);
    }

    if (!existingColumns.has('embedding_version')) {
      db.exec(`ALTER TABLE entities ADD COLUMN embedding_version TEXT`);
    }

    if (!existingColumns.has('embedding_generated_at')) {
      db.exec(`ALTER TABLE entities ADD COLUMN embedding_generated_at DATETIME`);
    }

    if (!existingColumns.has('embedding_dimensions')) {
      db.exec(`ALTER TABLE entities ADD COLUMN embedding_dimensions INTEGER`);
    }

    // Create vector metadata table for tracking models and configurations
    db.exec(`
      CREATE TABLE IF NOT EXISTS vector_metadata (
        id TEXT PRIMARY KEY,
        model_name TEXT NOT NULL,
        model_version TEXT NOT NULL,
        dimensions INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        config JSON,
        is_active BOOLEAN DEFAULT 1
      )
    `);

    // Create vector index table for fast lookups and clustering
    db.exec(`
      CREATE TABLE IF NOT EXISTS vector_index (
        entity_id TEXT PRIMARY KEY,
        vector_id TEXT NOT NULL,
        similarity_group TEXT,
        cluster_id INTEGER,
        last_indexed DATETIME DEFAULT CURRENT_TIMESTAMP,
        index_version TEXT,
        metadata JSON,
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
      )
    `);

    // Create similarity cache table for fast duplicate detection
    db.exec(`
      CREATE TABLE IF NOT EXISTS similarity_cache (
        id TEXT PRIMARY KEY,
        entity1_id TEXT NOT NULL,
        entity2_id TEXT NOT NULL,
        similarity REAL NOT NULL CHECK (similarity >= 0 AND similarity <= 1),
        calculated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        model_version TEXT,
        is_duplicate BOOLEAN DEFAULT 0,
        FOREIGN KEY (entity1_id) REFERENCES entities(id) ON DELETE CASCADE,
        FOREIGN KEY (entity2_id) REFERENCES entities(id) ON DELETE CASCADE,
        UNIQUE(entity1_id, entity2_id)
      )
    `);

    // Add indexes for performance
    db.exec(`CREATE INDEX IF NOT EXISTS idx_vector_index_cluster ON vector_index(cluster_id)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_vector_index_similarity_group ON vector_index(similarity_group)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_similarity_cache_entity1 ON similarity_cache(entity1_id)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_similarity_cache_entity2 ON similarity_cache(entity2_id)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_similarity_cache_similarity ON similarity_cache(similarity DESC)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_similarity_cache_duplicate ON similarity_cache(is_duplicate)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_entities_embedding_model ON entities(embedding_model)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_entities_embedding_generated ON entities(embedding_generated_at)`);

    // Insert default model configuration
    db.exec(`
      INSERT OR IGNORE INTO vector_metadata (
        id,
        model_name,
        model_version,
        dimensions,
        config
      ) VALUES (
        'default',
        'all-MiniLM-L6-v2',
        '1.0',
        384,
        json('{"normalize": true, "pooling": "mean", "provider": "local"}')
      )
    `);

    console.log('Vector embedding tables and indexes created successfully');
  })();
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Removing vector embedding support...');

  db.transaction(() => {
    // Drop indexes
    db.exec(`DROP INDEX IF EXISTS idx_entities_embedding_generated`);
    db.exec(`DROP INDEX IF EXISTS idx_entities_embedding_model`);
    db.exec(`DROP INDEX IF EXISTS idx_similarity_cache_duplicate`);
    db.exec(`DROP INDEX IF EXISTS idx_similarity_cache_similarity`);
    db.exec(`DROP INDEX IF EXISTS idx_similarity_cache_entity2`);
    db.exec(`DROP INDEX IF EXISTS idx_similarity_cache_entity1`);
    db.exec(`DROP INDEX IF EXISTS idx_vector_index_similarity_group`);
    db.exec(`DROP INDEX IF EXISTS idx_vector_index_cluster`);

    // Drop tables
    db.exec(`DROP TABLE IF EXISTS similarity_cache`);
    db.exec(`DROP TABLE IF EXISTS vector_index`);
    db.exec(`DROP TABLE IF EXISTS vector_metadata`);

    // Note: We don't drop the columns from entities table as that would require
    // recreating the entire table in SQLite, which could cause data loss.
    // The columns can remain as they don't harm the existing structure.

    console.log('Vector embedding support removed');
  })();
}