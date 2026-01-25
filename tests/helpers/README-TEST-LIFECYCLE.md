# Test Lifecycle Helpers

Reusable lifecycle utilities for PersonalFlow tests that reduce boilerplate setup/teardown patterns.

## Quick Start

```typescript
import { useTestDatabase, useIntegrationTestSetup } from '../helpers/test-lifecycle';

// Database-only tests
describe('MyRepository', () => {
  const { getDb, getService } = useTestDatabase();

  it('should query database', () => {
    const db = getDb();
    const result = db.instance.prepare('SELECT 1').get();
    expect(result).toBeDefined();
  });
});

// Full integration tests with services
describe('MyFeature', () => {
  const { getDb, getServices } = useIntegrationTestSetup();

  it('should work end-to-end', async () => {
    const { entityService } = getServices();
    await entityService.createEntity({...});
  });
});
```

## Available Helpers

### `useTestDatabase(options?)`

Hook-based database helper that manages setup and teardown automatically.

**Returns:**
- `getDb()` - Get TestDatabase instance
- `getService()` - Get DatabaseService instance

**Options:**
- `mode` - 'memory' (default) or 'file'
- `schema` - Custom schema function
- `seed` - Seed data function
- `verbose` - Enable logging

**Example:**
```typescript
describe('MyTests', () => {
  const { getDb } = useTestDatabase({
    seed: (db) => {
      db.prepare('INSERT INTO entities...').run(...);
    }
  });

  it('should have seeded data', () => {
    const db = getDb();
    expect(db.getStats().entities).toBe(1);
  });
});
```

### `useTestServices(getDatabase, options?)`

Creates all KG service facades with proper dependencies.

**Returns:**
- `getEntityService()` - Get EntityServiceFacade
- `getRelationshipService()` - Get RelationshipServiceFacade
- `getSearchService()` - Get SearchServiceFacade
- `getIntelligenceService()` - Get IntelligenceServiceFacade | null

**Options:**
- `mockAI` - Use mock AI services (default: true)
- `skipServices` - Skip specific services

**Example:**
```typescript
describe('MyService', () => {
  const { getDb } = useTestDatabase();
  const { getEntityService } = useTestServices(() => getDb().instance);

  it('should create entity', async () => {
    const service = getEntityService();
    await service.createEntity({...});
  });
});
```

### `useMockReset()`

Automatically clears and restores mocks between tests.

**Example:**
```typescript
describe('MyComponent', () => {
  useMockReset(); // Clears mocks before each test

  const mockFn = vi.fn();

  it('should have clean mock', () => {
    expect(mockFn).not.toHaveBeenCalled();
  });
});
```

### `useIntegrationTestSetup(options?)`

Combined database + services setup for full integration tests.

**Returns:**
- `getDb()` - Get TestDatabase
- `getDbService()` - Get DatabaseService
- `getServices()` - Get all facades

**Options:** Combines `DatabaseOptions` and `ServiceOptions`

**Example:**
```typescript
describe('Feature Integration', () => {
  const { getServices } = useIntegrationTestSetup({
    seed: (db) => { /* seed data */ }
  });

  it('should work end-to-end', async () => {
    const { entityService, relationshipService } = getServices();
    // Use services...
  });
});
```

### `useTestTimer()`

Timer utilities for performance testing.

**Returns:**
- `start()` - Start timer
- `elapsed()` - Get elapsed time in ms
- `assertWithin(maxMs)` - Assert operation completed within time
- `reset()` - Reset timer

**Example:**
```typescript
describe('Performance', () => {
  const timer = useTestTimer();

  it('should complete quickly', () => {
    timer.start();
    // ... operation
    timer.assertWithin(100); // Throws if > 100ms
  });
});
```

### `useCleanup()`

Register custom cleanup functions that run after each test.

**Returns:**
- `register(cleanupFn)` - Register cleanup function

**Example:**
```typescript
describe('MyTest', () => {
  const cleanup = useCleanup();

  it('should cleanup resources', async () => {
    const resource = await createResource();
    cleanup.register(() => resource.dispose());
    // Cleanup happens automatically
  });
});
```

### Composite Helpers

#### `useFullTestIsolation(options?)`

Database + services + mock reset for complete isolation.

```typescript
describe('MyFeature', () => {
  const test = useFullTestIsolation();

  it('should have complete isolation', () => {
    const { entityService } = test.getServices();
    // All mocks cleared, database fresh
  });
});
```

#### `useDatabaseOnly(options?)`

Minimal setup for database-only tests (no services).

```typescript
describe('Repository', () => {
  const { getDb } = useDatabaseOnly();

  it('should query', () => {
    const db = getDb();
    // Direct database access
  });
});
```

#### `useServicesOnly(getDatabase, options?)`

Service-only setup with externally provided database.

```typescript
describe('Services', () => {
  const { getDb } = useTestDatabase();
  const { getEntityService } = useServicesOnly(() => getDb().instance);

  it('should use service', async () => {
    const service = getEntityService();
    // Use service...
  });
});
```

## Important Notes

### 1. Call Helpers at Describe Level

**✅ Correct:**
```typescript
describe('MyTests', () => {
  const { getDb } = useTestDatabase(); // Called at describe level

  it('should work', () => {
    const db = getDb(); // Access in test
    // ...
  });
});
```

**❌ Incorrect:**
```typescript
describe('MyTests', () => {
  it('should work', () => {
    const { getDb } = useTestDatabase(); // Called inside test - won't work!
    // ...
  });
});
```

### 2. Unmock better-sqlite3 for Database Tests

Database tests need real better-sqlite3, not mocks:

```typescript
import { vi, describe, it, expect } from 'vitest';
vi.unmock('better-sqlite3'); // BEFORE other imports

import { useTestDatabase } from '../helpers/test-lifecycle';
```

### 3. Cleanup Order

Cleanup runs in reverse order (LIFO):
- Last registered = first cleaned
- Mirrors setup order (database last in = first out)

### 4. Getter Functions

Always use getter functions, never cache instances:

**✅ Correct:**
```typescript
it('should work', () => {
  const db = getDb(); // Get fresh reference in each test
});
```

**❌ Incorrect:**
```typescript
const db = getDb(); // Don't call at module level

it('should work', () => {
  db.instance.prepare(...); // Will fail
});
```

## Common Patterns

### Database with Seed Data

```typescript
describe('With Seed Data', () => {
  const { getDb } = useTestDatabase({
    seed: (db) => {
      db.prepare('INSERT INTO entities...').run(...);
    }
  });

  it('should have seed data', () => {
    expect(getDb().getStats().entities).toBe(1);
  });
});
```

### Custom Schema

```typescript
const { getDb } = useTestDatabase({
  schema: (db) => {
    db.exec(`CREATE TABLE custom_table (...)`);
  }
});
```

### Skip Specific Services

```typescript
const { getServices } = useIntegrationTestSetup({
  skipServices: ['intelligence']
});
```

### Performance Assertions

```typescript
const timer = useTestTimer();

it('should be fast', () => {
  timer.start();
  performOperation();
  timer.assertWithin(50); // max 50ms
});
```

## Migration from Old Patterns

### Before (Boilerplate)

```typescript
let db: Database;
let entityService: EntityServiceFacade;

beforeEach(async () => {
  db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  // ... schema setup
  entityService = createEntityServiceFacade(db);
});

afterEach(() => {
  db?.close();
});

it('should work', async () => {
  await entityService.createEntity({...});
});
```

### After (With Helpers)

```typescript
const { getServices } = useIntegrationTestSetup();

it('should work', async () => {
  const { entityService } = getServices();
  await entityService.createEntity({...});
});
```

## Testing the Helpers

See `tests/unit/helpers/test-lifecycle-minimal.test.ts` for working examples.

## API Reference

See type definitions in `tests/helpers/test-lifecycle.ts` for complete API documentation with JSDoc.
