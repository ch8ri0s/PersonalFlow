// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Migration: Add Embedding Status Tracking
 *
 * Purpose: Add persistent tracking for embedding generation status and failures
 *
 * Changes:
 * 1. Add embedding_status column to entities table
 * 2. Create embeddings_errors table for error tracking
 * 3. Add indexes for query optimization
 *
 * Background:
 * - Solves CRITICAL-3: Race condition between entity creation and embedding storage
 * - Enables retry mechanism for failed embeddings
 * - Provides observability for embedding generation health
 */
export async function up(db: Database.Database): Promise<void> {
  console.log('Adding embedding status tracking...');

  // 1. Add embedding_status column to entities table
  db.exec(`
    ALTER TABLE entities ADD COLUMN embedding_status TEXT DEFAULT 'none'
  `);

  console.log('✓ Added embedding_status column to entities table');

  // 2. Create embeddings_errors table for persistent error tracking
  db.exec(`
    CREATE TABLE IF NOT EXISTS embeddings_errors (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      error_message TEXT NOT NULL,
      error_stack TEXT,
      attempt_count INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_attempt_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    )
  `);

  console.log('✓ Created embeddings_errors table');

  // 3. Add indexes for query optimization
  db.exec(`
    -- Index for finding entities by embedding status (excludes 'none' for efficiency)
    CREATE INDEX IF NOT EXISTS idx_entities_embedding_status
    ON entities(embedding_status)
    WHERE embedding_status != 'none';

    -- Index for finding errors by entity
    CREATE INDEX IF NOT EXISTS idx_embeddings_errors_entity
    ON embeddings_errors(entity_id);

    -- Index for finding entities by attempt count (for retry prioritization)
    CREATE INDEX IF NOT EXISTS idx_embeddings_errors_attempts
    ON embeddings_errors(attempt_count);

    -- Index for finding errors by entity type (for monitoring)
    CREATE INDEX IF NOT EXISTS idx_embeddings_errors_type
    ON embeddings_errors(entity_type);

    -- Index for finding recent errors (for debugging)
    CREATE INDEX IF NOT EXISTS idx_embeddings_errors_created
    ON embeddings_errors(created_at DESC);
  `);

  console.log('✓ Created indexes for embedding status queries');

  // 4. Set default status for existing entities with embeddings
  db.exec(`
    UPDATE entities
    SET embedding_status = 'ready'
    WHERE embedding IS NOT NULL AND embedding_status = 'none'
  `);

  console.log('✓ Updated existing entities with embeddings to status=ready');

  console.log('Embedding status tracking migration completed successfully');
  console.log('');
  console.log('Status Values:');
  console.log('  - none: No embedding (default for new entities)');
  console.log('  - pending: Embedding generation queued/in-progress');
  console.log('  - ready: Embedding successfully generated');
  console.log('  - failed: Embedding generation failed after retries');
  console.log('');
  console.log('Tables Created:');
  console.log(
    '  - embeddings_errors: Tracks all embedding generation failures for debugging'
  );
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Reverting embedding status tracking migration...');

  // Drop indexes
  db.exec(`
    DROP INDEX IF EXISTS idx_entities_embedding_status;
    DROP INDEX IF EXISTS idx_embeddings_errors_entity;
    DROP INDEX IF EXISTS idx_embeddings_errors_attempts;
    DROP INDEX IF EXISTS idx_embeddings_errors_type;
    DROP INDEX IF EXISTS idx_embeddings_errors_created;
  `);

  // Drop embeddings_errors table
  db.exec(`
    DROP TABLE IF EXISTS embeddings_errors;
  `);

  // Note: Cannot drop column in SQLite (would require table recreation)
  // The embedding_status column will remain but be unused

  console.log('Embedding status tracking migration reverted');
}
