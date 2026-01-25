/**
 * Database Assertion Helpers for PersonalFlow CRM Testing
 *
 * Provides centralized, reusable assertion utilities for validating
 * database state in Knowledge Graph tests.
 *
 * @module tests/helpers/assertions
 */

import { expect } from 'vitest';
import type { TestDatabase } from './test-database';
import type Database from 'better-sqlite3';
import type { ServiceResult } from '../../src/types/services';
import type { Entity } from '../../src/types/kg/entity.types';

/**
 * Expected database state configuration
 */
export interface ExpectedDatabaseState {
  /** Expected entity counts by type */
  entities?: Record<string, number>;
  /** Expected relation counts by type */
  relations?: Record<string, number>;
  /** Expected observation counts by type */
  observations?: Record<string, number>;
  /** Total expected entities (optional, overrides sum of entity types) */
  totalEntities?: number;
  /** Total expected relations (optional, overrides sum of relation types) */
  totalRelations?: number;
  /** Total expected observations (optional, overrides sum of observation types) */
  totalObservations?: number;
}

/**
 * Entity property expectations
 */
export interface ExpectedEntityProperties {
  /** Expected entity type */
  type?: string;
  /** Expected entity name */
  name?: string | null;
  /** Expected properties (partial match) */
  properties?: Record<string, any>;
  /** Expected confidence score */
  confidence?: number;
  /** Expected source */
  source?: string | null;
  /** Expected is_current flag */
  is_current?: number;
  /** Whether entity should be current (not soft-deleted) */
  shouldBeCurrent?: boolean;
}

/**
 * Relation property expectations
 */
export interface ExpectedRelationProperties {
  /** Expected properties (partial match) */
  properties?: Record<string, any>;
  /** Expected confidence score */
  confidence?: number;
  /** Expected source */
  source?: string | null;
  /** Expected is_current flag */
  is_current?: number;
  /** Whether relation should be current (not soft-deleted) */
  shouldBeCurrent?: boolean;
}

/**
 * Contact field expectations
 */
export interface ExpectedContactFields {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  company?: string;
  title?: string;
  notes?: string;
  tags?: string[];
  [key: string]: any; // Allow additional custom fields
}

// ============================================================================
// DATABASE STATE ASSERTIONS
// ============================================================================

/**
 * Assert database contains expected counts of entities, relations, and observations
 *
 * Validates the database state matches expected counts by type. Useful for
 * verifying correct data seeding, migration effects, and service operations.
 *
 * @example
 * ```typescript
 * await expectDatabaseState(db, {
 *   entities: {
 *     Contact: 5,
 *     Company: 2
 *   },
 *   relations: {
 *     works_at: 3,
 *     knows: 2
 *   },
 *   totalEntities: 7,
 *   totalRelations: 5
 * });
 * ```
 *
 * @param db - TestDatabase instance
 * @param expected - Expected database state configuration
 */
export async function expectDatabaseState(
  db: TestDatabase,
  expected: ExpectedDatabaseState
): Promise<void> {
  const instance = db.instance;

  // Validate entity counts by type
  if (expected.entities) {
    for (const [entityType, expectedCount] of Object.entries(
      expected.entities
    )) {
      const result = instance
        .prepare(
          'SELECT COUNT(*) as count FROM entities WHERE type = ? AND deleted_at IS NULL'
        )
        .get(entityType) as { count: number };

      expect(
        result.count,
        `Expected ${expectedCount} entities of type '${entityType}', but found ${result.count}`
      ).toBe(expectedCount);
    }
  }

  // Validate relation counts by type
  if (expected.relations) {
    for (const [relationType, expectedCount] of Object.entries(
      expected.relations
    )) {
      const result = instance
        .prepare(
          'SELECT COUNT(*) as count FROM relations WHERE relation_type = ? AND deleted_at IS NULL'
        )
        .get(relationType) as { count: number };

      expect(
        result.count,
        `Expected ${expectedCount} relations of type '${relationType}', but found ${result.count}`
      ).toBe(expectedCount);
    }
  }

  // Validate observation counts by type
  if (expected.observations) {
    for (const [observationType, expectedCount] of Object.entries(
      expected.observations
    )) {
      const result = instance
        .prepare(
          'SELECT COUNT(*) as count FROM observations WHERE observation_type = ?'
        )
        .get(observationType) as { count: number };

      expect(
        result.count,
        `Expected ${expectedCount} observations of type '${observationType}', but found ${result.count}`
      ).toBe(expectedCount);
    }
  }

  // Validate total entity count
  if (expected.totalEntities !== undefined) {
    const result = instance
      .prepare(
        'SELECT COUNT(*) as count FROM entities WHERE deleted_at IS NULL'
      )
      .get() as { count: number };

    expect(
      result.count,
      `Expected ${expected.totalEntities} total entities, but found ${result.count}`
    ).toBe(expected.totalEntities);
  }

  // Validate total relation count
  if (expected.totalRelations !== undefined) {
    const result = instance
      .prepare(
        'SELECT COUNT(*) as count FROM relations WHERE deleted_at IS NULL'
      )
      .get() as { count: number };

    expect(
      result.count,
      `Expected ${expected.totalRelations} total relations, but found ${result.count}`
    ).toBe(expected.totalRelations);
  }

  // Validate total observation count
  if (expected.totalObservations !== undefined) {
    const result = instance
      .prepare('SELECT COUNT(*) as count FROM observations')
      .get() as { count: number };

    expect(
      result.count,
      `Expected ${expected.totalObservations} total observations, but found ${result.count}`
    ).toBe(expected.totalObservations);
  }
}

// ============================================================================
// ENTITY EXISTENCE ASSERTIONS
// ============================================================================

/**
 * Assert an entity exists and is not soft-deleted
 *
 * Validates that an entity with the given ID exists in the database
 * and has not been soft-deleted (deleted_at IS NULL).
 *
 * @example
 * ```typescript
 * await expectEntityExists(db, 'contact-123');
 * ```
 *
 * @param db - TestDatabase instance
 * @param entityId - Entity ID to check
 */
export async function expectEntityExists(
  db: TestDatabase,
  entityId: string
): Promise<void> {
  const instance = db.instance;

  const result = instance
    .prepare('SELECT id, deleted_at FROM entities WHERE id = ?')
    .get(entityId) as { id: string; deleted_at: string | null } | undefined;

  expect(
    result,
    `Entity with ID '${entityId}' does not exist in database`
  ).toBeDefined();

  if (result) {
    expect(
      result.deleted_at,
      `Entity '${entityId}' exists but is soft-deleted (deleted_at = ${result.deleted_at})`
    ).toBeNull();
  }
}

/**
 * Assert an entity does not exist or is soft-deleted
 *
 * Validates that an entity either:
 * 1. Does not exist in the database, OR
 * 2. Exists but is soft-deleted (deleted_at IS NOT NULL)
 *
 * @example
 * ```typescript
 * await expectEntityNotExists(db, 'deleted-contact-456');
 * ```
 *
 * @param db - TestDatabase instance
 * @param entityId - Entity ID to check
 */
export async function expectEntityNotExists(
  db: TestDatabase,
  entityId: string
): Promise<void> {
  const instance = db.instance;

  const result = instance
    .prepare('SELECT id, deleted_at FROM entities WHERE id = ?')
    .get(entityId) as { id: string; deleted_at: string | null } | undefined;

  // Entity should either not exist OR be soft-deleted
  if (result) {
    expect(
      result.deleted_at,
      `Entity '${entityId}' exists and is NOT soft-deleted (expected to be deleted or non-existent)`
    ).not.toBeNull();
  }
  // If result is undefined, entity doesn't exist - this is valid
}

/**
 * Assert an entity is deleted (alias for expectEntityNotExists)
 *
 * Semantically clearer name for deletion tests. Validates that an entity
 * either doesn't exist or is soft-deleted.
 *
 * @example
 * ```typescript
 * await expectEntityDeleted(db, 'contact-123');
 * ```
 *
 * @param db - TestDatabase instance
 * @param entityId - Entity ID to check
 */
export async function expectEntityDeleted(
  db: TestDatabase,
  entityId: string
): Promise<void> {
  return expectEntityNotExists(db, entityId);
}

// ============================================================================
// RELATION EXISTENCE ASSERTIONS
// ============================================================================

/**
 * Assert a relation exists between two entities
 *
 * Validates that a relation of the specified type exists between
 * from_entity_id and to_entity_id, and is not soft-deleted.
 *
 * @example
 * ```typescript
 * await expectRelationExists(db, 'contact-1', 'company-1', 'works_at');
 * ```
 *
 * @param db - TestDatabase instance
 * @param fromId - Source entity ID
 * @param toId - Target entity ID
 * @param relationType - Relation type
 * @param expectedProps - Optional expected properties
 */
export async function expectRelationExists(
  db: TestDatabase,
  fromId: string,
  toId: string,
  relationType: string,
  expectedProps?: ExpectedRelationProperties
): Promise<void> {
  const instance = db.instance;

  const result = instance
    .prepare(
      'SELECT * FROM relations WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = ? AND deleted_at IS NULL'
    )
    .get(fromId, toId, relationType) as
    | {
        id: string;
        from_entity_id: string;
        to_entity_id: string;
        relation_type: string;
        properties: string;
        confidence: number;
        source: string | null;
        is_current: number;
        deleted_at: string | null;
      }
    | undefined;

  expect(
    result,
    `Relation '${relationType}' from '${fromId}' to '${toId}' does not exist or is soft-deleted`
  ).toBeDefined();

  // Validate expected properties if provided
  if (result && expectedProps) {
    if (expectedProps.properties) {
      const actualProps = JSON.parse(result.properties);
      for (const [key, value] of Object.entries(expectedProps.properties)) {
        expect(
          actualProps[key],
          `Relation property '${key}' expected to be '${value}', but was '${actualProps[key]}'`
        ).toEqual(value);
      }
    }

    if (expectedProps.confidence !== undefined) {
      expect(
        result.confidence,
        `Relation confidence expected to be ${expectedProps.confidence}, but was ${result.confidence}`
      ).toBe(expectedProps.confidence);
    }

    if (expectedProps.source !== undefined) {
      expect(
        result.source,
        `Relation source expected to be '${expectedProps.source}', but was '${result.source}'`
      ).toBe(expectedProps.source);
    }

    if (expectedProps.is_current !== undefined) {
      expect(
        result.is_current,
        `Relation is_current expected to be ${expectedProps.is_current}, but was ${result.is_current}`
      ).toBe(expectedProps.is_current);
    }

    if (expectedProps.shouldBeCurrent !== undefined) {
      const isCurrent = result.is_current === 1 && result.deleted_at === null;
      expect(
        isCurrent,
        `Relation expected to be ${expectedProps.shouldBeCurrent ? 'current' : 'not current'}, but was ${isCurrent ? 'current' : 'not current'}`
      ).toBe(expectedProps.shouldBeCurrent);
    }
  }
}

/**
 * Assert a relation does not exist or is soft-deleted
 *
 * Validates that a relation either:
 * 1. Does not exist in the database, OR
 * 2. Exists but is soft-deleted (deleted_at IS NOT NULL)
 *
 * @example
 * ```typescript
 * await expectRelationNotExists(db, 'contact-1', 'company-1', 'works_at');
 * ```
 *
 * @param db - TestDatabase instance
 * @param fromId - Source entity ID
 * @param toId - Target entity ID
 * @param relationType - Relation type
 */
export async function expectRelationNotExists(
  db: TestDatabase,
  fromId: string,
  toId: string,
  relationType: string
): Promise<void> {
  const instance = db.instance;

  const result = instance
    .prepare(
      'SELECT id, deleted_at FROM relations WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = ?'
    )
    .get(fromId, toId, relationType) as
    | { id: string; deleted_at: string | null }
    | undefined;

  // Relation should either not exist OR be soft-deleted
  if (result) {
    expect(
      result.deleted_at,
      `Relation '${relationType}' from '${fromId}' to '${toId}' exists and is NOT soft-deleted (expected to be deleted or non-existent)`
    ).not.toBeNull();
  }
  // If result is undefined, relation doesn't exist - this is valid
}

/**
 * Assert no relation exists (alias for expectRelationNotExists)
 *
 * Semantically clearer name for relation cleanup tests. Validates that
 * a relation either doesn't exist or is soft-deleted.
 *
 * @example
 * ```typescript
 * await expectNoRelation(db, 'contact-1', 'company-1', 'works_at');
 * await expectNoRelation(db, 'contact-1', 'company-1'); // Any relation type
 * ```
 *
 * @param db - TestDatabase instance
 * @param fromId - Source entity ID
 * @param toId - Target entity ID
 * @param relationType - Relation type (optional - checks any relation type if omitted)
 */
export async function expectNoRelation(
  db: TestDatabase,
  fromId: string,
  toId: string,
  relationType?: string
): Promise<void> {
  const instance = db.instance;

  if (relationType) {
    // Check specific relation type
    return expectRelationNotExists(db, fromId, toId, relationType);
  }

  // Check that no relation of any type exists
  const result = instance
    .prepare(
      'SELECT id, relation_type, deleted_at FROM relations WHERE from_entity_id = ? AND to_entity_id = ?'
    )
    .all(fromId, toId) as Array<{
    id: string;
    relation_type: string;
    deleted_at: string | null;
  }>;

  // All found relations should be soft-deleted
  const activeRelations = result.filter((r) => r.deleted_at === null);

  expect(
    activeRelations.length,
    `Expected no active relations from '${fromId}' to '${toId}', but found ${activeRelations.length}: ${activeRelations.map((r) => r.relation_type).join(', ')}`
  ).toBe(0);
}

// ============================================================================
// ENTITY PROPERTY ASSERTIONS
// ============================================================================

/**
 * Assert an entity has expected properties
 *
 * Validates that an entity exists and its properties match the expected values.
 * Supports partial property matching - only validates properties specified in expectedProps.
 *
 * @example
 * ```typescript
 * await expectEntityProperties(db, 'contact-123', {
 *   type: 'Contact',
 *   name: 'John Doe',
 *   properties: {
 *     email: 'john@example.com',
 *     status: 'active'
 *   },
 *   confidence: 1.0,
 *   is_current: 1
 * });
 * ```
 *
 * @param db - TestDatabase instance
 * @param entityId - Entity ID to check
 * @param expectedProps - Expected entity properties
 */
export async function expectEntityProperties(
  db: TestDatabase,
  entityId: string,
  expectedProps: ExpectedEntityProperties
): Promise<void> {
  const instance = db.instance;

  const result = instance
    .prepare('SELECT * FROM entities WHERE id = ?')
    .get(entityId) as
    | {
        id: string;
        type: string;
        name: string | null;
        properties: string;
        confidence: number;
        source: string | null;
        is_current: number;
        deleted_at: string | null;
      }
    | undefined;

  expect(
    result,
    `Entity with ID '${entityId}' does not exist in database`
  ).toBeDefined();

  if (result) {
    // Validate type
    if (expectedProps.type !== undefined) {
      expect(
        result.type,
        `Entity type expected to be '${expectedProps.type}', but was '${result.type}'`
      ).toBe(expectedProps.type);
    }

    // Validate name
    if (expectedProps.name !== undefined) {
      expect(
        result.name,
        `Entity name expected to be '${expectedProps.name}', but was '${result.name}'`
      ).toBe(expectedProps.name);
    }

    // Validate properties (partial match)
    if (expectedProps.properties) {
      const actualProps = JSON.parse(result.properties);
      for (const [key, value] of Object.entries(expectedProps.properties)) {
        expect(
          actualProps[key],
          `Entity property '${key}' expected to be '${JSON.stringify(value)}', but was '${JSON.stringify(actualProps[key])}'`
        ).toEqual(value);
      }
    }

    // Validate confidence
    if (expectedProps.confidence !== undefined) {
      expect(
        result.confidence,
        `Entity confidence expected to be ${expectedProps.confidence}, but was ${result.confidence}`
      ).toBe(expectedProps.confidence);
    }

    // Validate source
    if (expectedProps.source !== undefined) {
      expect(
        result.source,
        `Entity source expected to be '${expectedProps.source}', but was '${result.source}'`
      ).toBe(expectedProps.source);
    }

    // Validate is_current
    if (expectedProps.is_current !== undefined) {
      expect(
        result.is_current,
        `Entity is_current expected to be ${expectedProps.is_current}, but was ${result.is_current}`
      ).toBe(expectedProps.is_current);
    }

    // Validate shouldBeCurrent (is_current === 1 AND deleted_at IS NULL)
    if (expectedProps.shouldBeCurrent !== undefined) {
      const isCurrent = result.is_current === 1 && result.deleted_at === null;
      expect(
        isCurrent,
        `Entity expected to be ${expectedProps.shouldBeCurrent ? 'current' : 'not current'}, but was ${isCurrent ? 'current' : 'not current'}`
      ).toBe(expectedProps.shouldBeCurrent);
    }
  }
}

/**
 * Assert Contact entity has expected fields
 *
 * Validates that a Contact entity has the expected field values.
 * Convenience wrapper around expectEntityProperties with Contact-specific
 * field mapping from snake_case (database) to camelCase (app).
 *
 * @example
 * ```typescript
 * await expectContactFields(db, 'contact-123', {
 *   firstName: 'John',
 *   lastName: 'Doe',
 *   email: 'john@example.com',
 *   company: 'Acme Corp'
 * });
 * ```
 *
 * @param db - TestDatabase instance
 * @param entityId - Contact entity ID
 * @param expected - Expected contact fields (camelCase)
 */
export async function expectContactFields(
  db: TestDatabase,
  entityId: string,
  expected: ExpectedContactFields
): Promise<void> {
  const entity = await getEntity(db, entityId);

  expect(entity, `Contact entity '${entityId}' does not exist`).toBeDefined();
  expect(entity?.type, `Entity '${entityId}' is not a Contact`).toBe('Contact');

  if (!entity) return;

  const props = entity.properties;

  // Map camelCase expected fields to snake_case database fields
  const fieldMap: Record<string, string> = {
    firstName: 'first_name',
    lastName: 'last_name',
    email: 'email',
    phone: 'phone',
    company: 'company',
    title: 'title',
    notes: 'notes',
    tags: 'tags',
  };

  for (const [camelKey, value] of Object.entries(expected)) {
    const dbKey = fieldMap[camelKey] || camelKey;

    expect(
      props[dbKey],
      `Contact field '${camelKey}' expected to be '${JSON.stringify(value)}', but was '${JSON.stringify(props[dbKey])}'`
    ).toEqual(value);
  }
}

// ============================================================================
// COUNT HELPERS (Convenience Wrappers)
// ============================================================================

/**
 * Assert entity count by type
 *
 * Convenience helper to quickly validate entity count for a single type.
 *
 * @example
 * ```typescript
 * await expectEntityCount(db, 'Contact', 5);
 * ```
 *
 * @param db - TestDatabase instance
 * @param entityType - Entity type to count
 * @param expectedCount - Expected count
 */
export async function expectEntityCount(
  db: TestDatabase,
  entityType: string,
  expectedCount: number
): Promise<void> {
  await expectDatabaseState(db, {
    entities: {
      [entityType]: expectedCount,
    },
  });
}

/**
 * Assert relation count by type
 *
 * Convenience helper to quickly validate relation count for a single type.
 *
 * @example
 * ```typescript
 * await expectRelationCount(db, 'works_at', 3);
 * ```
 *
 * @param db - TestDatabase instance
 * @param relationType - Relation type to count
 * @param expectedCount - Expected count
 */
export async function expectRelationCount(
  db: TestDatabase,
  relationType: string,
  expectedCount: number
): Promise<void> {
  await expectDatabaseState(db, {
    relations: {
      [relationType]: expectedCount,
    },
  });
}

/**
 * Assert total entity count
 *
 * Convenience helper to validate total entity count across all types.
 *
 * @example
 * ```typescript
 * await expectTotalEntities(db, 10);
 * ```
 *
 * @param db - TestDatabase instance
 * @param expectedCount - Expected total count
 */
export async function expectTotalEntities(
  db: TestDatabase,
  expectedCount: number
): Promise<void> {
  await expectDatabaseState(db, {
    totalEntities: expectedCount,
  });
}

/**
 * Assert total relation count
 *
 * Convenience helper to validate total relation count across all types.
 *
 * @example
 * ```typescript
 * await expectTotalRelations(db, 5);
 * ```
 *
 * @param db - TestDatabase instance
 * @param expectedCount - Expected total count
 */
export async function expectTotalRelations(
  db: TestDatabase,
  expectedCount: number
): Promise<void> {
  await expectDatabaseState(db, {
    totalRelations: expectedCount,
  });
}

// ============================================================================
// SERVICE RESULT ASSERTIONS
// ============================================================================

/**
 * Assert ServiceResult is successful
 *
 * Type guard assertion that narrows ServiceResult<T> to successful result.
 * Optionally validates the returned data matches expected properties.
 *
 * @example
 * ```typescript
 * const result = await service.createContact(data);
 * expectSuccess(result);
 * expect(result.data.firstName).toBe('John');
 *
 * // With data validation
 * expectSuccess(result, { firstName: 'John', lastName: 'Doe' });
 * ```
 *
 * @param result - ServiceResult to check
 * @param expectedData - Optional partial data to match against
 */
export function expectSuccess<T>(
  result: ServiceResult<T>,
  expectedData?: Partial<T>
): asserts result is { success: true; data: T } {
  expect(
    result.success,
    `Expected success=true, but got success=false with error: ${result.error || 'unknown'}`
  ).toBe(true);

  expect(
    result.data,
    'Expected result.data to be defined for successful result'
  ).toBeDefined();

  // Validate expected data properties if provided
  if (expectedData && result.data) {
    for (const [key, value] of Object.entries(expectedData)) {
      expect(
        (result.data as any)[key],
        `Expected result.data.${key} to be '${JSON.stringify(value)}', but was '${JSON.stringify((result.data as any)[key])}'`
      ).toEqual(value);
    }
  }
}

/**
 * Assert ServiceResult failed
 *
 * Type guard assertion that narrows ServiceResult to failed result.
 * Optionally validates the error message contains expected text.
 *
 * @example
 * ```typescript
 * const result = await service.createContact(invalidData);
 * expectFailure(result);
 * expect(result.error).toContain('validation');
 *
 * // With error message validation
 * expectFailure(result, 'Email is required');
 * ```
 *
 * @param result - ServiceResult to check
 * @param errorContains - Optional text that error message should contain
 */
export function expectFailure<T>(
  result: ServiceResult<T>,
  errorContains?: string
): asserts result is { success: false; error: string } {
  expect(
    result.success,
    `Expected success=false, but got success=true with data: ${JSON.stringify(result.data)}`
  ).toBe(false);

  expect(
    result.error,
    'Expected result.error to be defined for failed result'
  ).toBeDefined();

  // Validate error message contains expected text if provided
  if (errorContains && result.error) {
    expect(
      result.error.toLowerCase(),
      `Expected error message to contain '${errorContains}', but got: ${result.error}`
    ).toContain(errorContains.toLowerCase());
  }
}

// ============================================================================
// TIMESTAMP ASSERTIONS
// ============================================================================

/**
 * Assert timestamp is recent (within last N seconds)
 *
 * Validates that a timestamp is within the specified time window.
 * Useful for testing created_at, updated_at, and other temporal fields.
 *
 * @example
 * ```typescript
 * const entity = await getEntity(db, 'contact-123');
 * expectRecentTimestamp(entity.created_at); // Default: within 5 seconds
 * expectRecentTimestamp(entity.updated_at, 10); // Within 10 seconds
 * ```
 *
 * @param timestamp - Timestamp to check (ISO string or Date)
 * @param withinSeconds - Maximum age in seconds (default: 5)
 */
export function expectRecentTimestamp(
  timestamp: string | Date,
  withinSeconds: number = 5
): void {
  const now = Date.now();
  const timestampMs =
    typeof timestamp === 'string'
      ? new Date(timestamp).getTime()
      : timestamp.getTime();
  const ageMs = now - timestampMs;
  const ageSeconds = ageMs / 1000;

  expect(
    ageSeconds,
    `Expected timestamp to be within ${withinSeconds} seconds, but was ${ageSeconds.toFixed(2)} seconds ago (timestamp: ${timestamp})`
  ).toBeLessThanOrEqual(withinSeconds);

  expect(
    ageSeconds,
    `Timestamp appears to be in the future by ${Math.abs(ageSeconds).toFixed(2)} seconds (timestamp: ${timestamp})`
  ).toBeGreaterThanOrEqual(0);
}

/**
 * Assert updated_at is after created_at
 *
 * Validates temporal consistency for entities with created_at and updated_at.
 * Ensures updated_at >= created_at (allows equality for newly created entities).
 *
 * @example
 * ```typescript
 * const entity = await getEntity(db, 'contact-123');
 * expectUpdatedAfterCreated(entity);
 * ```
 *
 * @param entity - Entity or object with created_at and updated_at
 */
export function expectUpdatedAfterCreated(entity: {
  created_at: string;
  updated_at: string;
}): void {
  const createdMs = new Date(entity.created_at).getTime();
  const updatedMs = new Date(entity.updated_at).getTime();

  expect(
    updatedMs,
    `Expected updated_at (${entity.updated_at}) to be >= created_at (${entity.created_at}), but it was ${((updatedMs - createdMs) / 1000).toFixed(2)} seconds earlier`
  ).toBeGreaterThanOrEqual(createdMs);
}

/**
 * Assert entity was recently created
 *
 * Convenience helper combining existence, recency, and temporal consistency checks.
 *
 * @example
 * ```typescript
 * const result = await service.createContact(data);
 * expectSuccess(result);
 * await expectRecentlyCreated(db, result.data.id);
 * ```
 *
 * @param db - TestDatabase instance
 * @param entityId - Entity ID to check
 * @param withinSeconds - Maximum age in seconds (default: 5)
 */
export async function expectRecentlyCreated(
  db: TestDatabase,
  entityId: string,
  withinSeconds: number = 5
): Promise<void> {
  await expectEntityExists(db, entityId);

  const entity = await getEntity(db, entityId);
  expect(entity).toBeDefined();

  if (entity) {
    expectRecentTimestamp(entity.created_at, withinSeconds);
    expectUpdatedAfterCreated(entity);
  }
}

/**
 * Assert entity was recently updated
 *
 * Validates that an entity's updated_at timestamp is recent and after created_at.
 *
 * @example
 * ```typescript
 * const result = await service.updateContact(id, changes);
 * expectSuccess(result);
 * await expectRecentlyUpdated(db, id);
 * ```
 *
 * @param db - TestDatabase instance
 * @param entityId - Entity ID to check
 * @param withinSeconds - Maximum age in seconds (default: 5)
 */
export async function expectRecentlyUpdated(
  db: TestDatabase,
  entityId: string,
  withinSeconds: number = 5
): Promise<void> {
  await expectEntityExists(db, entityId);

  const entity = await getEntity(db, entityId);
  expect(entity).toBeDefined();

  if (entity) {
    expectRecentTimestamp(entity.updated_at, withinSeconds);
    expectUpdatedAfterCreated(entity);
  }
}

// ============================================================================
// UTILITY FUNCTIONS (For Custom Assertions)
// ============================================================================

/**
 * Get entity by ID (for custom assertions)
 *
 * Retrieves an entity from the database for custom assertion logic.
 * Returns null if entity doesn't exist.
 *
 * @example
 * ```typescript
 * const entity = await getEntity(db, 'contact-123');
 * expect(entity).toBeDefined();
 * expect(entity?.name).toBe('John Doe');
 * ```
 *
 * @param db - TestDatabase instance
 * @param entityId - Entity ID to retrieve
 * @returns Entity data or null
 */
export async function getEntity(
  db: TestDatabase,
  entityId: string
): Promise<{
  id: string;
  type: string;
  name: string | null;
  properties: Record<string, any>;
  confidence: number;
  source: string | null;
  is_current: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
} | null> {
  const instance = db.instance;

  const result = instance
    .prepare('SELECT * FROM entities WHERE id = ?')
    .get(entityId) as
    | {
        id: string;
        type: string;
        name: string | null;
        properties: string;
        confidence: number;
        source: string | null;
        is_current: number;
        deleted_at: string | null;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!result) return null;

  return {
    ...result,
    properties: JSON.parse(result.properties),
  };
}

/**
 * Get relation by ID or criteria (for custom assertions)
 *
 * Retrieves a relation from the database for custom assertion logic.
 * Returns null if relation doesn't exist.
 *
 * @example
 * ```typescript
 * const relation = await getRelation(db, 'contact-1', 'company-1', 'works_at');
 * expect(relation).toBeDefined();
 * expect(relation?.properties.title).toBe('Software Engineer');
 * ```
 *
 * @param db - TestDatabase instance
 * @param fromId - Source entity ID
 * @param toId - Target entity ID
 * @param relationType - Relation type
 * @returns Relation data or null
 */
export async function getRelation(
  db: TestDatabase,
  fromId: string,
  toId: string,
  relationType: string
): Promise<{
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties: Record<string, any>;
  confidence: number;
  source: string | null;
  is_current: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
} | null> {
  const instance = db.instance;

  const result = instance
    .prepare(
      'SELECT * FROM relations WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = ?'
    )
    .get(fromId, toId, relationType) as
    | {
        id: string;
        from_entity_id: string;
        to_entity_id: string;
        relation_type: string;
        properties: string;
        confidence: number;
        source: string | null;
        is_current: number;
        deleted_at: string | null;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!result) return null;

  return {
    ...result,
    properties: JSON.parse(result.properties),
  };
}
