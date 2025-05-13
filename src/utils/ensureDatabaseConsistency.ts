/**
 * Database consistency checker and fixer
 * Ensures that only .sqlite extension is used across the project
 * and migrates any .db files if needed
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
    const sqliteDbPath = path.join(userDataPath, 'database.sqlite');
    const legacyDbPath = path.join(userDataPath, 'database.db');
    const personalflowDbPath = path.join(userDataPath, 'personalflow.db');
    const personalflowSqlitePath = path.join(userDataPath, 'personalflow.sqlite');
    
    // Check all possible database locations
    const sqliteExists = fs.existsSync(sqliteDbPath);
    const legacyExists = fs.existsSync(legacyDbPath);
    const personalflowExists = fs.existsSync(personalflowDbPath);
    const personalflowSqliteExists = fs.existsSync(personalflowSqlitePath);

    logger.info(`Database file check results:
      - database.sqlite: ${sqliteExists ? 'Exists' : 'Not found'}
      - database.db: ${legacyExists ? 'Exists' : 'Not found'}
      - personalflow.db: ${personalflowExists ? 'Exists' : 'Not found'}
      - personalflow.sqlite: ${personalflowSqliteExists ? 'Exists' : 'Not found'}
    `);

    // If no databases exist, we're done - a new one will be created
    if (!legacyExists && !personalflowExists && !sqliteExists && !personalflowSqliteExists) {
      logger.info('No database files found, will create a new one with .sqlite extension');
      return true;
    }

    // If sqlite version already exists, we're good
    if (sqliteExists) {
      logger.info('Found database.sqlite, using as primary database');
      
      // Backup legacy files if they exist
      if (legacyExists) {
        const backupPath = path.join(userDataPath, `database.db.backup-${Date.now()}`);
        fs.copyFileSync(legacyDbPath, backupPath);
        logger.info(`Backed up legacy database.db to: ${backupPath}`);
      }
      
      if (personalflowExists) {
        const backupPath = path.join(userDataPath, `personalflow.db.backup-${Date.now()}`);
        fs.copyFileSync(personalflowDbPath, backupPath);
        logger.info(`Backed up legacy personalflow.db to: ${backupPath}`);
      }
      
      return true;
    }

    // Migrate from legacy to .sqlite (prioritize database.db)
    if (legacyExists) {
      logger.info('Found legacy database.db, migrating to database.sqlite');
      try {
        // Create a backup first
        const backupPath = path.join(userDataPath, `database.db.backup-${Date.now()}`);
        fs.copyFileSync(legacyDbPath, backupPath);
        
        // Copy to .sqlite file
        fs.copyFileSync(legacyDbPath, sqliteDbPath);
        logger.info(`Migration complete. Database.db backed up to: ${backupPath}`);
        return true;
      } catch (copyError: unknown) {
        const errorMessage = copyError instanceof Error 
          ? copyError.message 
          : String(copyError);
        logger.error('Error during database migration:', { message: errorMessage });
        throw copyError;
      }
    }

    // Try personalflow.db next
    if (personalflowExists) {
      logger.info('Found legacy personalflow.db, migrating to database.sqlite');
      try {
        // Create a backup first
        const backupPath = path.join(userDataPath, `personalflow.db.backup-${Date.now()}`);
        fs.copyFileSync(personalflowDbPath, backupPath);
        
        // Copy to .sqlite file
        fs.copyFileSync(personalflowDbPath, sqliteDbPath);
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

    // Try personalflow.sqlite as last resort
    if (personalflowSqliteExists) {
      logger.info('Found personalflow.sqlite, migrating to database.sqlite');
      try {
        // Create a backup first
        const backupPath = path.join(userDataPath, `personalflow.sqlite.backup-${Date.now()}`);
        fs.copyFileSync(personalflowSqlitePath, backupPath);
        
        // Copy to standard database.sqlite file
        fs.copyFileSync(personalflowSqlitePath, sqliteDbPath);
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

    logger.warn('No database files found that match expected patterns');
    return false;
  } catch (error: any) {
    logger.error('Error ensuring database consistency:', { 
      message: error.message || String(error)
    });
    return false;
  }
} 