# Testing Knowledge Graph Performance Optimizations

## Overview

This guide covers testing PersonalFlow's Knowledge Graph performance optimizations including LRU caching, prepared statement caching, and batch operations. The test suite has been significantly enhanced with 136 comprehensive tests covering performance optimization validation.

## Test Suite Statistics

- **Total Tests**: 136 (116 unit + 20 integration)
- **Test Code**: 1,072 lines of production code
- **Coverage**: EntityService 63%, RelationshipService 55%, SearchService 47%
- **Test Files**: 6 files (3 modified, 3 new)
- **Performance Focus**: Real SQLite integration testing with benchmarks

## Test Files Overview

### Unit Tests (tests/unit/services/kg/)
- **EntityService.test.ts** - 109 tests (cache, statements, batch operations)
- **RelationshipService.test.ts** - 5 tests (cache behavior, batch relations)
- **SearchService.test.ts** - 2 tests (prepared statement caching)

### Integration Tests (tests/integration/kg/)
- **entity-service-cache.test.ts** - 6 tests (cache performance with real DB)
- **batch-operations.test.ts** - 7 tests (batch performance validation)
- **relationship-performance.test.ts** - 7 tests (graph traversal performance)

## Key Testing Patterns

### Pattern 1: LRU Cache Testing

Test cache behavior using the `getCacheStats()` API to verify cache hits, misses, and performance:

```typescript
describe('LRU Cache Performance', () => {
  it('should demonstrate cache hit rate improvement', async () => {
    // Create entity - goes to database and cache
    const entity = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: 'John', last_name: 'Doe' }
    });

    // First retrieval - cache miss (recently created)
    await entityService.getEntity(entity.id);
    const stats1 = entityService.getCacheStats();
    expect(stats1.misses).toBe(1);

    // Second retrieval - cache hit
    await entityService.getEntity(entity.id);
    const stats2 = entityService.getCacheStats();
    expect(stats2.hits).toBe(1);
    expect(stats2.hitRate).toBeGreaterThan(0);

    // Cache size should be managed
    expect(stats2.size).toBeLessThanOrEqual(1000); // Max cache size
  });

  it('should handle cache eviction under load', async () => {
    // Create more entities than cache capacity
    const entities = Array.from({length: 1100}, (_, i) => ({
      type: 'Contact',
      data: { first_name: `User${i}` }
    }));

    for (const entityData of entities) {
      await entityService.createEntity(entityData);
    }

    const stats = entityService.getCacheStats();
    expect(stats.size).toBeLessThanOrEqual(1000); // LRU eviction working
  });
});
```

### Pattern 2: Prepared Statement Caching

Validate that database prepared statements are properly cached and reused:

```typescript
describe('Prepared Statement Performance', () => {
  it('should reuse prepared statements for same operation type', async () => {
    const prepareSpy = vi.spyOn(mockDatabase, 'prepare');

    // Multiple entity creations should reuse same prepared statement
    await entityService.createEntity({
      type: 'Contact',
      data: { first_name: 'John' }
    });

    await entityService.createEntity({
      type: 'Contact',
      data: { first_name: 'Jane' }
    });

    // Verify prepare called once, then cached
    expect(prepareSpy).toHaveBeenCalledTimes(1);
    expect(prepareSpy).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO entities')
    );
  });

  it('should cache different statement types separately', async () => {
    const prepareSpy = vi.spyOn(mockDatabase, 'prepare');

    // Different operations should have different cached statements
    await entityService.createEntity({ type: 'Contact', data: {...} });
    await entityService.getEntity('test-id');
    await entityService.updateEntity('test-id', { name: 'Updated' });

    // Should prepare statements for INSERT, SELECT, UPDATE
    expect(prepareSpy).toHaveBeenCalledTimes(3);
  });
});
```

### Pattern 3: Batch Operations Testing

Test atomic batch operations with real transactions and performance validation:

```typescript
describe('Batch Operations Performance', () => {
  it('should handle batch create with transaction atomicity', async () => {
    const entities = Array.from({length: 100}, (_, i) => ({
      type: 'Contact',
      data: {
        first_name: `User${i}`,
        last_name: 'Test',
        email: `user${i}@example.com`
      }
    }));

    const startTime = Date.now();
    const result = await entityService.batchCreate(entities);
    const duration = Date.now() - startTime;

    // Verify success and performance
    expect(result.success).toBe(true);
    expect(result.data!.length).toBe(100);
    expect(result.data!.total).toBe(100);
    expect(result.data!.successful).toBe(100);
    expect(result.data!.failed).toBe(0);
    expect(duration).toBeLessThan(5000); // 5s threshold

    // Verify all entities exist in database
    for (const entity of result.data!.entities) {
      const retrieved = await entityService.getEntity(entity.id);
      expect(retrieved.success).toBe(true);
      expect(retrieved.data).toBeTruthy();
    }
  });

  it('should handle partial failures in batch operations', async () => {
    const entities = [
      { type: 'Contact', data: { first_name: 'Valid' } },
      { type: 'InvalidType', data: { first_name: 'Invalid' } }, // Should fail
      { type: 'Contact', data: { first_name: 'AnotherValid' } }
    ];

    const result = await entityService.batchCreate(entities);

    expect(result.success).toBe(true);
    expect(result.data!.successful).toBe(2);
    expect(result.data!.failed).toBe(1);
    expect(result.data!.errors).toHaveLength(1);
  });
});
```

### Pattern 4: Real Database Integration Testing

Integration tests use real SQLite `:memory:` databases for accurate testing:

```typescript
describe('EntityService Integration Tests', () => {
  let db: Database;
  let dbService: DatabaseService;
  let entityService: EntityService;

  beforeEach(async () => {
    // Create real SQLite database in memory
    db = new Database(':memory:');

    // CRITICAL: Enable foreign keys for referential integrity
    db.pragma('foreign_keys = ON');

    // Apply complete Knowledge Graph schema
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

      CREATE INDEX idx_entities_type ON entities(type);
      CREATE INDEX idx_relations_from ON relations(from_entity_id);
      CREATE INDEX idx_relations_to ON relations(to_entity_id);
    `);

    // Initialize services with real database
    dbService = new DatabaseService({ database: db });
    entityService = new EntityService(dbService);
    await entityService.initialize();
  });

  afterEach(() => {
    // Clean up resources
    if (db && db.open) {
      db.close();
    }
  });

  it('should demonstrate cache performance with real database', async () => {
    // Test with real database operations...
  });
});
```

### Pattern 5: Graph Traversal Performance Testing

Test Knowledge Graph relationship traversal with recursive queries:

```typescript
describe('Relationship Performance', () => {
  it('should efficiently traverse deep hierarchies', async () => {
    // Create 10-level hierarchy
    let parentId = rootEntity.id;
    const hierarchy = [];

    for (let level = 1; level <= 10; level++) {
      const child = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: `Level${level}`,
          hierarchy_level: level
        }
      });

      await relationshipService.createRelation(
        parentId,
        child.id,
        'parent_of',
        { level }
      );

      hierarchy.push(child.id);
      parentId = child.id;
    }

    // Test traversal performance
    const startTime = Date.now();
    const network = await relationshipService.getNetworkGraph(rootEntity.id, {
      maxDepth: 10,
      relationTypes: ['parent_of'],
      includeProperties: true
    });
    const duration = Date.now() - startTime;

    // Verify correct traversal
    expect(network.depth).toBe(10);
    expect(network.nodeCount).toBe(11); // Root + 10 levels
    expect(network.edgeCount).toBe(10);
    expect(duration).toBeLessThan(2000); // 2s threshold for recursive CTE
  });

  it('should handle complex multi-directional graphs', async () => {
    // Create complex graph with multiple relationship types
    const contacts = [];
    for (let i = 0; i < 50; i++) {
      const contact = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: `Contact${i}` }
      });
      contacts.push(contact);
    }

    // Create various relationship types
    for (let i = 0; i < contacts.length - 1; i++) {
      await relationshipService.createRelation(
        contacts[i].id,
        contacts[i + 1].id,
        'knows'
      );

      if (i % 5 === 0) {
        await relationshipService.createRelation(
          contacts[i].id,
          contacts[i + 1].id,
          'works_with'
        );
      }
    }

    const startTime = Date.now();
    const network = await relationshipService.getNetworkGraph(contacts[0].id, {
      maxDepth: 5,
      relationTypes: ['knows', 'works_with']
    });
    const duration = Date.now() - startTime;

    expect(network.nodeCount).toBeGreaterThan(5);
    expect(duration).toBeLessThan(5000); // 5s threshold for complex graphs
  });
});
```

## Architectural Decisions

### Decision: Synchronous Transactions

**Reason**: better-sqlite3 is synchronous; async/await inside transactions breaks execution.

**Pattern**:
```typescript
// ❌ WRONG - async inside sync transaction
const result = db.transaction(async () => {
  await validateAsync(data); // Transaction exits immediately!
  return insertSync(data);
})();

// ✅ CORRECT - validate async, execute sync
const validated = await validateAsync(data);
const result = db.transaction(() => {
  return insertSync(validated); // All sync operations
})();
```

**Testing Implementation**:
```typescript
it('should handle batch operations with proper transaction handling', async () => {
  const entities = [...]; // Large batch

  // All validation happens before transaction
  const validated = await Promise.all(
    entities.map(entity => entityService.validateEntity(entity))
  );

  // Transaction executes synchronously
  const result = await entityService.batchCreate(entities);

  expect(result.success).toBe(true);
  expect(result.data!.successful).toBe(entities.length);
});
```

### Decision: Real Database Integration Tests

**Reason**: SQLite is core architecture; must validate actual SQL execution and constraints.

**Benefits**:
- Validates real queries and foreign key constraints
- Tests actual database performance characteristics
- Catches schema issues and SQL syntax errors
- Measures realistic operation timing

**Testing Pattern**:
```typescript
// ✅ CORRECT - real database testing
describe('Real Database Integration', () => {
  let db: Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    applySchema(db);
  });

  afterEach(() => {
    db.close();
  });

  it('should enforce foreign key constraints', async () => {
    // This test only works with real database
    expect(async () => {
      await relationshipService.createRelation(
        'nonexistent-from',
        'nonexistent-to',
        'knows'
      );
    }).rejects.toThrow('FOREIGN KEY constraint failed');
  });
});
```

### Decision: Cache Statistics API

**Reason**: Entity interface should not include operational metadata; testing should use dedicated APIs.

**Pattern**:
```typescript
// ❌ WRONG - testing cache via entity metadata
expect(entity.metadata.source).toBe('cache');

// ✅ CORRECT - use dedicated cache statistics API
const stats = entityService.getCacheStats();
expect(stats.hits).toBe(1);
expect(stats.misses).toBe(0);
expect(stats.hitRate).toBeGreaterThan(0.5);
```

## Performance Thresholds

Tests include performance benchmarks with realistic thresholds:

```typescript
describe('Performance Benchmarks', () => {
  it('should meet batch operation thresholds', async () => {
    const entities = Array.from({length: 100}, (_, i) => ({
      type: 'Contact',
      data: { first_name: `User${i}` }
    }));

    const startTime = Date.now();
    const result = await entityService.batchCreate(entities);
    const duration = Date.now() - startTime;

    // Performance assertions
    expect(duration).toBeLessThan(5000); // 5s for 100 entities
    expect(result.success).toBe(true);
  });

  it('should meet search performance thresholds', async () => {
    // Create test data
    await createTestEntities(1000);

    const startTime = Date.now();
    const results = await searchService.searchByName('John');
    const duration = Date.now() - startTime;

    expect(duration).toBeLessThan(300); // 300ms search threshold
    expect(results.success).toBe(true);
  });
});
```

### Performance Targets

- **Batch create 100 entities**: < 5s
- **Batch create 500 entities**: < 15s
- **100 relationship creation**: < 10s
- **Recursive CTE (10 levels)**: < 2s
- **Search across 1000 entities**: < 300ms
- **Cache hit rate**: > 70% after warmup

Thresholds are generous for CI/CD reliability but document expected performance characteristics.

## Common Issues and Solutions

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
  const results = [];
  for (const item of validatedItems) {
    results.push(insertSync(item)); // All sync
  }
  return results;
})(validated);
```

### Issue 2: Foreign Keys Not Enforced

**Cause**: SQLite foreign keys disabled by default.

**Fix**: Enable in all test setup:

```typescript
beforeEach(() => {
  db = new Database(':memory:');
  db.pragma('foreign_keys = ON'); // CRITICAL for referential integrity
  applyKnowledgeGraphSchema(db);
});
```

### Issue 3: Cache Not Populating

**Cause**: Service methods not adding entities to cache after creation.

**Fix**: Ensure cache population in service implementation:

```typescript
async createEntity(type: EntityType, data: any): Promise<ServiceResult<Entity>> {
  const entity = {
    id: generateId(),
    type,
    name: extractName(type, data),
    properties: JSON.stringify(data),
    confidence: 1.0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  const result = await this.db.insert('entities', entity);

  if (result.success) {
    // CRITICAL: Add to cache after successful creation
    this.entityCache.set(entity.id, entity);
  }

  return result;
}
```

### Issue 4: Memory Leaks in Tests

**Cause**: Not properly cleaning up database connections and service resources.

**Fix**: Always cleanup in `afterEach`:

```typescript
afterEach(async () => {
  // Shutdown services
  if (entityService) {
    await entityService.shutdown();
  }

  // Close database connections
  if (db && db.open) {
    db.close();
  }

  // Clear caches
  entityService?.clearCache();
});
```

## Code Review Insights

The test suite received comprehensive code review with the following improvements:

### Critical Issues Addressed

1. **Transaction Handling**: Fixed async/await usage in synchronous transactions
2. **Cache Testing**: Implemented proper cache statistics validation
3. **Foreign Key Enforcement**: Enabled foreign keys in all integration tests

### Major Improvements

1. **Performance Benchmarks**: Added realistic performance thresholds
2. **Error Handling**: Comprehensive error scenario testing
3. **Resource Cleanup**: Proper database and service cleanup
4. **Real Database Testing**: Integration tests use actual SQLite

### Testing Best Practices Established

1. **Comprehensive Coverage**: 136 tests covering all optimization aspects
2. **Performance Validation**: Real timing assertions with reasonable thresholds
3. **Cache Behavior Testing**: Dedicated cache statistics API usage
4. **Transaction Safety**: Proper synchronous transaction patterns
5. **Resource Management**: Clean setup and teardown procedures

## Usage Examples

### Running Specific Test Suites

```bash
# Run all Knowledge Graph tests
npm test tests/unit/services/kg/ tests/integration/kg/

# Run cache-specific tests
npm test -- -t "cache"

# Run performance tests only
npm test tests/integration/kg/

# Run with coverage reporting
npm run test:coverage -- tests/unit/services/kg/

# Watch mode for development
npm test -- --watch tests/unit/services/kg/EntityService.test.ts
```

### Testing Custom Cache Scenarios

```typescript
describe('Custom Cache Scenarios', () => {
  it('should handle cache warming', async () => {
    // Create initial entities
    const entities = await createTestEntities(50);

    // Warm cache by accessing entities
    for (const entity of entities) {
      await entityService.getEntity(entity.id);
    }

    const stats = entityService.getCacheStats();
    expect(stats.size).toBe(50);
    expect(stats.hitRate).toBe(0); // No hits yet on first access

    // Access again to test hit rate
    for (const entity of entities.slice(0, 10)) {
      await entityService.getEntity(entity.id);
    }

    const newStats = entityService.getCacheStats();
    expect(newStats.hits).toBe(10);
    expect(newStats.hitRate).toBeGreaterThan(0);
  });
});
```

## See Also

- [Testing Strategy](/docs/04-specification/testing/testing-strategy.md)
- [Mock Architecture Patterns](/docs/04-specification/testing/mock-architecture-patterns.md)
- [Service Architecture](/docs/04-specification/01-service-architecture.md)
- [Data Architecture - Knowledge Graph](/docs/04-specification/02-data-architecture-kg.md)
- [Knowledge Graph Overview](/docs/02-epics/00-overview.md)