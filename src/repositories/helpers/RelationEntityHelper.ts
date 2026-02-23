// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation Entity Validation Helper
 *
 * Extracted entity existence validation logic to reduce create method complexity.
 */

/**
 * Check if an entity exists and is current
 */
export function validateEntityExists(
  executeQueryOne: <T>(sql: string, params: any[]) => T | null | undefined,
  entityId: string,
  fieldName: string
): void {
  const exists = executeQueryOne<{ id: string }>(
    'SELECT id FROM entities WHERE id = ? AND is_current = 1',
    [entityId]
  );

  if (!exists) {
    throw new Error(
      `Foreign key constraint violation: ${fieldName} '${entityId}' does not exist`
    );
  }
}

/**
 * Validate both from and to entities exist
 */
export function validateBothEntitiesExist(
  executeQueryOne: <T>(sql: string, params: any[]) => T | null | undefined,
  fromEntityId: string,
  toEntityId: string
): void {
  validateEntityExists(executeQueryOne, fromEntityId, 'from_entity_id');
  validateEntityExists(executeQueryOne, toEntityId, 'to_entity_id');
}
