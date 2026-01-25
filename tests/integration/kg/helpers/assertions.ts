/**
 * Custom Assertions for Knowledge Graph Testing
 * Provides specialized assertion helpers for KG validation
 */

import { expect } from 'vitest';
import type { Entity } from '../../../../src/services/kg/EntityServiceFacade';
import type { Relation } from '../../../../src/services/kg/RelationshipService.types';
import type Database from 'better-sqlite3';

/**
 * Assert entity exists in database
 */
export function assertEntityExists(
  db: Database.Database,
  entityId: string,
  message?: string
): void {
  const entity = db.prepare('SELECT * FROM entities WHERE id = ?').get(entityId);
  expect(entity, message || `Entity ${entityId} should exist`).toBeDefined();
}

/**
 * Assert entity does not exist in database
 */
export function assertEntityNotExists(
  db: Database.Database,
  entityId: string,
  message?: string
): void {
  const entity = db.prepare('SELECT * FROM entities WHERE id = ?').get(entityId);
  expect(entity, message || `Entity ${entityId} should not exist`).toBeUndefined();
}

/**
 * Assert entity has specific type
 */
export function assertEntityType(
  entity: Entity | any,
  expectedType: string,
  message?: string
): void {
  expect(
    entity.type,
    message || `Entity should have type ${expectedType}`
  ).toBe(expectedType);
}

/**
 * Assert entity has specific properties
 */
export function assertEntityProperties(
  entity: Entity | any,
  expectedProperties: Record<string, any>,
  message?: string
): void {
  const props =
    typeof entity.properties === 'string'
      ? JSON.parse(entity.properties)
      : entity.properties;

  for (const [key, value] of Object.entries(expectedProperties)) {
    expect(
      props[key],
      message || `Entity should have property ${key} = ${value}`
    ).toEqual(value);
  }
}

/**
 * Assert relation exists between entities
 */
export function assertRelationExists(
  db: Database.Database,
  fromId: string,
  toId: string,
  relationType: string,
  message?: string
): void {
  const relation = db
    .prepare(
      `SELECT * FROM relations
       WHERE from_entity_id = ?
       AND to_entity_id = ?
       AND relation_type = ?
       AND is_current = 1`
    )
    .get(fromId, toId, relationType);

  expect(
    relation,
    message || `Relation ${relationType} from ${fromId} to ${toId} should exist`
  ).toBeDefined();
}

/**
 * Assert relation does not exist
 */
export function assertRelationNotExists(
  db: Database.Database,
  fromId: string,
  toId: string,
  relationType: string,
  message?: string
): void {
  const relation = db
    .prepare(
      `SELECT * FROM relations
       WHERE from_entity_id = ?
       AND to_entity_id = ?
       AND relation_type = ?
       AND is_current = 1`
    )
    .get(fromId, toId, relationType);

  expect(
    relation,
    message || `Relation ${relationType} from ${fromId} to ${toId} should not exist`
  ).toBeUndefined();
}

/**
 * Assert entity has N relations of a specific type
 */
export function assertEntityRelationCount(
  db: Database.Database,
  entityId: string,
  relationType: string,
  expectedCount: number,
  direction: 'outgoing' | 'incoming' | 'both' = 'both',
  message?: string
): void {
  let query = '';
  let params: any[] = [];

  if (direction === 'outgoing') {
    query =
      'SELECT COUNT(*) as count FROM relations WHERE from_entity_id = ? AND relation_type = ? AND is_current = 1';
    params = [entityId, relationType];
  } else if (direction === 'incoming') {
    query =
      'SELECT COUNT(*) as count FROM relations WHERE to_entity_id = ? AND relation_type = ? AND is_current = 1';
    params = [entityId, relationType];
  } else {
    query =
      'SELECT COUNT(*) as count FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?) AND relation_type = ? AND is_current = 1';
    params = [entityId, entityId, relationType];
  }

  const result = db.prepare(query).get(...params) as any;
  expect(
    result?.count || 0,
    message ||
      `Entity ${entityId} should have ${expectedCount} ${direction} ${relationType} relations`
  ).toBe(expectedCount);
}

/**
 * Assert ServiceResult is successful
 */
export function assertServiceSuccess<T>(
  result: { success: boolean; data?: T; error?: any },
  message?: string
): asserts result is { success: true; data: T } {
  expect(result.success, message || `Service call should succeed. Error: ${result.error || 'Unknown'}`).toBe(true);
  expect(result.data, message || `Service should return data`).toBeDefined();
}

/**
 * Assert ServiceResult has failed
 */
export function assertServiceFailure(
  result: { success: boolean; error?: any },
  message?: string
): void {
  expect(result.success, message || `Service call should fail`).toBe(false);
  expect(result.error, message || `Service should return error`).toBeDefined();
}

/**
 * Assert entity is soft-deleted (deleted_at is set)
 */
export function assertEntitySoftDeleted(
  db: Database.Database,
  entityId: string,
  message?: string
): void {
  const entity = db
    .prepare('SELECT * FROM entities WHERE id = ?')
    .get(entityId) as any;
  expect(entity, `Entity ${entityId} should exist`).toBeDefined();
  expect(
    entity.deleted_at,
    message || `Entity ${entityId} should be soft-deleted`
  ).not.toBeNull();
}

/**
 * Assert entity is not soft-deleted
 */
export function assertEntityNotSoftDeleted(
  db: Database.Database,
  entityId: string,
  message?: string
): void {
  const entity = db
    .prepare('SELECT * FROM entities WHERE id = ?')
    .get(entityId) as any;
  expect(entity, `Entity ${entityId} should exist`).toBeDefined();
  expect(
    entity.deleted_at,
    message || `Entity ${entityId} should not be soft-deleted`
  ).toBeNull();
}

/**
 * Assert entity network (relations) integrity
 */
export function assertNetworkIntegrity(
  db: Database.Database,
  entityId: string,
  expectedRelations: Array<{
    toEntityId: string;
    relationType: string;
    direction?: 'outgoing' | 'incoming';
  }>,
  message?: string
): void {
  for (const { toEntityId, relationType, direction = 'outgoing' } of expectedRelations) {
    if (direction === 'outgoing') {
      assertRelationExists(
        db,
        entityId,
        toEntityId,
        relationType,
        message || `Expected ${relationType} relation to ${toEntityId}`
      );
    } else {
      assertRelationExists(
        db,
        toEntityId,
        entityId,
        relationType,
        message || `Expected incoming ${relationType} relation from ${toEntityId}`
      );
    }
  }
}

/**
 * Assert cascading delete worked correctly
 */
export function assertCascadingDelete(
  db: Database.Database,
  entityId: string,
  message?: string
): void {
  // Entity should be deleted
  assertEntityNotExists(db, entityId, message);

  // All relations involving this entity should be deleted
  const relations = db
    .prepare(
      'SELECT * FROM relations WHERE from_entity_id = ? OR to_entity_id = ?'
    )
    .all(entityId, entityId);

  expect(
    relations.length,
    message || `All relations for ${entityId} should be cascaded deleted`
  ).toBe(0);

  // All observations for this entity should be deleted
  const observations = db
    .prepare('SELECT * FROM observations WHERE entity_id = ?')
    .all(entityId);

  expect(
    observations.length,
    message || `All observations for ${entityId} should be cascaded deleted`
  ).toBe(0);
}

/**
 * Assert entity has valid timestamps
 */
export function assertValidTimestamps(
  entity: Entity | any,
  message?: string
): void {
  expect(
    entity.created_at,
    message || 'Entity should have created_at'
  ).toBeDefined();
  expect(
    entity.updated_at,
    message || 'Entity should have updated_at'
  ).toBeDefined();

  // Timestamps should be valid dates
  const createdAt = new Date(entity.created_at);
  const updatedAt = new Date(entity.updated_at);

  expect(createdAt.toString(), message || 'created_at should be valid date').not.toBe(
    'Invalid Date'
  );
  expect(updatedAt.toString(), message || 'updated_at should be valid date').not.toBe(
    'Invalid Date'
  );
}

/**
 * Assert temporal validity (is_current, valid_from, valid_to)
 */
export function assertTemporalValidity(
  entity: Entity | any,
  isCurrent: boolean,
  message?: string
): void {
  expect(
    entity.is_current,
    message || `Entity is_current should be ${isCurrent ? 1 : 0}`
  ).toBe(isCurrent ? 1 : 0);
}

/**
 * Assert search results contain entity
 */
export function assertSearchResultsContain(
  results: Array<{ entity?: Entity; id?: string }>,
  entityId: string,
  message?: string
): void {
  const found = results.some(
    (r) => r.entity?.id === entityId || r.id === entityId
  );
  expect(
    found,
    message || `Search results should contain entity ${entityId}`
  ).toBe(true);
}

/**
 * Assert search results do not contain entity
 */
export function assertSearchResultsNotContain(
  results: Array<{ entity?: Entity; id?: string }>,
  entityId: string,
  message?: string
): void {
  const found = results.some(
    (r) => r.entity?.id === entityId || r.id === entityId
  );
  expect(
    found,
    message || `Search results should not contain entity ${entityId}`
  ).toBe(false);
}

/**
 * Assert confidence score is within valid range
 */
export function assertValidConfidence(
  confidenceScore: number,
  min: number = 0,
  max: number = 1,
  message?: string
): void {
  expect(
    confidenceScore,
    message || `Confidence should be between ${min} and ${max}`
  ).toBeGreaterThanOrEqual(min);
  expect(
    confidenceScore,
    message || `Confidence should be between ${min} and ${max}`
  ).toBeLessThanOrEqual(max);
}
