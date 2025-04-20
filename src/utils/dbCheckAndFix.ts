/**
 * Database Check and Fix Utility
 * 
 * This script checks for common database issues and fixes them:
 * 1. Verifies database file permissions
 * 2. Ensures all required tables exist and have correct schema
 * 3. Repairs database if possible
 * 
 * Run with: npm run db:check
 */

import fs from 'fs';
import path from 'path';
import { logger } from './logger';
import type { DatabaseService } from '../types/services';

// Define the validation result interface
interface ValidationResult {
  valid: boolean;
  issues: string[];
  warnings: string[];
}

// Define minimal schema validator interface
interface SchemaValidator {
  validate(strict: boolean): Promise<ValidationResult>;
}

// Define App type to match Electron.App's getPath but accept string
interface AppLike {
  getPath(name: string): string;
}

// Handle running outside of Electron
let app: AppLike;

try {
  // Try to load electron directly
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const electron = require('electron');
  app = electron.app;
} catch (error) {
  // Create mock app for running in Node.js environment
  app = {
    getPath: (name: string): string => {
      if (name === 'userData') {
        return path.join(process.cwd(), 'userData');
      }
      return '';
    }
  };
  
  console.log('Running in Node.js environment with mock Electron app');
}

/**
 * Main function to check and fix database issues
 */
async function checkAndFixDatabase(): Promise<boolean> {
  logger.info('Starting database check and fix process');

  try {
    // Get database paths
    const userDataPath = app.getPath('userData');
    const dbPath = path.join(userDataPath, 'database.db');
    const encryptionKeyPath = path.join(userDataPath, 'encryption.key');
    
    logger.info(`Database path: ${dbPath}`);
    
    // Ensure the userData directory exists
    if (!fs.existsSync(userDataPath)) {
      fs.mkdirSync(userDataPath, { recursive: true });
      logger.info(`Created userData directory: ${userDataPath}`);
    }
    
    // Display current database status
    displayDatabaseStatus(dbPath);
    
    // Dynamically import modules (to avoid issues when running outside of Electron)
    let db: DatabaseService;
    let validator: SchemaValidator;
    
    try {
      // Import the database service module
      const databaseModule = await import('../services/DatabaseService');
      // The getInstance method might be a default export or a named export
      const getInstance = databaseModule.getInstance || databaseModule.default?.getInstance;
      
      if (!getInstance) {
        throw new Error('getInstance method not found in DatabaseService module');
      }
      
      db = getInstance(dbPath, encryptionKeyPath);
      
      // Import the schema validator module
      const validatorModule = await import('./schemaValidator');
      const ValidatorClass = validatorModule.SchemaValidator || validatorModule.default?.SchemaValidator;
      
      if (!ValidatorClass) {
        throw new Error('SchemaValidator class not found in schemaValidator module');
      }
      
      validator = new ValidatorClass(db);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to import required modules', { error: errorMessage });
      return false;
    }
    
    // Initialize database
    logger.info('Initializing database service...');
    await db.initialize();
    
    // Validate schema
    logger.info('Validating database schema...');
    
    // First check in non-strict mode to get details
    const validationResult = await validator.validate(false);
    
    if (validationResult.valid) {
      logger.info('Database schema validation successful');
    } else {
      logger.warn('Database schema validation issues found:');
      
      validationResult.issues.forEach((issue, index) => {
        logger.warn(`  - Issue ${index + 1}: ${issue}`);
      });
      
      // Try to fix schema issues
      logger.info('Attempting to fix schema issues...');
      await fixSchemaIssues(db, validationResult);
      
      // Validate again to confirm fixes
      const reValidationResult = await validator.validate(false);
      
      if (reValidationResult.valid || reValidationResult.issues.length < validationResult.issues.length) {
        logger.info('Database schema issues partially or fully fixed');
      } else {
        logger.error('Failed to fix database schema issues');
      }
    }
    
    // Clean up
    await db.shutdown();
    logger.info('Database check and fix completed');
    
    return true;
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    logger.error('Error during database check and fix', { error: err.message });
    return false;
  }
}

/**
 * Display current database status
 */
function displayDatabaseStatus(dbPath: string): void {
  try {
    // Check if database file exists
    if (fs.existsSync(dbPath)) {
      const stats = fs.statSync(dbPath);
      logger.info(`Database file exists (${formatFileSize(stats.size)})`);
      
      // Check permissions
      let permissionsDesc = '';
      
      try {
        fs.accessSync(dbPath, fs.constants.R_OK);
        permissionsDesc += 'Readable: Yes | ';
      } catch (e) {
        permissionsDesc += 'Readable: No | ';
      }
      
      try {
        fs.accessSync(dbPath, fs.constants.W_OK);
        permissionsDesc += 'Writable: Yes';
      } catch (e) {
        permissionsDesc += 'Writable: No';
      }
      
      logger.info(`Database file permissions: ${permissionsDesc}`);
    } else {
      logger.warn('Database file does not exist yet');
    }
    
    // Check database directory permissions
    const dbDir = path.dirname(dbPath);
    
    if (fs.existsSync(dbDir)) {
      let dirPermissionsDesc = '';
      
      try {
        fs.accessSync(dbDir, fs.constants.R_OK);
        dirPermissionsDesc += 'Readable: Yes | ';
      } catch (e) {
        dirPermissionsDesc += 'Readable: No | ';
      }
      
      try {
        fs.accessSync(dbDir, fs.constants.W_OK);
        dirPermissionsDesc += 'Writable: Yes';
      } catch (e) {
        dirPermissionsDesc += 'Writable: No';
      }
      
      logger.info(`Database directory permissions: ${dirPermissionsDesc}`);
    }
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    logger.error('Error checking database status', { error: err.message });
  }
}

/**
 * Fix schema issues in the database
 */
async function fixSchemaIssues(db: DatabaseService, validationResult: ValidationResult): Promise<boolean> {
  try {
    // Get list of missing/invalid tables
    const tableIssues = validationResult.issues
      .filter(issue => issue.includes('Table') && (issue.includes('missing') || issue.includes('couldn\'t be read')))
      .map(issue => {
        // Extract table name from issue description
        const match = issue.match(/Table (\w+)/);
        return match ? match[1] : null;
      })
      .filter(Boolean) as string[];
    
    // Recreate missing tables
    for (const table of tableIssues) {
      logger.info(`Attempting to fix table: ${table}`);
      
      // Use the schema initialization code in DatabaseService
      switch (table) {
        case 'settings':
          await db.executeQuery(`
            CREATE TABLE IF NOT EXISTS settings (
              key TEXT PRIMARY KEY,
              value TEXT,
              encrypted INTEGER DEFAULT 0,
              created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
          `);
          break;
          
        case 'contacts':
          await db.executeQuery(`
            CREATE TABLE IF NOT EXISTS contacts (
              id TEXT PRIMARY KEY,
              first_name TEXT,
              last_name TEXT,
              email TEXT,
              phone TEXT,
              company TEXT,
              job_title TEXT,
              notes TEXT,
              linkedin TEXT,
              twitter TEXT,
              website TEXT,
              created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
          `);
          break;
          
        case 'reminders':
          await db.executeQuery(`
            CREATE TABLE IF NOT EXISTS reminders (
              id TEXT PRIMARY KEY,
              contact_id TEXT,
              title TEXT NOT NULL,
              description TEXT,
              reminder_date TIMESTAMP,
              completed INTEGER DEFAULT 0,
              created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
            )
          `);
          break;
          
        case 'notes':
          await db.executeQuery(`
            CREATE TABLE IF NOT EXISTS notes (
              id TEXT PRIMARY KEY,
              contact_id TEXT,
              content TEXT,
              created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
            )
          `);
          break;
          
        case 'attachments':
          await db.executeQuery(`
            CREATE TABLE IF NOT EXISTS attachments (
              id TEXT PRIMARY KEY,
              contact_id TEXT,
              filename TEXT,
              original_filename TEXT,
              mime_type TEXT,
              size INTEGER,
              created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
            )
          `);
          break;
          
        default:
          logger.warn(`No schema definition available for table: ${table}`);
      }
    }
    
    // Handle column issues
    const columnIssues = validationResult.issues
      .filter(issue => issue.includes('missing columns'));
    
    for (const issue of columnIssues) {
      logger.info(`Found column issue: ${issue}`);
      // We would need to ALTER TABLE to add missing columns,
      // but for now we'll just log the issues to be fixed manually
    }
    
    return true;
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    logger.error('Error fixing schema issues', { error: err.message });
    return false;
  }
}

/**
 * Format file size in human-readable format
 */
function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return bytes + ' bytes';
  } else if (bytes < 1024 * 1024) {
    return (bytes / 1024).toFixed(2) + ' KB';
  } else {
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }
}

// Run the check and fix process if called directly
if (require.main === module) {
  checkAndFixDatabase()
    .then(success => {
      process.exit(success ? 0 : 1);
    })
    .catch(error => {
      const err = error instanceof Error ? error : new Error(String(error));
      logger.error('Unhandled error in database check and fix', { error: err.message });
      process.exit(1);
    });
}

export { checkAndFixDatabase }; 