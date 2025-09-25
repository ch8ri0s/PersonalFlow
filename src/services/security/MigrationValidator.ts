/**
 * Migration Security Validator
 *
 * Validates database migrations for security issues:
 * - Table name whitelisting
 * - SQL injection prevention
 * - Dangerous operation detection
 * - Schema consistency checks
 */

import { Database } from 'better-sqlite3';
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import * as path from 'path';
import * as fs from 'fs';

export interface MigrationValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  securityIssues: string[];
}

export interface MigrationSecurityConfig {
  allowedTables: string[];
  allowedOperations: string[];
  forbiddenPatterns: RegExp[];
  requireExplicitTableNames: boolean;
}

/**
 * Migration Security Validator
 * Prevents dangerous migrations and enforces schema security
 */
export class MigrationValidator {
  private static instance: MigrationValidator | null = null;

  // Default security configuration for PersonalFlow CRM
  private readonly defaultConfig: MigrationSecurityConfig = {
    // Knowledge Graph Core Tables + PersonalFlow specific tables
    allowedTables: [
      // Core KG tables
      'entities',
      'relations',
      'observations',
      'migrations',

      // Legacy tables being migrated
      'contacts',
      'companies',
      'tags',
      'contact_emails',
      'contact_phones',
      'contact_tags',
      'company_tags',

      // Settings and configuration
      'settings',
      'user_preferences',
      'integrations',

      // Temporary migration tables
      'migration_temp_*',
      'backup_*',

      // Indexes and views
      'idx_*',
      'view_*',

      // SQLite system tables (read-only access)
      'sqlite_master',
      'sqlite_sequence',
      'sqlite_temp_master'
    ],

    allowedOperations: [
      'CREATE TABLE',
      'ALTER TABLE',
      'DROP TABLE',
      'CREATE INDEX',
      'DROP INDEX',
      'CREATE VIEW',
      'DROP VIEW',
      'INSERT',
      'UPDATE',
      'DELETE',
      'SELECT'
    ],

    forbiddenPatterns: [
      // SQL injection attempts
      /union\s+select/i,
      /drop\s+database/i,
      /truncate\s+table/i,

      // Dangerous functions
      /load_extension/i,
      /attach\s+database/i,
      /pragma\s+(main\.|temp\.)?[^(]*\s*=\s*/i, // PRAGMA with assignment

      // File operations
      /readfile|writefile|edit/i,

      // Potential backdoors
      /exec|system|shell|cmd/i,

      // Suspicious patterns
      /char\s*\(\s*\d+\s*\)|ascii\s*\(/i, // Char encoding tricks
      /0x[0-9a-f]+/i, // Hex literals

      // Dynamic SQL construction
      /execute\s*\(|eval\s*\(/i
    ],

    requireExplicitTableNames: true
  };

  private constructor(private config: MigrationSecurityConfig = this.defaultConfig) {}

  static getInstance(config?: MigrationSecurityConfig): MigrationValidator {
    if (!MigrationValidator.instance) {
      MigrationValidator.instance = new MigrationValidator(config);
    }
    return MigrationValidator.instance;
  }

  /**
   * Validate a migration file before execution
   */
  async validateMigrationFile(filePath: string): Promise<ServiceResult<MigrationValidationResult>> {
    try {
      if (!fs.existsSync(filePath)) {
        return ServiceResultBuilder.error(`Migration file not found: ${filePath}`);
      }

      const content = fs.readFileSync(filePath, 'utf8');
      return await this.validateMigrationContent(content, path.basename(filePath));
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Failed to validate migration file:', { filePath, error: errorMessage });
      return ServiceResultBuilder.error(`Failed to validate migration: ${errorMessage}`);
    }
  }

  /**
   * Validate migration content (SQL and TypeScript)
   */
  async validateMigrationContent(content: string, filename?: string): Promise<ServiceResult<MigrationValidationResult>> {
    try {
      const result: MigrationValidationResult = {
        valid: true,
        errors: [],
        warnings: [],
        securityIssues: []
      };

      // Extract SQL statements from TypeScript migration file
      const sqlStatements = this.extractSQLStatements(content);

      // Validate each SQL statement
      for (const sql of sqlStatements) {
        const validation = this.validateSQLStatement(sql);

        result.errors.push(...validation.errors);
        result.warnings.push(...validation.warnings);
        result.securityIssues.push(...validation.securityIssues);
      }

      // Check for TypeScript security issues
      const tsValidation = this.validateTypeScriptContent(content);
      result.errors.push(...tsValidation.errors);
      result.warnings.push(...tsValidation.warnings);
      result.securityIssues.push(...tsValidation.securityIssues);

      // Overall validation status
      result.valid = result.errors.length === 0 && result.securityIssues.length === 0;

      if (!result.valid) {
        logger.warn('Migration validation failed:', {
          filename,
          errors: result.errors,
          securityIssues: result.securityIssues
        });
      } else if (result.warnings.length > 0) {
        logger.warn('Migration validation warnings:', {
          filename,
          warnings: result.warnings
        });
      }

      return ServiceResultBuilder.success(result);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Migration validation error:', { error: errorMessage });
      return ServiceResultBuilder.error(`Validation failed: ${errorMessage}`);
    }
  }

  /**
   * Validate migration against existing schema
   */
  async validateAgainstSchema(db: Database, migrationContent: string): Promise<ServiceResult<MigrationValidationResult>> {
    try {
      const result: MigrationValidationResult = {
        valid: true,
        errors: [],
        warnings: [],
        securityIssues: []
      };

      // Get current schema information
      const existingTables = this.getExistingTables(db);
      const sqlStatements = this.extractSQLStatements(migrationContent);

      for (const sql of sqlStatements) {
        // Check for table conflicts
        const tableConflicts = this.checkTableConflicts(sql, existingTables);
        result.errors.push(...tableConflicts);

        // Check for schema consistency
        const consistencyIssues = this.checkSchemaConsistency(sql, db);
        result.warnings.push(...consistencyIssues);
      }

      result.valid = result.errors.length === 0 && result.securityIssues.length === 0;

      return ServiceResultBuilder.success(result);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Schema validation error:', { error: errorMessage });
      return ServiceResultBuilder.error(`Schema validation failed: ${errorMessage}`);
    }
  }

  /**
   * Pre-execution security check
   */
  async preExecutionCheck(db: Database, migrationName: string, content: string): Promise<ServiceResult<boolean>> {
    try {
      // Validate migration content
      const contentValidation = await this.validateMigrationContent(content, migrationName);
      if (!contentValidation.success || !contentValidation.data?.valid) {
        return ServiceResultBuilder.error(`Migration ${migrationName} failed security validation`);
      }

      // Validate against current schema
      const schemaValidation = await this.validateAgainstSchema(db, content);
      if (!schemaValidation.success || !schemaValidation.data?.valid) {
        return ServiceResultBuilder.error(`Migration ${migrationName} conflicts with existing schema`);
      }

      // Check migration permissions
      const permissionCheck = this.checkMigrationPermissions(content);
      if (!permissionCheck) {
        return ServiceResultBuilder.error(`Migration ${migrationName} contains unauthorized operations`);
      }

      logger.info('Migration passed security validation:', { migrationName });
      return ServiceResultBuilder.success(true);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Pre-execution check failed:', { migrationName, error: errorMessage });
      return ServiceResultBuilder.error(`Security check failed: ${errorMessage}`);
    }
  }

  // Private validation methods

  private extractSQLStatements(content: string): string[] {
    const statements: string[] = [];

    // Extract SQL from db.exec() calls
    const execMatches = content.match(/db\.exec\s*\(\s*`([^`]*)`/g);
    if (execMatches) {
      execMatches.forEach(match => {
        const sql = match.replace(/db\.exec\s*\(\s*`/, '').replace(/`.*$/, '');
        if (sql.trim()) {
          statements.push(sql.trim());
        }
      });
    }

    // Extract SQL from template literals in quotes
    const quotedMatches = content.match(/`([^`]*(?:CREATE|ALTER|DROP|INSERT|UPDATE|DELETE|SELECT)[^`]*)`/gi);
    if (quotedMatches) {
      quotedMatches.forEach(match => {
        const sql = match.replace(/^`/, '').replace(/`$/, '');
        if (sql.trim()) {
          statements.push(sql.trim());
        }
      });
    }

    return statements;
  }

  private validateSQLStatement(sql: string): MigrationValidationResult {
    const result: MigrationValidationResult = {
      valid: true,
      errors: [],
      warnings: [],
      securityIssues: []
    };

    // Check for forbidden patterns
    for (const pattern of this.config.forbiddenPatterns) {
      if (pattern.test(sql)) {
        result.securityIssues.push(`Forbidden pattern detected: ${pattern.toString()}`);
      }
    }

    // Validate table names
    const tableValidation = this.validateTableNames(sql);
    result.errors.push(...tableValidation.errors);
    result.warnings.push(...tableValidation.warnings);

    // Validate operations
    const operationValidation = this.validateOperations(sql);
    result.errors.push(...operationValidation.errors);

    // Check for potential security issues
    const securityCheck = this.performSecurityCheck(sql);
    result.securityIssues.push(...securityCheck);

    return result;
  }

  private validateTableNames(sql: string): { errors: string[]; warnings: string[] } {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Extract table names from SQL
    const tableNames = this.extractTableNames(sql);

    for (const tableName of tableNames) {
      if (!this.isTableAllowed(tableName)) {
        errors.push(`Unauthorized table access: ${tableName}`);
      }
    }

    return { errors, warnings };
  }

  private validateOperations(sql: string): { errors: string[] } {
    const errors: string[] = [];

    // Extract operation type
    const operation = this.extractOperation(sql);

    if (operation && !this.config.allowedOperations.some(allowed =>
      operation.toUpperCase().startsWith(allowed.toUpperCase())
    )) {
      errors.push(`Unauthorized operation: ${operation}`);
    }

    return { errors };
  }

  private validateTypeScriptContent(content: string): MigrationValidationResult {
    const result: MigrationValidationResult = {
      valid: true,
      errors: [],
      warnings: [],
      securityIssues: []
    };

    // Check for dangerous Node.js imports
    const dangerousImports = [
      'child_process',
      'fs-extra',
      'shelljs',
      'node:child_process',
      'node:fs'
    ];

    for (const dangerousImport of dangerousImports) {
      if (content.includes(`require('${dangerousImport}')`) ||
          content.includes(`from '${dangerousImport}'`)) {
        result.securityIssues.push(`Dangerous import detected: ${dangerousImport}`);
      }
    }

    // Check for eval() or similar
    if (/eval\s*\(|new\s+Function\s*\(/i.test(content)) {
      result.securityIssues.push('Dynamic code execution detected');
    }

    // Check for file system operations
    if (/\.unlink|\.rmdir|\.writeFile/i.test(content)) {
      result.securityIssues.push('Unauthorized file system operations');
    }

    return result;
  }

  private extractTableNames(sql: string): string[] {
    const tableNames: string[] = [];

    // Common patterns for table extraction
    const patterns = [
      /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)/gi,
      /ALTER\s+TABLE\s+(\w+)/gi,
      /DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(\w+)/gi,
      /INSERT\s+INTO\s+(\w+)/gi,
      /UPDATE\s+(\w+)/gi,
      /DELETE\s+FROM\s+(\w+)/gi,
      /FROM\s+(\w+)/gi,
      /JOIN\s+(\w+)/gi
    ];

    for (const pattern of patterns) {
      let match;
      while ((match = pattern.exec(sql)) !== null) {
        tableNames.push(match[1]);
      }
    }

    return [...new Set(tableNames)]; // Remove duplicates
  }

  private extractOperation(sql: string): string | null {
    const operationMatch = sql.match(/^\s*(CREATE|ALTER|DROP|INSERT|UPDATE|DELETE|SELECT)\s+/i);
    return operationMatch ? operationMatch[1].toUpperCase() : null;
  }

  private isTableAllowed(tableName: string): boolean {
    return this.config.allowedTables.some(allowed => {
      if (allowed.endsWith('*')) {
        const prefix = allowed.slice(0, -1);
        return tableName.startsWith(prefix);
      }
      return tableName === allowed;
    });
  }

  private performSecurityCheck(sql: string): string[] {
    const issues: string[] = [];

    // Check for potential SQL injection
    if (/'\s*[;\-\*]/i.test(sql)) {
      issues.push('Potential SQL injection pattern detected');
    }

    // Check for dynamic table/column names (should be whitelisted)
    if (/\$\{|\$\(|%s|%d/i.test(sql)) {
      issues.push('Dynamic SQL construction detected - ensure proper validation');
    }

    return issues;
  }

  private getExistingTables(db: Database): string[] {
    try {
      const stmt = db.prepare("SELECT name FROM sqlite_master WHERE type='table'");
      const tables = stmt.all() as { name: string }[];
      return tables.map(t => t.name);
    } catch (error) {
      logger.warn('Could not retrieve existing tables for validation');
      return [];
    }
  }

  private checkTableConflicts(sql: string, existingTables: string[]): string[] {
    const errors: string[] = [];

    // Check for CREATE TABLE conflicts
    const createTableMatch = sql.match(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)/i);
    if (createTableMatch) {
      const tableName = createTableMatch[1];
      if (existingTables.includes(tableName) && !sql.includes('IF NOT EXISTS')) {
        errors.push(`Table ${tableName} already exists. Consider using IF NOT EXISTS.`);
      }
    }

    return errors;
  }

  private checkSchemaConsistency(sql: string, db: Database): string[] {
    const warnings: string[] = [];

    // Check for missing foreign key constraints
    if (/REFERENCES\s+(\w+)/i.test(sql)) {
      const referencedTable = sql.match(/REFERENCES\s+(\w+)/i)?.[1];
      if (referencedTable) {
        try {
          const stmt = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?");
          const exists = stmt.get(referencedTable);
          if (!exists) {
            warnings.push(`Referenced table ${referencedTable} may not exist`);
          }
        } catch (error) {
          // Ignore check if we can't verify
        }
      }
    }

    return warnings;
  }

  private checkMigrationPermissions(content: string): boolean {
    // Ensure migration only contains allowed operations
    const hasUnauthorizedOperations = this.config.forbiddenPatterns.some(pattern =>
      pattern.test(content)
    );

    return !hasUnauthorizedOperations;
  }
}

// Export singleton
export const migrationValidator = MigrationValidator.getInstance();