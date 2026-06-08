// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityValidator - Validates entities and network traversal parameters.
 * Extracted from RelationshipNetworkService to reduce complexity.
 */

/**
 * Validates entity ID format and constraints
 *
 * @param entityId - Entity ID to validate
 * @throws Error if validation fails
 */
export function validateEntityId(entityId: string): void {
  if (!entityId || typeof entityId !== 'string') {
    throw new Error(`Invalid entity ID: ${entityId || '(empty)'}`);
  }

  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!uuidRegex.test(entityId)) {
    throw new Error(`Invalid entity ID: ${entityId}`);
  }
}

/**
 * Validates depth parameter for network traversal
 *
 * @param maxDepth - Maximum depth to validate
 * @throws Error if validation fails
 */
export function validateDepth(maxDepth: number): void {
  if (maxDepth < 0 || maxDepth > 5) {
    throw new Error('Maximum depth exceeded. Depth must be between 0 and 5');
  }
}

/**
 * Validates entity exists in database.
 *
 * The caller supplies a `prepare` function (the service's cached prepared-statement
 * helper, backed by IDatabaseAccess.prepare), so this no longer needs a raw DB handle.
 *
 * @param entityId - Entity ID to check
 * @param prepare - Function to prepare SQL statements
 * @param rowToEntity - Function to convert row to entity
 * @returns Entity if found
 * @throws Error if entity not found
 */
export function validateAndGetEntity(
  entityId: string,
  prepare: (sql: string) => any,
  rowToEntity: (row: any) => any
): any {
  const stmt = prepare(`
    SELECT * FROM entities
    WHERE id = ? AND is_current = 1
  `);
  const row = stmt.get(entityId);

  if (!row) {
    throw new Error('Entity not found');
  }

  return rowToEntity(row);
}
