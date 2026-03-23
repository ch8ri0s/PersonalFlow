// SPDX-License-Identifier: EUPL-1.2
/**
 * Security Validation Utilities
 * Centralized validation functions for SQL injection prevention and input sanitization
 */

import { logger } from './logger';

/**
 * Security error for validation failures
 */
export class SecurityError extends Error {
  public context?: Record<string, any>;

  constructor(message: string, context?: Record<string, any>) {
    super(message);
    this.name = 'SecurityError';
    this.context = context;

    // Log security violations for monitoring
    logger.error('Security violation detected', { message, context });

    // Fix prototype chain for ES5 compatibility
    Object.setPrototypeOf(this, SecurityError.prototype);
  }
}

/**
 * Centralized security validation utilities
 */
export class SecurityValidator {
  /**
   * Validate SQL column name to prevent SQL injection
   * Allows only alphanumeric characters and underscores
   * Must start with a letter or underscore
   *
   * @param name - Column name to validate
   * @throws {SecurityError} If column name is invalid
   */
  static validateColumnName(name: string): void {
    if (!name || typeof name !== 'string') {
      throw new SecurityError('Column name must be a non-empty string', {
        name,
      });
    }

    // Pattern: Start with letter or underscore, followed by letters, numbers, or underscores
    const columnPattern = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

    if (!columnPattern.test(name)) {
      throw new SecurityError(
        `Invalid column name: "${name}". Column names must start with a letter or underscore and contain only alphanumeric characters and underscores.`,
        { name, pattern: columnPattern.source }
      );
    }

    // Additional check for SQL keywords (basic list)
    const sqlKeywords = [
      'SELECT',
      'INSERT',
      'UPDATE',
      'DELETE',
      'DROP',
      'CREATE',
      'ALTER',
      'TABLE',
      'DATABASE',
      'INDEX',
      'VIEW',
      'TRIGGER',
      'PROCEDURE',
      'UNION',
      'WHERE',
      'FROM',
      'JOIN',
      'AND',
      'OR',
      'NOT',
      'NULL',
      'EXEC',
      'EXECUTE',
      'SCRIPT',
      'GRANT',
      'REVOKE',
    ];

    if (sqlKeywords.includes(name.toUpperCase())) {
      throw new SecurityError(
        `Column name cannot be a SQL keyword: "${name}"`,
        { name, keyword: true }
      );
    }
  }

  /**
   * Validate multiple column names
   *
   * @param names - Array of column names to validate
   * @throws {SecurityError} If any column name is invalid
   */
  static validateColumnNames(names: string[]): void {
    if (!Array.isArray(names)) {
      throw new SecurityError('Column names must be an array', { names });
    }

    for (const name of names) {
      SecurityValidator.validateColumnName(name);
    }
  }

  /**
   * Validate savepoint name for SQL transactions
   * Must match pattern: sp_<timestamp>_<depth>(_<optional_suffix>)?
   *
   * @param name - Savepoint name to validate
   * @throws {SecurityError} If savepoint name is invalid
   */
  static validateSavepointName(name: string): void {
    if (!name || typeof name !== 'string') {
      throw new SecurityError('Savepoint name must be a non-empty string', {
        name,
      });
    }

    // Pattern: sp_<digits>_<digits>(_<optional alphanumeric suffix>)?
    const savepointPattern = /^sp_\d+_\d+(_[a-z0-9]+)?$/;

    if (!savepointPattern.test(name)) {
      throw new SecurityError(
        `Invalid savepoint name: "${name}". Savepoint names must match pattern: sp_<timestamp>_<depth>(_<suffix>)?`,
        { name, pattern: savepointPattern.source }
      );
    }
  }

  /**
   * Validate JSON serializable object
   * Ensures value is an object and can be safely stringified
   *
   * @param value - Value to validate
   * @param fieldName - Name of the field for error messages
   * @throws {ValidationError} If value is not a valid JSON object
   */
  static validateJSON(value: unknown, fieldName: string): void {
    // Check if value is an object (but not null, array, or Date)
    if (value === null || value === undefined) {
      throw new Error(`${fieldName} cannot be null or undefined`);
    }

    if (typeof value !== 'object') {
      throw new Error(`${fieldName} must be an object, got ${typeof value}`);
    }

    // Arrays are allowed as valid JSON
    if (!Array.isArray(value)) {
      // Check for non-serializable values in objects
      SecurityValidator.checkNonSerializable(value, fieldName);
    }

    // Attempt to stringify to ensure it's valid JSON
    try {
      JSON.stringify(value);
    } catch (error) {
      throw new Error(
        `${fieldName} contains non-serializable data: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  }

  /**
   * Check for non-serializable values in an object
   *
   * @param obj - Object to check
   * @param path - Path for error messages
   * @throws {Error} If non-serializable values are found
   */
  // eslint-disable-next-line sonarjs/cognitive-complexity
  private static checkNonSerializable(obj: any, path: string): void {
    if (obj === null || obj === undefined) {
      return;
    }

    // Check for functions, symbols, undefined values
    for (const [key, value] of Object.entries(obj)) {
      const currentPath = `${path}.${key}`;

      if (typeof value === 'function') {
        throw new Error(
          `${currentPath} contains a function which is not serializable`
        );
      }

      if (typeof value === 'symbol') {
        throw new Error(
          `${currentPath} contains a symbol which is not serializable`
        );
      }

      if (typeof value === 'bigint') {
        throw new Error(
          `${currentPath} contains a BigInt which requires special handling for JSON`
        );
      }

      if (value === undefined) {
        throw new Error(
          `${currentPath} contains undefined which is not valid JSON`
        );
      }

      // Recursively check nested objects
      if (
        typeof value === 'object' &&
        value !== null &&
        !Array.isArray(value)
      ) {
        // Skip Date objects as they are serializable
        if (!(value instanceof Date)) {
          SecurityValidator.checkNonSerializable(value, currentPath);
        }
      }
    }
  }

  /**
   * Validate SQL table name
   * Similar to column name but with additional restrictions
   *
   * @param name - Table name to validate
   * @throws {SecurityError} If table name is invalid
   */
  static validateTableName(name: string): void {
    if (!name || typeof name !== 'string') {
      throw new SecurityError('Table name must be a non-empty string', {
        name,
      });
    }

    // Pattern: Start with letter, followed by letters, numbers, or underscores
    const tablePattern = /^[a-zA-Z][a-zA-Z0-9_]*$/;

    if (!tablePattern.test(name)) {
      throw new SecurityError(
        `Invalid table name: "${name}". Table names must start with a letter and contain only alphanumeric characters and underscores.`,
        { name, pattern: tablePattern.source }
      );
    }

    // Check length (SQLite limit is 64 characters)
    if (name.length > 64) {
      throw new SecurityError(
        `Table name too long: "${name}". Maximum length is 64 characters.`,
        { name, length: name.length }
      );
    }
  }

  /**
   * Validate ORDER BY direction
   *
   * @param direction - Sort direction
   * @throws {SecurityError} If direction is invalid
   */
  static validateSortDirection(direction: string): void {
    const validDirections = ['ASC', 'DESC', 'asc', 'desc'];

    if (!validDirections.includes(direction)) {
      throw new SecurityError(
        `Invalid sort direction: "${direction}". Must be ASC or DESC.`,
        { direction, valid: validDirections }
      );
    }
  }

  /**
   * Sanitize string for use in LIKE queries
   * Escapes special LIKE pattern characters
   *
   * @param value - String to sanitize
   * @returns Sanitized string safe for LIKE queries
   */
  static sanitizeLikePattern(value: string): string {
    if (typeof value !== 'string') {
      throw new SecurityError('LIKE pattern must be a string', { value });
    }

    // Escape special LIKE characters: %, _, \
    return value
      .replace(/\\/g, '\\\\') // Escape backslash first
      .replace(/%/g, '\\%') // Escape percent
      .replace(/_/g, '\\_'); // Escape underscore
  }

  /**
   * Validate numeric limit for SQL queries
   *
   * @param limit - Limit value
   * @param max - Maximum allowed limit (default: 1000)
   * @throws {SecurityError} If limit is invalid
   */
  static validateLimit(limit: number, max: number = 1000): void {
    if (typeof limit !== 'number' || !Number.isInteger(limit)) {
      throw new SecurityError('Limit must be an integer', { limit });
    }

    if (limit < 0) {
      throw new SecurityError('Limit cannot be negative', { limit });
    }

    if (limit > max) {
      throw new SecurityError(`Limit exceeds maximum allowed value of ${max}`, {
        limit,
        max,
      });
    }
  }

  /**
   * Validate numeric offset for SQL queries
   *
   * @param offset - Offset value
   * @throws {SecurityError} If offset is invalid
   */
  static validateOffset(offset: number): void {
    if (typeof offset !== 'number' || !Number.isInteger(offset)) {
      throw new SecurityError('Offset must be an integer', { offset });
    }

    if (offset < 0) {
      throw new SecurityError('Offset cannot be negative', { offset });
    }
  }

  /**
   * Create a safe identifier for dynamic SQL
   * Wraps identifier in double quotes and escapes any existing quotes
   *
   * @param identifier - SQL identifier (table, column, etc.)
   * @returns Safely quoted identifier
   */
  static quoteIdentifier(identifier: string): string {
    if (!identifier || typeof identifier !== 'string') {
      throw new SecurityError('Identifier must be a non-empty string', {
        identifier,
      });
    }

    // First validate the identifier
    SecurityValidator.validateColumnName(identifier);

    // Double any existing quotes and wrap in quotes
    // This is SQLite's standard way of escaping identifiers
    return `"${identifier.replace(/"/g, '""')}"`;
  }
}

export default SecurityValidator;
