/* eslint-disable no-control-regex, no-useless-escape */
/**
 * Database utility functions for use across the application
 */
import { logger } from './logger';

/**
 * Escape SQL string to prevent SQL injection
 * @param str - String to escape
 * @returns Escaped string
 */
export function sqlEscape(str: string | any): string | any {
  if (typeof str !== 'string') {
    return str;
  }
  return str.replace(/[\0\x08\x09\x1a\n\r"'\\\%]/g, (char: string) => {
    switch (char) {
      case '\0':
        return '\\0';
      case '\x08':
        return '\\b';
      case '\x09':
        return '\\t';
      case '\x1a':
        return '\\z';
      case '\n':
        return '\\n';
      case '\r':
        return '\\r';
      case '"':
      case "'":
      case '\\':
      case '%':
        return '\\' + char; // prepends a backslash to backslash, percent, and double/single quotes
      default:
        return char;
    }
  });
}

/**
 * Serialize data for storage in database
 * @param data - Data to serialize
 * @returns Serialized data
 */
export function serializeForStorage<T>(data: T): string | null {
  if (data === null || data === undefined) {
    return null;
  }

  try {
    return JSON.stringify(data);
  } catch (error) {
    logger.error('Error serializing data for storage:', { error });
    return null;
  }
}

/**
 * Deserialize data from database storage
 * @param data - Data to deserialize
 * @returns Deserialized data
 */
export function deserializeFromStorage<T>(
  data: string | null | undefined
): T | null {
  if (data === null || data === undefined) {
    return null;
  }

  try {
    return JSON.parse(data) as T;
  } catch (error) {
    logger.error('Error deserializing data from storage:', { error });
    return null;
  }
}

/**
 * Types for SQL value conversion
 */
type SqlValue = string | number | boolean | null | undefined | object;
type SqlValueResult = string | number | 'NULL';

/**
 * Convert a value to a SQL-safe format
 * @param value - Value to convert
 * @returns SQL-safe value
 */
export function toSqlValue(value: SqlValue): SqlValueResult {
  if (value === null || value === undefined) {
    return 'NULL';
  }

  if (typeof value === 'number') {
    return value;
  }

  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }

  if (typeof value === 'object') {
    return `'${sqlEscape(JSON.stringify(value))}'`;
  }

  return `'${sqlEscape(String(value))}'`;
}

/**
 * Generate a WHERE clause from an object of conditions
 * @param conditions - Object of field:value pairs
 * @returns WHERE clause
 */
export function generateWhereClause(
  conditions: Record<string, SqlValue> | null | undefined
): string {
  if (!conditions || Object.keys(conditions).length === 0) {
    return '';
  }

  const clauses = Object.entries(conditions).map(([field, value]) => {
    if (value === null) {
      return `${field} IS NULL`;
    }
    return `${field} = ${toSqlValue(value)}`;
  });

  return `WHERE ${clauses.join(' AND ')}`;
}

/**
 * Generate SET clause for UPDATE statements
 * @param data - Object of field:value pairs
 * @returns SET clause
 */
export function generateSetClause(
  data: Record<string, SqlValue> | null | undefined
): string {
  if (!data || Object.keys(data).length === 0) {
    return '';
  }

  const sets = Object.entries(data).map(([field, value]) => {
    return `${field} = ${toSqlValue(value)}`;
  });

  return `SET ${sets.join(', ')}`;
}

/**
 * Interface for query objects
 */
export interface QueryObject {
  sql: string;
  params: any[];
}

/**
 * Builds a parameterized SQL query for updating multiple fields
 * @param tableName - The name of the table to update
 * @param fields - Object with field names as keys and their values
 * @param whereClause - The WHERE clause for the update
 * @returns Object with sql string and params array
 */
export function buildUpdateQuery(
  tableName: string,
  fields: Record<string, any>,
  whereClause: string
): QueryObject {
  const fieldNames = Object.keys(fields).filter(
    (key) => fields[key] !== undefined
  );
  const params = fieldNames.map((key) => fields[key]);

  const setClause = fieldNames.map((field) => `${field} = ?`).join(', ');

  const sql = `UPDATE ${tableName} SET ${setClause} ${whereClause}`;

  return { sql, params };
}

/**
 * Builds a parameterized SQL query for inserting a record
 * @param tableName - The name of the table to insert into
 * @param fields - Object with field names as keys and their values
 * @returns Object with sql string and params array
 */
export function buildInsertQuery(
  tableName: string,
  fields: Record<string, any>
): QueryObject {
  const fieldNames = Object.keys(fields).filter(
    (key) => fields[key] !== undefined
  );
  const params = fieldNames.map((key) => fields[key]);

  const fieldsList = fieldNames.join(', ');
  const paramPlaceholders = fieldNames.map(() => '?').join(', ');

  const sql = `INSERT INTO ${tableName} (${fieldsList}) VALUES (${paramPlaceholders})`;

  return { sql, params };
}

/**
 * Database helper utilities
 */

/**
 * Safely parse JSON string, returning a default value if parsing fails
 * @param jsonString - The JSON string to parse
 * @param defaultValue - Default value to return if parsing fails
 * @returns Parsed JSON object or default value
 */
export const safeParseJson = <T>(
  jsonString: string | null | undefined,
  defaultValue: T = {} as T
): T => {
  if (!jsonString) return defaultValue;
  try {
    return JSON.parse(jsonString) as T;
  } catch (error) {
    return defaultValue;
  }
};

/**
 * Convert an array of values into SQL placeholders
 * @param array - Array of values
 * @returns SQL placeholders (?, ?, ?)
 */
export const createPlaceholders = (array: any[]): string => {
  return Array(array.length).fill('?').join(',');
};

/**
 * Create a WHERE clause for multiple conditions
 * @param conditions - Object with field:value pairs
 * @returns Object with sql and params
 */
export const createWhereClause = (
  conditions: Record<string, any>
): QueryObject => {
  const fields = Object.keys(conditions);
  const sql = fields.map((field) => `${field} = ?`).join(' AND ');
  const params = fields.map((field) => conditions[field]);
  return { sql, params };
};

/**
 * Create SET clause for UPDATE statements
 * @param fields - Object with field:value pairs
 * @returns Object with sql and params
 */
export const createSetClause = (fields: Record<string, any>): QueryObject => {
  const keys = Object.keys(fields);
  const sql = keys.map((key) => `${key} = ?`).join(', ');
  const params = keys.map((key) => fields[key]);
  return { sql, params };
};
