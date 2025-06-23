import { Database } from 'better-sqlite3';
import { logger } from '../../utils/logger';

/**
 * Migration to add missing 'sector' column to companies table.
 * Some early adopter databases were created before the sector column existed
 * and the upgrade migration was not applied correctly. This migration is
 * idempotent – it checks for the column first and only adds it when missing.
 */

export async function up(db: Database): Promise<void> {
  logger.info('Running migration: add-sector-column-to-companies (up)');

  try {
    const columns = db.prepare('PRAGMA table_info(companies)').all();
    const hasSector = columns.some((c: any) => c.name === 'sector');

    if (!hasSector) {
      logger.info('Adding missing "sector" column to companies table');
      db.exec('ALTER TABLE companies ADD COLUMN sector TEXT;');
      // Optional: create an index for the new column to keep queries fast
      db.exec('CREATE INDEX IF NOT EXISTS idx_companies_sector ON companies(sector);');
    } else {
      logger.info('Column "sector" already exists – skipping');
    }
  } catch (error: any) {
    logger.error('Failed to add "sector" column:', { error: error.message });
    throw error;
  }

  logger.info('Migration add-sector-column-to-companies completed');
}

export async function down(db: Database): Promise<void> {
  logger.info('Running migration: add-sector-column-to-companies (down)');
  // SQLite cannot DROP COLUMN easily. We leave the column in place and just log.
  logger.warn('SQLite does not support DROP COLUMN – manual rollback would be required');
} 