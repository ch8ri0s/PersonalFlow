# Testing Strategy

## Overview

PersonalFlow CRM uses comprehensive testing with real SQLite databases for Knowledge Graph validation. Our testing strategy emphasizes performance optimization validation, cache behavior testing, and real database integration to ensure the Knowledge Graph architecture functions correctly under production conditions.

## Test Architecture

### Unit Tests (Fast, Mocked)
- **Location**: `tests/unit/services/kg/`
- **Purpose**: Test business logic with mocked dependencies
- **Patterns**: Cache behavior, validation, error handling
- **Execution Time**: <5s total
- **Coverage Target**: 60%+ overall, 63%+ for EntityService

### Integration Tests (Real Database)
- **Location**: `tests/integration/kg/`
- **Purpose**: Test complete stack with real SQLite
- **Database**: `:memory:` for speed and isolation
- **Why Real DB**: SQLite is core architecture, must validate actual SQL
- **Execution Time**: <30s total
- **Coverage Focus**: End-to-end workflows, performance validation

## Testing Knowledge Graph Performance Optimizations

### LRU Cache Testing

EntityService uses LRU cache (1000 entities, 60s TTL). Test via `getCacheStats()` API:

```typescript
it('should demonstrate cache hits', async () => {
  const entity = await entityService.createEntity({
    type: 'Contact',
    data: { first_name: 'John', last_name: 'Doe' }
  });

  // First get - cache miss
  await entityService.getEntity(entity.id);
  const stats1 = entityService.getCacheStats();
  expect(stats1.misses).toBe(1);
  expect(stats1.hits).toBe(0);

  // Second get - cache hit
  await entityService.getEntity(entity.id);
  const stats2 = entityService.getCacheStats();
  expect(stats2.hits).toBe(1);
  expect(stats2.hitRate).toBeGreaterThan(0);
});
```

### Prepared Statement Caching

Test prepared statement reuse for performance:

```typescript
it('should reuse prepared statements', async () => {
  const spy = vi.spyOn(mockDatabase, 'prepare');

  // Multiple creates should reuse same prepared statement
  await entityService.createEntity({ type: 'Contact', data: {...} });
  await entityService.createEntity({ type: 'Contact', data: {...} });

  // Verify prepare called once (cached)
  expect(spy).toHaveBeenCalledTimes(1);
});
```

### Batch Operations Testing

Test atomic batch operations with real transactions:

```typescript
it('should batch create 100 entities', async () => {
  const entities = Array.from({length: 100}, (_, i) => ({
    type: 'Contact',
    data: { first_name: `User${i}` }
  }));

  const startTime = Date.now();
  const result = await entityService.batchCreate(entities);
  const duration = Date.now() - startTime;

  expect(result.success).toBe(true);
  expect(result.data!.length).toBe(100);
  expect(duration).toBeLessThan(5000); // 5s threshold
});
```

### Relationship Performance Testing

Test Knowledge Graph traversal with real recursive CTEs:

```typescript
it('should traverse 10-level hierarchy', async () => {
  // Create hierarchy: root -> level1 -> level2 -> ... -> level10
  let parentId = rootEntity.id;
  for (let i = 1; i <= 10; i++) {
    const child = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: `Level${i}` }
    });

    await relationshipService.createRelation(
      parentId,
      child.id,
      'parent_of'
    );

    parentId = child.id;
  }

  const startTime = Date.now();
  const network = await relationshipService.getNetworkGraph(rootEntity.id, {
    maxDepth: 10,
    relationTypes: ['parent_of']
  });
  const duration = Date.now() - startTime;

  expect(network.depth).toBe(10);
  expect(duration).toBeLessThan(2000); // 2s threshold
});
```

## Integration Test Setup

All integration tests use real SQLite `:memory:` databases:

```typescript
import { Database } from 'better-sqlite3';
import { EntityService } from '../../../src/services/kg/EntityService';

describe('EntityService Integration Tests', () => {
  let db: Database;
  let dbService: DatabaseService;
  let entityService: EntityService;

  beforeEach(async () => {
    // Create real SQLite database in memory
    db = new Database(':memory:');

    // CRITICAL: Enable foreign keys
    db.pragma('foreign_keys = ON');

    // Apply Knowledge Graph schema
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT NOT NULL,
        confidence REAL DEFAULT 1.0,
        embedding BLOB,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT,
        confidence REAL DEFAULT 1.0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );
    `);

    // Initialize services
    dbService = new DatabaseService({ database: db });
    entityService = new EntityService(dbService);
    await entityService.initialize();
  });

  afterEach(() => {
    db.close(); // Cleanup
  });

  // Tests...
});
```

## Running Tests

```bash
# All tests
npm test

# Unit tests only (fast)
npm test tests/unit/services/kg/

# Integration tests only (real DB)
npm test tests/integration/kg/

# Specific optimization tests
npm test tests/unit/services/kg/EntityService.test.ts -- -t "LRU Cache"
npm test tests/integration/kg/batch-operations.test.ts

# With coverage
npm run test:coverage

# Watch mode for development
npm test -- --watch
```

## Test Coverage Goals

- **EntityService**: 63%+ (cache, batch, CRUD operations)
- **RelationshipService**: 55%+ (graph traversal, caching)
- **SearchService**: 47%+ (FTS, semantic search)
- **Overall Knowledge Graph**: 60%+ maintained

## Architectural Patterns

### Synchronous Transactions (Critical)

better-sqlite3 transactions are synchronous. Never use async/await inside:

```typescript
// ❌ WRONG - async inside transaction
db.transaction(async () => {
  await someAsyncOp(); // Transaction exits immediately!
})();

// ✅ CORRECT - validate first, then sync transaction
const validated = await Promise.all(items.map(validate));
const result = db.transaction(() => {
  for (const item of validated) {
    syncInsert(item); // All sync operations
  }
})();
```

### Cache Statistics (Not Entity Metadata)

Test cache behavior via `getCacheStats()`, not entity metadata:

```typescript
// ❌ WRONG - entity metadata doesn't exist
expect(entity.metadata.source).toBe('cache');

// ✅ CORRECT - use cache statistics API
const stats = entityService.getCacheStats();
expect(stats.hits).toBe(1);
expect(stats.misses).toBe(0);
expect(stats.size).toBe(1);
expect(stats.hitRate).toBeGreaterThan(0);
```

### Real Database Testing

Always use real SQLite for integration tests:

```typescript
// ✅ CORRECT - real database with proper setup
const db = new Database(':memory:');
db.pragma('foreign_keys = ON');
db.exec(KNOWLEDGE_GRAPH_SCHEMA);

// ❌ WRONG - mocking database in integration tests
const db = { exec: vi.fn(), prepare: vi.fn() };
```

## Performance Benchmarks

Integration tests include performance thresholds:

```typescript
it('should meet performance thresholds', async () => {
  const startTime = Date.now();

  // Batch create 100 entities
  const entities = Array.from({length: 100}, (_, i) => ({
    type: 'Contact',
    data: { first_name: `User${i}` }
  }));

  const result = await entityService.batchCreate(entities);
  const duration = Date.now() - startTime;

  // Performance assertions
  expect(result.success).toBe(true);
  expect(result.data!.length).toBe(100);
  expect(duration).toBeLessThan(5000); // 5s threshold

  // Memory usage validation
  const stats = entityService.getCacheStats();
  expect(stats.size).toBeLessThanOrEqual(1000); // Max cache size
});
```

### Performance Thresholds

- **Batch create 100 entities**: < 5s
- **Batch create 500 entities**: < 15s
- **100 relationship creation**: < 10s
- **Recursive CTE (10 levels)**: < 2s
- **Cache hit rate**: > 70% after warmup

Thresholds are generous for CI/CD reliability but document expected performance.

## Common Testing Issues

### Issue 1: Transaction Returns Empty Array

**Cause**: Using async/await inside synchronous transaction.

**Fix**: Validate before transaction, execute synchronously inside:

```typescript
// ❌ Problem
const result = db.transaction(async (items) => {
  for (const item of items) {
    await validateAsync(item); // Breaks transaction!
    insert(item);
  }
})();

// ✅ Solution
const validated = await Promise.all(items.map(validateAsync));
const result = db.transaction((validatedItems) => {
  for (const item of validatedItems) {
    insert(item); // All sync
  }
})(validated);
```

### Issue 2: Foreign Keys Not Enforced

**Cause**: SQLite foreign keys disabled by default.

**Fix**: Enable in test setup:

```typescript
beforeEach(() => {
  db = new Database(':memory:');
  db.pragma('foreign_keys = ON'); // CRITICAL
  // ... rest of setup
});
```

### Issue 3: Cache Not Populating

**Cause**: `createEntity()` not adding to cache.

**Fix**: Ensure cache population in service:

```typescript
async createEntity(type: EntityType, data: any): Promise<ServiceResult<Entity>> {
  const entity = { id: generateId(), type, ...data };
  const result = await this.db.insert('entities', entity);

  if (result.success) {
    // Add to cache after successful creation
    this.entityCache.set(entity.id, entity);
  }

  return result;
}
```

### Issue 4: Memory Leaks in Tests

**Cause**: Not properly cleaning up database connections.

**Fix**: Always close databases in `afterEach`:

```typescript
afterEach(() => {
  if (db && db.open) {
    db.close();
  }
  entityService?.shutdown();
});
```

## Testing Best Practices

1. **Test Real Database Behavior**: Use `:memory:` SQLite for integration tests
2. **Validate Performance**: Include timing assertions for optimization verification
3. **Test Cache Behavior**: Use `getCacheStats()` API for cache validation
4. **Atomic Transactions**: Never use async/await inside better-sqlite3 transactions
5. **Foreign Key Enforcement**: Always enable `foreign_keys = ON` in test databases
6. **Clean State**: Use `beforeEach`/`afterEach` for test isolation
7. **Realistic Data**: Use representative data volumes for performance testing
8. **Error Scenarios**: Test both success and failure paths thoroughly
9. **Memory Management**: Monitor cache size and cleanup resources
10. **Documentation**: Document new testing patterns as they're established

## Test Suite Statistics

- **Total Tests**: 136 (116 unit + 20 integration)
- **Test Code**: 1,072 lines of production test code
- **Coverage**: EntityService 63%, RelationshipService 55%, SearchService 47%
- **Test Files**: 6 files (3 enhanced, 3 new)
- **Performance Tests**: 20 integration tests with real SQLite

## See Also

- [Knowledge Graph Performance Optimizations](/docs/04-specification/testing/kg-optimizations-testing.md)
- [Mock Architecture Patterns](/docs/04-specification/testing/mock-architecture-patterns.md)
- [Service Architecture](/docs/04-specification/01-service-architecture.md)
- [Data Architecture](/docs/04-specification/02-data-architecture-kg.md)
- [Knowledge Graph Overview](/docs/02-epics/00-overview.md)