# Database Assertions Helper

Centralized assertion utilities for validating Knowledge Graph database state in tests.

## Location

- **Module**: `/tests/helpers/assertions.ts`
- **Tests**: `/tests/unit/utils/assertions.test.ts`

## Overview

The assertions helper module provides reusable, type-safe assertion functions for validating database state in PersonalFlow tests. It follows the project's snake_case database convention and integrates seamlessly with Vitest and the TestDatabase class.

## Installation

```typescript
import {
  // Database state
  expectDatabaseState,

  // Entity existence
  expectEntityExists,
  expectEntityNotExists,
  expectEntityDeleted,

  // Relation existence
  expectRelationExists,
  expectRelationNotExists,
  expectNoRelation,

  // Property assertions
  expectEntityProperties,
  expectContactFields,

  // Count helpers
  expectEntityCount,
  expectRelationCount,
  expectTotalEntities,
  expectTotalRelations,

  // ServiceResult assertions
  expectSuccess,
  expectFailure,

  // Timestamp assertions
  expectRecentTimestamp,
  expectUpdatedAfterCreated,
  expectRecentlyCreated,
  expectRecentlyUpdated,

  // Utility functions
  getEntity,
  getRelation,
} from '../helpers/assertions';
```

## Core Functions

### 1. `expectDatabaseState(db, expected)`

Validate database contains expected counts of entities, relations, and observations by type.

```typescript
await expectDatabaseState(db, {
  entities: {
    Contact: 5,
    Company: 2,
    Email: 3
  },
  relations: {
    works_at: 3,
    has_email: 5
  },
  totalEntities: 10,
  totalRelations: 8
});
```

### 2. `expectEntityExists(db, entityId)`

Assert an entity exists and is not soft-deleted.

```typescript
await expectEntityExists(db, 'contact-123');
```

### 3. `expectEntityNotExists(db, entityId)` / `expectEntityDeleted(db, entityId)`

Assert entity is deleted or doesn't exist.

```typescript
await expectEntityNotExists(db, 'deleted-contact-456');

// Alias for better semantics in deletion tests
await expectEntityDeleted(db, 'deleted-contact-456');
```

### 4. `expectRelationExists(db, fromId, toId, relationType, expectedProps?)`

Assert a relation exists between two entities.

```typescript
// Simple existence check
await expectRelationExists(db, 'contact-1', 'company-1', 'works_at');

// With property validation
await expectRelationExists(db, 'contact-1', 'company-1', 'works_at', {
  properties: {
    title: 'Software Engineer',
    department: 'Engineering'
  },
  confidence: 0.95,
  is_current: 1
});
```

### 5. `expectRelationNotExists(db, fromId, toId, relationType)` / `expectNoRelation(db, fromId, toId, relationType?)`

Assert relation does not exist or is soft-deleted.

```typescript
// Check specific relation type
await expectRelationNotExists(db, 'contact-1', 'company-1', 'works_at');

// Alias for better semantics
await expectNoRelation(db, 'contact-1', 'company-1', 'works_at');

// Check no relation of ANY type exists
await expectNoRelation(db, 'contact-1', 'company-1');
```

### 6. `expectEntityProperties(db, entityId, expectedProps)`

Assert entity has expected properties (partial match supported).

```typescript
await expectEntityProperties(db, 'contact-123', {
  type: 'Contact',
  name: 'John Doe',
  properties: {
    email: 'john@example.com',
    status: 'active'
  },
  confidence: 1.0,
  is_current: 1,
  shouldBeCurrent: true
});
```

### 7. `expectContactFields(db, entityId, expected)`

Assert Contact entity has expected fields with camelCase mapping.

```typescript
await expectContactFields(db, 'contact-123', {
  firstName: 'John',  // Maps to first_name in database
  lastName: 'Doe',    // Maps to last_name
  email: 'john@example.com',
  company: 'Acme Corp',
  title: 'Software Engineer'
});
```

## ServiceResult Assertions

### `expectSuccess(result, expectedData?)`

Assert ServiceResult is successful with type narrowing.

```typescript
const result = await service.createContact(data);

// Basic success check
expectSuccess(result);
expect(result.data.id).toBe('contact-123');

// With data validation
expectSuccess(result, { firstName: 'John', lastName: 'Doe' });
```

### `expectFailure(result, errorContains?)`

Assert ServiceResult failed with optional error message validation.

```typescript
const result = await service.createContact(invalidData);

// Basic failure check
expectFailure(result);
expect(result.error).toContain('validation');

// With error message check (case-insensitive)
expectFailure(result, 'Email is required');
```

## Timestamp Assertions

### `expectRecentTimestamp(timestamp, withinSeconds?)`

Assert timestamp is recent (within last N seconds, default 5).

```typescript
const entity = await getEntity(db, 'contact-123');

expectRecentTimestamp(entity.created_at);  // Within 5 seconds
expectRecentTimestamp(entity.updated_at, 10);  // Within 10 seconds
```

### `expectUpdatedAfterCreated(entity)`

Assert updated_at >= created_at for temporal consistency.

```typescript
const entity = await getEntity(db, 'contact-123');
expectUpdatedAfterCreated(entity);
```

### `expectRecentlyCreated(db, entityId, withinSeconds?)`

Assert entity was recently created (exists, recent created_at, temporal consistency).

```typescript
const result = await service.createContact(data);
expectSuccess(result);
await expectRecentlyCreated(db, result.data.id);
```

### `expectRecentlyUpdated(db, entityId, withinSeconds?)`

Assert entity was recently updated (exists, recent updated_at, temporal consistency).

```typescript
const result = await service.updateContact(id, changes);
expectSuccess(result);
await expectRecentlyUpdated(db, id);
```

## Convenience Helpers

Quick helpers for common assertions:

```typescript
// Entity count by type
await expectEntityCount(db, 'Contact', 5);

// Relation count by type
await expectRelationCount(db, 'works_at', 3);

// Total counts
await expectTotalEntities(db, 10);
await expectTotalRelations(db, 5);
```

## Query Helpers

Retrieve data for custom assertions:

```typescript
// Get entity
const entity = await getEntity(db, 'contact-123');
expect(entity).toBeDefined();
expect(entity?.name).toBe('John Doe');
expect(entity?.properties.email).toBe('john@example.com');

// Get relation
const relation = await getRelation(db, 'contact-1', 'company-1', 'works_at');
expect(relation).toBeDefined();
expect(relation?.properties.title).toBe('Software Engineer');
```

## Complete Example

```typescript
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  createTestDatabase,
  teardownTestDatabase,
  seedEntities,
  seedRelations,
  type TestDatabase,
} from '../helpers/test-database';
import {
  expectDatabaseState,
  expectEntityExists,
  expectEntityProperties,
  expectRelationExists,
} from '../helpers/assertions';

describe('Contact Merge Workflow', () => {
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase();
  });

  afterEach(async () => {
    await teardownTestDatabase(db);
  });

  it('should merge duplicate contacts correctly', async () => {
    // Seed test data
    const entities = await seedEntities(db, [
      {
        type: 'Contact',
        name: 'John Doe',
        properties: { email: 'john@example.com' }
      },
      {
        type: 'Contact',
        name: 'John Doe',
        properties: { phone: '555-1234' }
      },
      { type: 'Company', name: 'Acme Corp' }
    ]);

    await seedRelations(db, [
      {
        from_entity_id: entities[0].id,
        to_entity_id: entities[2].id,
        relation_type: 'works_at'
      }
    ]);

    // Perform merge operation
    await mergeService.merge(entities[0].id, entities[1].id);

    // Validate database state after merge
    await expectDatabaseState(db, {
      entities: {
        Contact: 1, // Merged to one contact
        Company: 1
      },
      relations: {
        works_at: 1
      }
    });

    // Validate merged entity properties
    await expectEntityProperties(db, entities[0].id, {
      type: 'Contact',
      name: 'John Doe',
      properties: {
        email: 'john@example.com',
        phone: '555-1234' // Should have merged properties
      }
    });

    // Validate duplicate was soft-deleted
    await expectEntityNotExists(db, entities[1].id);

    // Validate relation still exists
    await expectRelationExists(db, entities[0].id, entities[2].id, 'works_at');
  });
});
```

## Features

### Type Safety
- Full TypeScript support with proper types
- TestDatabase class integration
- Vitest expect() assertions

### Database Conventions
- Follows snake_case for database fields (`deleted_at`, `is_current`, etc.)
- Proper soft-delete handling
- JSON property parsing

### Developer Experience
- Clear, descriptive error messages
- Partial property matching
- Async/await support
- Comprehensive JSDoc documentation

## Best Practices

1. **Use specific assertions**: Prefer `expectEntityCount` over manual counting
2. **Validate soft-deletes**: Always check `deleted_at` and `is_current` state
3. **Partial matching**: Only validate properties you care about
4. **Clear error messages**: Assertions provide detailed failure context
5. **Test isolation**: Always use `beforeEach`/`afterEach` with TestDatabase

## See Also

- [TestDatabase Helper](/tests/helpers/test-database.ts) - Database setup and seeding
- [Testing Guide](/tests/TESTING_GUIDE.md) - Comprehensive testing documentation
- [KG Development Patterns](/docs/04-specification/patterns/kg-development-patterns.md)
