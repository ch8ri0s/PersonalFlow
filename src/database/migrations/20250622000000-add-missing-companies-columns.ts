import { Database } from 'better-sqlite3';
import { logger } from '../../utils/logger';

export const up = async (db: Database): Promise<void> => {
  logger.info('Adding missing columns to companies table...');
  
  try {
    // Check current table structure
    const columns = db.prepare('PRAGMA table_info(companies)').all();
    const existingColumns = columns.map((col: any) => col.name);
    
    // Define the columns we need to add
    const columnsToAdd = [
      { name: 'size', type: 'TEXT', defaultValue: null },
      { name: 'location', type: 'TEXT', defaultValue: null },
      { name: 'linkedin', type: 'TEXT', defaultValue: null },
      { name: 'description', type: 'TEXT', defaultValue: null },
      { name: 'logo_url', type: 'TEXT', defaultValue: null }
    ];
    
    // Add missing columns
    for (const column of columnsToAdd) {
      if (!existingColumns.includes(column.name)) {
        const sql = `ALTER TABLE companies ADD COLUMN ${column.name} ${column.type}`;
        logger.info(`Adding column: ${column.name}`);
        db.exec(sql);
      } else {
        logger.info(`Column ${column.name} already exists, skipping`);
      }
    }
    
    logger.info('Successfully added missing columns to companies table');
    
  } catch (error: any) {
    logger.error('Failed to add missing columns to companies table:', { error: error.message });
    throw error;
  }
};

export const down = async (db: Database): Promise<void> => {
  logger.info('Removing added columns from companies table...');
  
  // Note: SQLite doesn't support DROP COLUMN directly
  // We would need to recreate the table to remove columns
  // For now, we'll just log that this migration cannot be easily reverted
  logger.warn('Cannot easily revert this migration - SQLite does not support DROP COLUMN');
  logger.warn('If reversal is needed, manual database restoration would be required');
}; 