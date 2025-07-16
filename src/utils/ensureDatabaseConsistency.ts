/**
 * Database consistency checker and fixer
 * Ensures that database.db is used as the primary database
 * and handles any legacy database files
 */

import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import { logger } from './logger';

/**
 * Check for database files and ensure consistent naming
 */
export async function ensureDatabaseConsistency(): Promise<boolean> {
  try {
    const userDataPath = app.getPath('userData');
    logger.info(`Checking database consistency in: ${userDataPath}`);

    // Define all possible paths
    const primaryDbPath = path.join(userDataPath, 'database.db');
    const personalflowDbPath = path.join(userDataPath, 'personalflow.db');
    const sqliteDbPath = path.join(userDataPath, 'database.sqlite');
    const personalflowSqlitePath = path.join(userDataPath, 'personalflow.sqlite');
    
    // Check all possible database locations
    const primaryExists = fs.existsSync(primaryDbPath);
    const personalflowExists = fs.existsSync(personalflowDbPath);
    const sqliteExists = fs.existsSync(sqliteDbPath);
    const personalflowSqliteExists = fs.existsSync(personalflowSqlitePath);

    logger.info(`Database file check results:
      - database.db: ${primaryExists ? 'Exists' : 'Not found'}
      - personalflow.db: ${personalflowExists ? 'Exists' : 'Not found'}
      - database.sqlite: ${sqliteExists ? 'Exists' : 'Not found'}
      - personalflow.sqlite: ${personalflowSqliteExists ? 'Exists' : 'Not found'}
    `);

    // If primary database exists, we're good
    if (primaryExists) {
      logger.info('Found database.db, using as primary database');
      
      // Clean up any empty legacy files
      if (sqliteExists) {
        try {
          const stats = fs.statSync(sqliteDbPath);
          if (stats.size === 0) {
            fs.unlinkSync(sqliteDbPath);
            logger.info('Removed empty database.sqlite file');
          } else {
            const backupPath = path.join(userDataPath, `database.sqlite.backup-${Date.now()}`);
            fs.copyFileSync(sqliteDbPath, backupPath);
            logger.info(`Backed up database.sqlite to: ${backupPath}`);
          }
        } catch (error) {
          logger.warn('Could not clean up database.sqlite:', { error: error instanceof Error ? error.message : String(error) });
        }
      }
      
      if (personalflowExists) {
        const backupPath = path.join(userDataPath, `personalflow.db.backup-${Date.now()}`);
        fs.copyFileSync(personalflowDbPath, backupPath);
        logger.info(`Backed up legacy personalflow.db to: ${backupPath}`);
      }
      
      return true;
    }

    // If no primary database, try to migrate from other sources
    if (personalflowExists) {
      logger.info('Found legacy personalflow.db, migrating to database.db');
      try {
        // Create a backup first
        const backupPath = path.join(userDataPath, `personalflow.db.backup-${Date.now()}`);
        fs.copyFileSync(personalflowDbPath, backupPath);
        
        // Copy to primary database file
        fs.copyFileSync(personalflowDbPath, primaryDbPath);
        logger.info(`Migration complete. Personalflow.db backed up to: ${backupPath}`);
        return true;
      } catch (copyError: unknown) {
        const errorMessage = copyError instanceof Error 
          ? copyError.message 
          : String(copyError);
        logger.error('Error during database migration:', { message: errorMessage });
        throw copyError;
      }
    }

    // Try database.sqlite as fallback
    if (sqliteExists) {
      logger.info('Found database.sqlite, migrating to database.db');
      try {
        // Create a backup first
        const backupPath = path.join(userDataPath, `database.sqlite.backup-${Date.now()}`);
        fs.copyFileSync(sqliteDbPath, backupPath);
        
        // Copy to primary database file
        fs.copyFileSync(sqliteDbPath, primaryDbPath);
        logger.info(`Migration complete. Database.sqlite backed up to: ${backupPath}`);
        return true;
      } catch (copyError: unknown) {
        const errorMessage = copyError instanceof Error 
          ? copyError.message 
          : String(copyError);
        logger.error('Error during database migration:', { message: errorMessage });
        throw copyError;
      }
    }

    // Try personalflow.sqlite as last resort
    if (personalflowSqliteExists) {
      logger.info('Found personalflow.sqlite, migrating to database.db');
      try {
        // Create a backup first
        const backupPath = path.join(userDataPath, `personalflow.sqlite.backup-${Date.now()}`);
        fs.copyFileSync(personalflowSqlitePath, backupPath);
        
        // Copy to primary database file
        fs.copyFileSync(personalflowSqlitePath, primaryDbPath);
        logger.info(`Migration complete. Personalflow.sqlite backed up to: ${backupPath}`);
        return true;
      } catch (copyError: unknown) {
        const errorMessage = copyError instanceof Error 
          ? copyError.message 
          : String(copyError);
        logger.error('Error during database migration:', { message: errorMessage });
        throw copyError;
      }
    }

    // If no databases exist, that's fine - a new one will be created
    logger.info('No database files found, will create a new database.db');
    return true;
  } catch (error: any) {
    logger.error('Error ensuring database consistency:', { 
      message: error.message || String(error)
    });
    return false;
  }
} 