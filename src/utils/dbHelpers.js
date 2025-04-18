/**
 * Database utility functions for use across the application
 */

/**
 * Escape SQL string to prevent SQL injection
 * @param {string} str - String to escape
 * @returns {string} - Escaped string
 */
export function sqlEscape(str) {
  if (typeof str !== 'string') {
    return str;
  }
  return str.replace(/[\0\x08\x09\x1a\n\r"'\\\%]/g, char => {
    switch (char) {
      case "\0":
        return "\\0";
      case "\x08":
        return "\\b";
      case "\x09":
        return "\\t";
      case "\x1a":
        return "\\z";
      case "\n":
        return "\\n";
      case "\r":
        return "\\r";
      case "\"":
      case "'":
      case "\\":
      case "%":
        return "\\" + char; // prepends a backslash to backslash, percent, and double/single quotes
      default:
        return char;
    }
  });
}

/**
 * Serialize data for storage in database
 * @param {any} data - Data to serialize
 * @returns {string} - Serialized data
 */
export function serializeForStorage(data) {
  if (data === null || data === undefined) {
    return null;
  }
  
  try {
    return JSON.stringify(data);
  } catch (error) {
    console.error('Error serializing data for storage:', error);
    return null;
  }
}

/**
 * Deserialize data from database storage
 * @param {string} data - Data to deserialize
 * @returns {any} - Deserialized data
 */
export function deserializeFromStorage(data) {
  if (data === null || data === undefined) {
    return null;
  }
  
  try {
    return JSON.parse(data);
  } catch (error) {
    console.error('Error deserializing data from storage:', error);
    return null;
  }
}

/**
 * Convert a value to a SQL-safe format
 * @param {any} value - Value to convert
 * @returns {string|number|null} - SQL-safe value
 */
export function toSqlValue(value) {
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
 * @param {Object} conditions - Object of field:value pairs
 * @returns {string} - WHERE clause
 */
export function generateWhereClause(conditions) {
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
 * @param {Object} data - Object of field:value pairs
 * @returns {string} - SET clause
 */
export function generateSetClause(data) {
  if (!data || Object.keys(data).length === 0) {
    return '';
  }
  
  const sets = Object.entries(data).map(([field, value]) => {
    return `${field} = ${toSqlValue(value)}`;
  });
  
  return `SET ${sets.join(', ')}`;
}

/**
 * Builds a parameterized SQL query for updating multiple fields
 * @param {string} tableName - The name of the table to update
 * @param {Object} fields - Object with field names as keys and their values
 * @param {string} whereClause - The WHERE clause for the update
 * @returns {Object} - Object with sql string and params array
 */
export function buildUpdateQuery(tableName, fields, whereClause) {
  const fieldNames = Object.keys(fields).filter(key => fields[key] !== undefined);
  const params = fieldNames.map(key => fields[key]);
  
  const setClause = fieldNames.map(field => `${field} = ?`).join(', ');
  
  const sql = `UPDATE ${tableName} SET ${setClause} ${whereClause}`;
  
  return { sql, params };
}

/**
 * Builds a parameterized SQL query for inserting a record
 * @param {string} tableName - The name of the table to insert into
 * @param {Object} fields - Object with field names as keys and their values
 * @returns {Object} - Object with sql string and params array
 */
export function buildInsertQuery(tableName, fields) {
  const fieldNames = Object.keys(fields).filter(key => fields[key] !== undefined);
  const params = fieldNames.map(key => fields[key]);
  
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
 * @param {string} jsonString - The JSON string to parse
 * @param {*} defaultValue - Default value to return if parsing fails
 * @returns {*} Parsed JSON object or default value
 */
export const safeParseJson = (jsonString, defaultValue = {}) => {
  if (!jsonString) return defaultValue;
  try {
    return JSON.parse(jsonString);
  } catch (error) {
    return defaultValue;
  }
};

/**
 * Convert an array of values into SQL placeholders
 * @param {Array} array - Array of values
 * @returns {string} SQL placeholders (?, ?, ?)
 */
export const createPlaceholders = (array) => {
  return Array(array.length).fill('?').join(',');
};

/**
 * Create a WHERE clause for multiple conditions
 * @param {Object} conditions - Object with field:value pairs
 * @returns {Object} Object with sql and params
 */
export const createWhereClause = (conditions) => {
  const fields = Object.keys(conditions);
  const sql = fields.map(field => `${field} = ?`).join(' AND ');
  const params = fields.map(field => conditions[field]);
  return { sql, params };
};

/**
 * Create SET clause for UPDATE statements
 * @param {Object} fields - Object with field:value pairs
 * @returns {Object} Object with sql and params
 */
export const createSetClause = (fields) => {
  const keys = Object.keys(fields);
  const sql = keys.map(key => `${key} = ?`).join(', ');
  const params = keys.map(key => fields[key]);
  return { sql, params };
}; 