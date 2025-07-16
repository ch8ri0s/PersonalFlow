import { Database } from 'better-sqlite3';
import { logger } from '../../utils/logger';

export function up(db: Database): void {
  try {
    logger.info('Creating relationship_analyses table...');

    // Enable foreign key constraints - this is critical for constraint enforcement
    db.pragma('foreign_keys = ON');

    // Create the relationship_analyses table with IF NOT EXISTS for safety
    db.exec(`
      CREATE TABLE IF NOT EXISTS relationship_analyses (
        id TEXT PRIMARY KEY,
        contact_id TEXT NOT NULL,
        relationship_score REAL NOT NULL CHECK (relationship_score >= 0.0 AND relationship_score <= 1.0),
        relationship_label TEXT NOT NULL CHECK (relationship_label IN ('Strong', 'Moderate', 'Weak', 'Inactive')),
        next_action TEXT,
        analysis_date INTEGER NOT NULL,
        communication_stats TEXT NOT NULL,
        insights TEXT NOT NULL,
        raw_analysis_data TEXT,
        llm_confidence REAL NOT NULL DEFAULT 0.0,
        created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
        updated_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )
    `);

    // Create indexes for performance
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_relationship_analyses_contact_id 
      ON relationship_analyses(contact_id)
    `);

    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_relationship_analyses_score 
      ON relationship_analyses(relationship_score)
    `);

    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_relationship_analyses_date 
      ON relationship_analyses(analysis_date)
    `);

    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_relationship_analyses_label 
      ON relationship_analyses(relationship_label)
    `);

    // Create trigger to automatically update updated_at timestamp
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS update_relationship_analyses_updated_at
      AFTER UPDATE ON relationship_analyses
      FOR EACH ROW
      BEGIN
        UPDATE relationship_analyses 
        SET updated_at = strftime('%s', 'now') 
        WHERE id = NEW.id;
      END
    `);

    // Verify foreign keys are enabled by checking pragma
    const foreignKeysEnabled = db.pragma('foreign_keys', { simple: true });
    logger.info(`Foreign keys enabled: ${foreignKeysEnabled}`);

    logger.info('Successfully created relationship_analyses table and indexes');
  } catch (error) {
    logger.error('Failed to create relationship_analyses table:', { error: String(error) });
    throw error;
  }
}

export function down(db: Database): void {
  try {
    logger.info('Dropping relationship_analyses table...');

    // Drop trigger first
    db.exec('DROP TRIGGER IF EXISTS update_relationship_analyses_updated_at');

    // Drop indexes
    db.exec('DROP INDEX IF EXISTS idx_relationship_analyses_contact_id');
    db.exec('DROP INDEX IF EXISTS idx_relationship_analyses_score');
    db.exec('DROP INDEX IF EXISTS idx_relationship_analyses_date');
    db.exec('DROP INDEX IF EXISTS idx_relationship_analyses_label');

    // Drop table
    db.exec('DROP TABLE IF EXISTS relationship_analyses');

    logger.info('Successfully dropped relationship_analyses table');
  } catch (error) {
    logger.error('Failed to drop relationship_analyses table:', { error: String(error) });
    throw error;
  }
} 