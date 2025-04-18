/**
 * Database schema validator
 * Validates the database schema against expected structure
 */
const logger = require('./logger');

class SchemaValidator {
  constructor(dbService) {
    this.db = dbService;
  }
  
  /**
   * Validate the database schema
   * @param {boolean} strictMode - If true, throw error on schema mismatch, otherwise just log warnings
   * @returns {Promise<object>} - Validation result with valid flag and issues
   */
  async validate(strictMode = true) {
    try {
      logger.info('SchemaValidator.validate - Validating database schema');
      
      // Get schema info from database
      const result = await this.db.validateSchema();
      
      // Collection of issues found
      const issues = [];
      const warnings = [];
      
      // Check for missing tables
      if (result.missingTables.length > 0) {
        const missingTablesMsg = `Missing required tables: ${result.missingTables.join(', ')}`;
        issues.push(missingTablesMsg);
      }
      
      // Define expected columns for each table
      const expectedColumns = {
        contacts: [
          'id', 'first_name', 'last_name', 'email', 'phone', 
          'company', 'job_title', 'notes', 'linkedin', 'twitter', 
          'website', 'created_at', 'updated_at'
        ],
        reminders: [
          'id', 'contact_id', 'title', 'description', 
          'reminder_date', 'completed', 'created_at', 'updated_at'
        ],
        notes: [
          'id', 'contact_id', 'content', 'created_at', 'updated_at'
        ],
        attachments: [
          'id', 'contact_id', 'filename', 'original_filename', 
          'mime_type', 'size', 'created_at'
        ],
        settings: [
          'key', 'value', 'encrypted', 'created_at', 'updated_at'
        ]
      };
      
      // Check each table for required columns
      for (const [table, requiredColumns] of Object.entries(expectedColumns)) {
        if (!result.tableSchemas[table]) {
          // Table is missing or couldn't be read
          if (!result.missingTables.includes(table)) {
            issues.push(`Table ${table} exists but couldn't be read`);
          }
          continue;
        }
        
        const actualColumns = result.tableSchemas[table].map(col => col.name);
        const missingColumns = requiredColumns.filter(col => !actualColumns.includes(col));
        
        if (missingColumns.length > 0) {
          const missingColumnsMsg = `Table ${table} is missing columns: ${missingColumns.join(', ')}`;
          
          // In non-strict mode, missing created_at/updated_at are just warnings
          if (!strictMode && missingColumns.every(col => ['created_at', 'updated_at'].includes(col))) {
            warnings.push(missingColumnsMsg);
          } else {
            issues.push(missingColumnsMsg);
          }
        }
        
        // Check for extra columns (just informational)
        const extraColumns = actualColumns.filter(col => !requiredColumns.includes(col));
        if (extraColumns.length > 0) {
          const extraColumnsMsg = `Table ${table} has extra columns: ${extraColumns.join(', ')}`;
          logger.debug(extraColumnsMsg);
        }
      }
      
      // In strict mode, throw on any issues
      if (strictMode && issues.length > 0) {
        throw new Error(`Schema validation failed: ${issues.join('; ')}`);
      }
      
      // In non-strict mode, log issues as warnings
      if (!strictMode && issues.length > 0) {
        logger.warn(`Schema validation issues found (non-strict mode): ${issues.join('; ')}`);
      }
      
      // Always log warnings
      if (warnings.length > 0) {
        logger.warn(`Schema validation warnings: ${warnings.join('; ')}`);
      }
      
      const isValid = strictMode ? issues.length === 0 : true;
      
      if (isValid) {
        logger.info('SchemaValidator.validate - Database schema is valid');
      }
      
      return {
        valid: isValid,
        issues,
        warnings
      };
    } catch (error) {
      logger.error(`SchemaValidator.validate - Schema validation failed: ${error.message}`);
      
      if (strictMode) {
        throw error;
      } else {
        logger.warn('Continuing despite schema validation failure (non-strict mode)');
        return {
          valid: false,
          issues: [error.message],
          warnings: []
        };
      }
    }
  }
  
  /**
   * Check if a specific table exists and has required columns
   * @param {string} tableName - Name of the table to check
   * @param {string[]} requiredColumns - List of required columns
   * @returns {Promise<object>} - Object with exists and valid flags
   */
  async validateTable(tableName, requiredColumns) {
    try {
      // Check if table exists
      const tables = await this.db.dbAll("SELECT name FROM sqlite_master WHERE type='table' AND name=?", [tableName]);
      
      if (tables.length === 0) {
        return {
          exists: false,
          valid: false,
          missingColumns: [],
          message: `Table ${tableName} does not exist`
        };
      }
      
      // Get columns
      const columns = await this.db.dbAll(`PRAGMA table_info(${tableName})`);
      const columnNames = columns.map(col => col.name);
      
      // Check for missing columns
      const missingColumns = requiredColumns.filter(col => !columnNames.includes(col));
      
      return {
        exists: true,
        valid: missingColumns.length === 0,
        missingColumns,
        message: missingColumns.length === 0 
          ? `Table ${tableName} is valid` 
          : `Table ${tableName} is missing columns: ${missingColumns.join(', ')}`
      };
    } catch (error) {
      logger.error(`SchemaValidator.validateTable - Error validating table ${tableName}: ${error.message}`);
      return {
        exists: false,
        valid: false,
        missingColumns: [],
        message: `Error validating table ${tableName}: ${error.message}`
      };
    }
  }
}

module.exports = SchemaValidator; 