/**
 * Migration: Add Contact Methods Constraints and Indexes
 * Created at: 2025-07-04T00:00:01.000Z
 * 
 * This migration adds missing constraints and indexes to the contact_methods table
 * to ensure data integrity and optimize query performance.
 */

import { Database } from 'better-sqlite3';
import { logger } from '../../utils/logger';

export async function up(db: Database): Promise<void> {
  logger.info('Adding contact methods constraints and indexes...');

  try {
    // Add unique constraint for primary methods per contact per type
    // This ensures only one primary method of each type per contact
    await db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_methods_primary_per_type 
      ON contact_methods(contact_id, method_type) WHERE is_primary = 1
    `);

    // Add composite index for common query patterns
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_contact_methods_lookup 
      ON contact_methods(contact_id, method_type, is_primary)
    `);

    // Add index for value searches (e.g., finding contact by email)
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_contact_methods_value_lookup 
      ON contact_methods(method_type, value)
    `);

    // Add index for method type and subtype combinations
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_contact_methods_type_subtype 
      ON contact_methods(method_type, subtype)
    `);

    // Add index for created_at for temporal queries
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_contact_methods_created_at 
      ON contact_methods(created_at)
    `);

    // Add index for updated_at for recent changes queries
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_contact_methods_updated_at 
      ON contact_methods(updated_at)
    `);

    // Ensure foreign key constraint exists (should already be there from graph schema migration)
    // This is a safety check in case the migration order changes
    const tableInfo = await db.prepare(`
      SELECT sql FROM sqlite_master 
      WHERE type='table' AND name='contact_methods'
    `).get() as { sql: string } | undefined;

    if (tableInfo && !tableInfo.sql.includes('FOREIGN KEY')) {
      logger.warn('Foreign key constraint missing from contact_methods table');
      // Note: SQLite doesn't support adding foreign keys to existing tables
      // This would require recreating the table, which is complex
      // The graph schema migration should have already handled this
    }

    // Validate that the contact_methods table has the expected structure
    const columnInfo = await db.prepare(`
      PRAGMA table_info(contact_methods)
    `).all() as Array<{ name: string; type: string; notnull: number; pk: number }>;

    const expectedColumns = ['id', 'contact_id', 'method_type', 'subtype', 'value', 'is_primary', 'metadata', 'created_at', 'updated_at'];
    const actualColumns = columnInfo.map(col => col.name);
    
    for (const expectedCol of expectedColumns) {
      if (!actualColumns.includes(expectedCol)) {
        throw new Error(`Missing expected column: ${expectedCol} in contact_methods table`);
      }
    }

    // Add CHECK constraint for method_type if it doesn't exist
    // Note: SQLite doesn't support adding CHECK constraints to existing tables
    // The graph schema migration should have already included this
    
    logger.info('Contact methods constraints and indexes added successfully');

    // Log current index count for verification
    const indexes = await db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='index' AND tbl_name='contact_methods'
    `).all() as Array<{ name: string }>;
    
    logger.info(`Contact methods table now has ${indexes.length} indexes:`, {
      indexes: indexes.map(idx => idx.name)
    });

  } catch (error) {
    logger.error('Failed to add contact methods constraints:', error as Error);
    throw error;
  }
}

export async function down(db: Database): Promise<void> {
  logger.info('Removing contact methods constraints and indexes...');

  try {
    // Drop the indexes we created
    await db.exec(`DROP INDEX IF EXISTS idx_contact_methods_primary_per_type`);
    await db.exec(`DROP INDEX IF EXISTS idx_contact_methods_lookup`);
    await db.exec(`DROP INDEX IF EXISTS idx_contact_methods_value_lookup`);
    await db.exec(`DROP INDEX IF EXISTS idx_contact_methods_type_subtype`);
    await db.exec(`DROP INDEX IF EXISTS idx_contact_methods_created_at`);
    await db.exec(`DROP INDEX IF EXISTS idx_contact_methods_updated_at`);

    logger.info('Contact methods constraints and indexes removed successfully');

  } catch (error) {
    logger.error('Failed to remove contact methods constraints:', error as Error);
    throw error;
  }
}