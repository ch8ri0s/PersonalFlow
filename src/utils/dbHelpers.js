/**
 * Database utility functions for use across the application
 */

/**
 * Helper method to escape SQL string values
 * @param {string} str - String to escape
 * @returns {string} - Escaped string
 */
function sqlEscape(str) {
  if (!str) return '';
  return String(str).replace(/'/g, "''");
}

/**
 * Converts a JavaScript object to a JSON string for database storage
 * @param {Object} obj - The object to serialize
 * @returns {string} - JSON string representation
 */
function serializeForStorage(obj) {
  if (!obj) return '{}';
  if (typeof obj === 'string') return obj; // Already a string
  try {
    return JSON.stringify(obj);
  } catch (error) {
    console.error('Error serializing object for storage:', error);
    return '{}';
  }
}

/**
 * Deserializes a JSON string from database to a JavaScript object
 * @param {string} jsonStr - The JSON string to parse
 * @returns {Object} - Parsed JavaScript object
 */
function deserializeFromStorage(jsonStr) {
  if (!jsonStr) return {};
  if (typeof jsonStr === 'object') return jsonStr; // Already an object
  try {
    return JSON.parse(jsonStr);
  } catch (error) {
    console.error('Error deserializing from storage:', error);
    return {};
  }
}

/**
 * Builds a parameterized SQL query for updating multiple fields
 * @param {string} tableName - The name of the table to update
 * @param {Object} fields - Object with field names as keys and their values
 * @param {string} whereClause - The WHERE clause for the update
 * @returns {Object} - Object with sql string and params array
 */
function buildUpdateQuery(tableName, fields, whereClause) {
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
function buildInsertQuery(tableName, fields) {
  const fieldNames = Object.keys(fields).filter(key => fields[key] !== undefined);
  const params = fieldNames.map(key => fields[key]);
  
  const fieldsList = fieldNames.join(', ');
  const paramPlaceholders = fieldNames.map(() => '?').join(', ');
  
  const sql = `INSERT INTO ${tableName} (${fieldsList}) VALUES (${paramPlaceholders})`;
  
  return { sql, params };
}

module.exports = {
  sqlEscape,
  serializeForStorage,
  deserializeFromStorage,
  buildUpdateQuery,
  buildInsertQuery
}; 