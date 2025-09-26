/**
 * Remove legacy vector database tables and complete SQLite-only embedding storage
 * Embeddings are now stored directly in the entities table
 */

import { Database } from 'better-sqlite3';

export async function up(db: Database): Promise<void> {
  console.log('Removing legacy vector database tables...');

  // Drop legacy vector database tables
  const legacyVectorTables = [
    'vector_metadata', // No longer needed - model info stored in entity columns
    'vector_index', // No longer needed - using SQLite for search
    'similarity_cache', // No longer needed - calculated on-demand
  ];

  for (const table of legacyVectorTables) {
    try {
      db.exec(`DROP TABLE IF EXISTS ${table}`);
      console.log(`✅ Dropped legacy vector table: ${table}`);
    } catch (error) {
      console.error(`Failed to drop ${table}:`, error);
    }
  }

  // Ensure the entities table has the embedding column
  const tableInfo = db.prepare(`PRAGMA table_info(entities)`).all() as any[];
  const existingColumns = new Set(tableInfo.map((col) => col.name));

  if (!existingColumns.has('embedding')) {
    console.log('Adding embedding column to entities table...');
    db.exec(`ALTER TABLE entities ADD COLUMN embedding BLOB`);
  }

  // Create index on embedding columns for faster queries
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_embedding_model
    ON entities(embedding_model)
    WHERE embedding IS NOT NULL
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_has_embedding
    ON entities(id)
    WHERE embedding IS NOT NULL
  `);

  console.log(
    '✅ Migration complete: Embeddings are now stored directly in SQLite'
  );
  console.log(
    '✅ Removed dependency on external vector databases (Vectra, LanceDB)'
  );

  // Verify final state
  const remainingTables = db
    .prepare(
      `
    SELECT name FROM sqlite_master
    WHERE type='table'
    AND name NOT IN ('entities', 'relations', 'observations')
    AND name NOT LIKE 'sqlite_%'
  `
    )
    .all();

  if (remainingTables.length === 0) {
    console.log(
      '✅ Database is now pure Knowledge Graph: only entities, relations, and observations tables exist'
    );
  } else {
    console.log(
      '⚠️ Additional tables still exist:',
      remainingTables.map((t: any) => t.name)
    );
  }
}

export async function down(db: Database): Promise<void> {
  // This migration is irreversible
  // The legacy vector tables cannot be restored without data
  console.log(
    'This migration cannot be reversed - legacy vector tables have been removed'
  );
}
