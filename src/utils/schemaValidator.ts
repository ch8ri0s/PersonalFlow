// SPDX-License-Identifier: EUPL-1.2
/**
 * Database schema validator
 * Validates the database schema against expected structure
 */
import { logger } from './logger';
import { DatabaseError } from './errors';
import { TABLES, VIEWS, INDEXES, SCHEMA_VERSION } from './dbSchema';
import sqlite3 from 'better-sqlite3-multiple-ciphers';

interface TableInfo {
  name: string;
  [key: string]: any;
}

interface SettingsRow {
  value: string;
  [key: string]: any;
}

export interface TableSchema {
  name: string;
  cid: number;
  type: string;
  notnull: number;
  dflt_value: string | null;
  pk: number;
}

export interface SchemaValidationResult {
  valid: boolean;
  issues: string[];
  warnings: string[];
}

export interface TableValidationResult {
  exists: boolean;
  valid: boolean;
  missingColumns: string[];
  message: string;
}

export interface ValidateSchemaResult {
  missingTables: string[];
  tableSchemas: Record<string, TableSchema[]>;
}

/**
 * Schema validator that ensures database schema is correctly set up
 */
export class SchemaValidator {
  private db: sqlite3.Database;

  constructor(db: sqlite3.Database) {
    this.db = db;
  }

  /**
   * Execute validation check and handle errors
   */
  private executeValidationCheck(
    checkFn: () => void,
    errorPrefix: string,
    result: SchemaValidationResult,
    isOptional: boolean,
    strict: boolean
  ): void {
    try {
      checkFn();
    } catch (error) {
      if (error instanceof DatabaseError) {
        const message = `${errorPrefix}: ${error.message}`;
        if (isOptional && !strict) {
          result.warnings.push(message);
        } else {
          result.issues.push(message);
          result.valid = false;
        }
      } else {
        throw error;
      }
    }
  }

  /**
   * Validates the database schema and returns a validation result
   * @param {boolean} strict Whether to validate in strict mode
   * @returns {Promise<SchemaValidationResult>} Validation result
   */
  async validate(strict: boolean): Promise<SchemaValidationResult> {
    const result: SchemaValidationResult = {
      valid: true,
      issues: [],
      warnings: [],
    };

    try {
      // Check schema version (critical)
      this.executeValidationCheck(
        () => this.checkSchemaVersion(),
        'Schema version issue',
        result,
        false,
        strict
      );

      // Validate tables (critical)
      this.executeValidationCheck(
        () => this.validateTables(),
        'Table validation issue',
        result,
        false,
        strict
      );

      // Validate indexes (optional - can be recreated)
      this.executeValidationCheck(
        () => this.validateIndexes(),
        'Index validation issue',
        result,
        true,
        strict
      );

      // Validate views (optional - can be recreated)
      this.executeValidationCheck(
        () => this.validateViews(),
        'View validation issue',
        result,
        true,
        strict
      );

      return result;
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      logger.error('Schema validation failed', { error: err.message });
      result.valid = false;
      result.issues.push(`Unexpected validation error: ${err.message}`);
      return result;
    }
  }

  /**
   * Validates the entire database schema
   * @returns {boolean} True if schema is valid
   */
  validateSchema(): boolean {
    try {
      this.checkSchemaVersion();
      this.validateTables();
      this.validateIndexes();
      this.validateViews();
      return true;
    } catch (error) {
      logger.error('Schema validation failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  /**
   * Ensures schema version in database matches current schema version
   * @throws {DatabaseError} If schema version mismatch
   */
  checkSchemaVersion(): void {
    try {
      // First check if settings table exists
      const tableExists = this.db
        .prepare(
          `
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='settings'
      `
        )
        .get() as TableInfo | undefined;

      if (!tableExists) {
        // Create settings table if it doesn't exist
        this.db.exec(TABLES.settings);
        // Set initial schema version
        this.db
          .prepare(
            `
          INSERT INTO settings (key, value) 
          VALUES ('schema_version', ?)
        `
          )
          .run(SCHEMA_VERSION);
        return;
      }

      // Get current schema version from database
      const versionRow = this.db
        .prepare(
          `
        SELECT value FROM settings 
        WHERE key='schema_version'
      `
        )
        .get() as SettingsRow | undefined;

      if (!versionRow) {
        // Set schema version if not present
        this.db
          .prepare(
            `
          INSERT INTO settings (key, value) 
          VALUES ('schema_version', ?)
        `
          )
          .run(SCHEMA_VERSION);
        return;
      }

      if (parseInt(versionRow.value) !== SCHEMA_VERSION) {
        throw new DatabaseError('Schema version mismatch', {
          currentVersion: versionRow.value,
          requiredVersion: SCHEMA_VERSION,
        });
      }
    } catch (error) {
      if (error instanceof DatabaseError) {
        throw error;
      }
      throw new DatabaseError('Failed to check schema version', {
        originalError: error,
      });
    }
  }

  /**
   * Validates all tables defined in schema
   * @throws {DatabaseError} If table validation fails
   */
  validateTables(): void {
    try {
      Object.entries(TABLES).forEach(([tableName, _tableDefinition]) => {
        this.validateTable(tableName);
      });
    } catch (error) {
      if (error instanceof DatabaseError) {
        throw error;
      }
      throw new DatabaseError('Table validation failed', {
        originalError: error,
      });
    }
  }

  /**
   * Validates a specific table exists
   * @param {string} tableName Table name to validate
   * @throws {DatabaseError} If table doesn't exist
   */
  validateTable(tableName: string): void {
    const tableExists = this.db
      .prepare(
        `
      SELECT name FROM sqlite_master 
      WHERE type='table' AND name=?
    `
      )
      .get(tableName) as TableInfo | undefined;

    if (!tableExists) {
      throw new DatabaseError('Missing required table', { table: tableName });
    }
  }

  /**
   * Validates all indexes are created
   * @throws {DatabaseError} If index validation fails
   */
  validateIndexes(): void {
    try {
      // Get existing indexes
      const indexRows = this.db
        .prepare(
          `
        SELECT name FROM sqlite_master 
        WHERE type='index' AND name NOT LIKE 'sqlite_%'
      `
        )
        .all() as TableInfo[];

      const existingIndexes = new Set(indexRows.map((row) => row.name));

      // Check if expected indexes exist by name pattern
      // We only check for presence since exact definitions can be complex to validate
      for (const indexSql of INDEXES) {
        const indexNameMatch = indexSql.match(
          /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+(\w+)/i
        );
        if (indexNameMatch && indexNameMatch[1]) {
          const indexName = indexNameMatch[1];
          if (!existingIndexes.has(indexName)) {
            logger.warn(`Missing index: ${indexName}, will create it`);
            this.db.exec(indexSql);
          }
        }
      }
    } catch (error) {
      if (error instanceof DatabaseError) {
        throw error;
      }
      throw new DatabaseError('Index validation failed', {
        originalError: error,
      });
    }
  }

  /**
   * Validates all views are created
   * @throws {DatabaseError} If view validation fails
   */
  validateViews(): void {
    try {
      // Get existing views
      const viewRows = this.db
        .prepare(
          `
        SELECT name FROM sqlite_master 
        WHERE type='view'
      `
        )
        .all() as TableInfo[];

      const existingViews = new Set(viewRows.map((row) => row.name));

      // Check if expected views exist and recreate missing ones
      Object.entries(VIEWS).forEach(([viewName, viewDefinition]) => {
        if (!existingViews.has(viewName)) {
          logger.warn(`Missing view: ${viewName}, will create it`);
          this.db.exec(viewDefinition);
        }
      });
    } catch (error) {
      if (error instanceof DatabaseError) {
        throw error;
      }
      throw new DatabaseError('View validation failed', {
        originalError: error,
      });
    }
  }

  /**
   * Creates or updates database schema to current version
   * @returns {boolean} True if schema was successfully created/updated
   */
  createOrUpdateSchema(): boolean {
    try {
      // Begin transaction
      this.db.exec('BEGIN TRANSACTION');

      // Create tables
      Object.values(TABLES).forEach((tableDefinition) => {
        this.db.exec(tableDefinition);
      });

      // Create indexes
      INDEXES.forEach((indexDefinition) => {
        this.db.exec(indexDefinition);
      });

      // Create views
      Object.values(VIEWS).forEach((viewDefinition) => {
        this.db.exec(viewDefinition);
      });

      // Update schema version
      const versionExists = this.db
        .prepare(
          `
        SELECT 1 FROM settings WHERE key = 'schema_version'
      `
        )
        .get() as { '1': number } | undefined;

      if (versionExists) {
        this.db
          .prepare(
            `
          UPDATE settings SET value = ? 
          WHERE key = 'schema_version'
        `
          )
          .run(SCHEMA_VERSION);
      } else {
        this.db
          .prepare(
            `
          INSERT INTO settings (key, value) 
          VALUES ('schema_version', ?)
        `
          )
          .run(SCHEMA_VERSION);
      }

      // Commit transaction
      this.db.exec('COMMIT');
      logger.info('Database schema created/updated successfully');
      return true;
    } catch (error) {
      // Rollback transaction on error
      this.db.exec('ROLLBACK');
      logger.error('Failed to create or update schema:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }
}

// Add default export to maintain compatibility with existing imports
export default SchemaValidator;
