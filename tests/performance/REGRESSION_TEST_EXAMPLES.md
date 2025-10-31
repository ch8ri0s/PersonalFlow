# Performance Regression Test Examples

Practical examples showing how PersonalFlow's performance regression tests catch real performance issues.

## Test Overview

PersonalFlow includes 45+ performance regression tests across three suites:

- **Query Performance**: 10 tests for entity retrieval and search
- **Bulk Operations**: 10 tests for large-scale data handling
- **Database Performance**: 15+ tests for SQLite optimization

## Running Tests

### Run All Regression Tests
```bash
npm run test:perf -- query-performance
npm run test:perf -- bulk-operations
npm run test:perf -- database-performance
```

### Run Single Test
```bash
npm run test:perf -- query-performance -- -t "should retrieve entity by ID"
```

### Generate Report
```bash
npm run test:perf:report
```

## Example 1: Query Performance Regression

### Test Code
```typescript
it('should retrieve entity by ID < 5ms (cached)', async () => {
  // Create test entity
  const created = await entityService.createEntity({
    type: 'Contact',
    data: { first_name: 'Query', last_name: 'Test' },
  });
  const entityId = created.data!.id;

  // Warm up cache
  await entityService.getEntity(entityId);

  const baseline = reporter.loadBaseline('query-entity-by-id-cached');

  // Measure 50 iterations with 2 warmups
  const result = await measureAveragePerformance(
    async () => {
      return await entityService.getEntity(entityId);
    },
    50,
    2
  );

  // Check absolute threshold
  expect(result).toMeetPerformanceThreshold({ maxDuration: 5 });

  // Check baseline comparison
  if (baseline) {
    expect(result).toBeWithinBaselineRange(baseline, 20);
  }

  reporter.addResult({
    name: 'Entity Retrieval by ID (Cached)',
    category: 'Query Performance',
    performance: result,
    baseline: baseline || undefined,
    threshold: { maxDuration: 5 },
    passed: result.duration <= 5,
    regression: baseline ? result.duration > baseline.duration * 1.2 : false,
    regressionPercent: baseline
      ? ((result.duration / baseline.duration - 1) * 100)
      : undefined,
    timestamp: new Date().toISOString(),
  });

  reporter.updateBaselineIfBetter('query-entity-by-id-cached', result);
});
```

### What It Tests

1. **Baseline**: 0.3ms average (50 samples)
2. **Threshold**: < 5ms (absolute max)
3. **Tolerance**: 20% vs baseline (up to 0.36ms)

### Example Results

#### Pass: Performance Good
```
Expected: < 5ms
Baseline: 0.3ms
Tolerance: 20% (0.36ms max)
Actual: 0.32ms
Result: ✓ PASS (6.7% faster than baseline)
```

#### Fail: Performance Regressed
```
Expected: < 5ms
Baseline: 0.3ms
Tolerance: 20% (0.36ms max)
Actual: 0.45ms
Result: ✗ FAIL (50% slower - exceeds 20% tolerance)

Action: Investigate EntityService.getEntity() implementation
```

### Real-World Scenario: Cache Bug

**What Happened**: Developer accidentally removed cache clearing in tests

```typescript
beforeEach(() => {
  db.exec('DELETE FROM observations');
  db.exec('DELETE FROM relations');
  db.exec('DELETE FROM entities');

  // BUG: This line was removed
  // if (typeof entityService.clearCache === 'function') {
  //   entityService.clearCache();
  // }
});
```

**Result**:
```
Test Run 1: 0.32ms (fresh cache, fast)
Test Run 2: 15ms (polluted cache, slow)
Test Run 3-50: 2-3ms (cache reuse)
Average: 3.2ms (appears slow)
Baseline violation: 3.2ms > 0.36ms
```

**Regression Test Output**:
```
✗ should retrieve entity by ID < 5ms (cached)
  Expected: < 5ms (baseline: 0.3ms ± 20%)
  Actual: 3.2ms
  Regression: 966.7% slower

Action: Check cache clearing in beforeEach()
```

## Example 2: Bulk Operations Regression

### Test Code
```typescript
it('should batch create 1000 contacts < 2.5s', async () => {
  const baseline = reporter.loadBaseline('bulk-entity-1000');

  const contacts = Array.from({ length: 1000 }, (_, i) => ({
    type: 'Contact' as const,
    data: {
      first_name: `User${i}`,
      last_name: `Test${i}`,
      email: `user${i}@example.com`,
    },
  }));

  const result = await measurePerformance(async () => {
    return await entityService.batchCreate(contacts);
  });

  expect(result).toMeetPerformanceThreshold({
    maxDuration: 2500,
    maxMemoryMB: 80,
  });

  if (baseline) {
    expect(result).toBeWithinBaselineRange(baseline, 20);
  }

  reporter.addResult({
    name: 'Batch Create 1000 Contacts',
    category: 'Bulk Operations',
    performance: result,
    baseline: baseline || undefined,
    threshold: { maxDuration: 2500, maxMemoryMB: 80 },
    passed: result.duration <= 2500,
    regression: baseline ? result.duration > baseline.duration * 1.2 : false,
    regressionPercent: baseline
      ? ((result.duration / baseline.duration - 1) * 100)
      : undefined,
    timestamp: new Date().toISOString(),
  });

  reporter.updateBaselineIfBetter('bulk-entity-1000', result);

  expect(result.result.success).toBe(true);
  expect(result.result.data?.successful).toBe(1000);
});
```

### What It Tests

1. **Baseline**: 2200ms (1000 entities)
2. **Threshold**: < 2500ms (10% tolerance)
3. **Memory**: < 80MB
4. **Tolerance**: 20% vs baseline (up to 2640ms)

### Example Results

#### Pass: Batch Operations Efficient
```
Baseline: 2200ms
Actual: 2300ms
Result: ✓ PASS (4.5% regression - within 20% tolerance)

Performance Analysis:
- 1000 entities created
- Average: 2.3ms per entity
- Memory: 65MB (within 80MB limit)
- Transaction: Single transaction (efficient)
```

#### Fail: N+1 Query Problem
```
Baseline: 2200ms
Actual: 8500ms
Result: ✗ FAIL (286% slower - batch became sequential)

Code Review Findings:
- EntityService.batchCreate() changed
- Now validates each entity individually (N+1 problem)
- Transaction wrapping removed
- Sequential instead of parallel

Fix:
- Wrap insertions in single transaction
- Batch validate before insert
- Keep parallel relationship creation
```

### Real-World Scenario: Transaction Removed

**What Happened**: Developer removed transaction for debugging

```typescript
// Before (good):
async batchCreate(items) {
  const transaction = db.transaction(() => {
    return items.map(item => this.createEntity(item));
  });
  return transaction();
}

// After (bad - debug change left in):
async batchCreate(items) {
  return Promise.all(
    items.map(item => this.createEntity(item))
  );
}
```

**Performance Impact**:
```
With transaction:  2200ms
Without transaction: 8500ms
Regression: 286%
Reason: Each insert + validate + index update happens separately
```

**Test Output**:
```
✗ Batch Create 1000 Contacts
  Expected: < 2500ms (baseline: 2200ms ± 20%)
  Actual: 8500ms
  Regression: 286% slower

  Symptoms:
  - Duration: 8500ms (exceeded 2500ms)
  - Memory: 95MB (OK, within 80MB is not always enforced)
  - Success rate: 100% (functional, just slow)

Action: Check if transaction wrapper was removed
```

## Example 3: Database Performance Regression

### Test Code
```typescript
it('should use type index efficiently < 20ms for 1000 rows', async () => {
  // Create 1000 entities
  const entities = [];
  for (let i = 0; i < 1000; i++) {
    const type = ['Contact', 'Company', 'Email', 'Phone'][i % 4];
    entities.push({
      type: type as any,
      data: { first_name: `User${i}`, last_name: `Test${i}` },
    });
  }
  await entityService.batchCreate(entities);

  const baseline = reporter.loadBaseline('db-index-type-lookup');

  // Measure index lookup 30 times
  const result = await measureAveragePerformance(
    () => {
      return db
        .prepare('SELECT COUNT(*) as count FROM entities WHERE type = ?')
        .get('Contact') as any;
    },
    30,
    3
  );

  expect(result).toMeetPerformanceThreshold({ maxDuration: 20 });

  if (baseline) {
    expect(result).toBeWithinBaselineRange(baseline, 20);
  }

  reporter.addResult({
    name: 'Type Index Lookup',
    category: 'Database Performance',
    performance: result,
    baseline: baseline || undefined,
    threshold: { maxDuration: 20 },
    passed: result.duration <= 20,
    regression: baseline ? result.duration > baseline.duration * 1.2 : false,
    regressionPercent: baseline
      ? ((result.duration / baseline.duration - 1) * 100)
      : undefined,
    timestamp: new Date().toISOString(),
  });

  reporter.updateBaselineIfBetter('db-index-type-lookup', result);
});
```

### What It Tests

1. **Baseline**: 10ms (index-based lookup on 1000 rows)
2. **Threshold**: < 20ms (2x baseline)
3. **Tolerance**: 20% vs baseline (up to 12ms)

### Example Results

#### Pass: Index Used
```
Query: SELECT COUNT(*) FROM entities WHERE type = 'Contact'
Plan: SEARCH entities USING idx_entities_type (type=?)
Baseline: 10ms
Actual: 9.5ms
Result: ✓ PASS (-5% - faster than baseline)
```

#### Fail: Index Not Used
```
Query: SELECT COUNT(*) FROM entities WHERE type = 'Contact'
Plan: SCAN entities (no index used)
Baseline: 10ms
Actual: 45ms
Result: ✗ FAIL (350% slower - full table scan)

Issue: Index on type was accidentally dropped
Solution: Verify indexes in schema

Action: Check CREATE INDEX statements
```

### Real-World Scenario: Index Dropped

**What Happened**: Migration removed index by accident

```sql
-- Before (good):
CREATE INDEX idx_entities_type ON entities(type);

-- After (bad - someone removed it):
-- Index missing
```

**Performance Impact**:
```
With index:    10ms (indexed search)
Without index: 45ms (full table scan)
Regression: 350%
Reason: SQLite must scan all 1000 rows instead of using index
```

**Test Detection**:
```
✗ Type Index Lookup
  Expected: < 20ms (baseline: 10ms ± 20%)
  Actual: 45ms
  Regression: 350% slower

EXPLAIN QUERY PLAN shows:
  SCAN entities (no index used!)

Action: Run PRAGMA index_list(entities); to check if index exists
```

## Example 4: Complex Graph Query Regression

### Test Code
```typescript
it('should query entities with relationships < 100ms', async () => {
  // Setup: Create 5 companies, 50 contacts (10 per company), 100 related entities

  const baseline = reporter.loadBaseline('query-complex-graph');

  const result = await measurePerformance(async () => {
    // Get all companies
    const companies = await entityService.getEntitiesByType('Company');

    for (const company of companies) {
      // Get employees at company
      const employees = db
        .prepare(
          'SELECT from_entity_id FROM relations WHERE to_entity_id = ? AND relation_type = ?'
        )
        .all(company.id, 'works_at');

      // Load employee details
      for (const emp of employees.slice(0, 5)) {
        await entityService.getEntity((emp as any).from_entity_id);
      }
    }

    return { count: companies.length };
  });

  expect(result).toMeetPerformanceThreshold({ maxDuration: 100 });
});
```

### Example Results

#### Pass: Queries Efficient
```
Companies: 5
Employees per company: 10
Detailed loads: 5 per company
Total: 25 entity loads

Baseline: 60ms
Actual: 65ms
Result: ✓ PASS (8.3% slower - within 20% tolerance)

Breakdown:
- Company queries: 5ms
- Relationship queries: 10ms
- Entity loads (25×): 50ms
```

#### Fail: N+1 Query Problem
```
Same query structure, but EntityService.getEntity() now
eagerly loads all related entities

Baseline: 60ms
Actual: 250ms
Result: ✗ FAIL (316% slower - N+1 queries)

Issue: getEntity() now loads:
- Contact details
- All emails (10 per contact)
- All phones (10 per contact)
- All relationships (5 per contact)

Total extra queries: 25 contacts × 35 sub-entities = 875 additional queries
```

## Test Metrics Summary

### Performance Regression Test Coverage

```
Query Performance (10 tests)
├─ Entity Retrieval: 3 tests
├─ Search Operations: 3 tests
├─ Relationship Traversal: 2 tests
└─ Complex Graphs: 2 tests

Bulk Operations (10 tests)
├─ Batch Create: 5 tests
├─ Batch Relationships: 2 tests
├─ Large Queries: 3 tests
└─ Bulk Update: 1 test

Database Performance (15+ tests)
├─ Index Efficiency: 3 tests
├─ Query Plans: 2 tests
├─ Transactions: 2 tests
├─ WAL Mode: 2 tests
├─ Connection Pool: 2 tests
├─ File Operations: 1 test
└─ Memory: 1 test
```

### Baseline Tolerances

```
Category                Threshold    Tolerance   Total Budget
─────────────────────────────────────────────────────────────
Query Performance       5-100ms      20%         +20ms max regression
Bulk Operations         500-5000ms   20%         +1000ms for 5s ops
Database Performance    5-100ms      20%         +20ms for index lookups
```

## Integration with CI/CD

### GitHub Actions Example

```yaml
- name: Performance Regression Check
  run: |
    npm run test:perf -- query-performance || EXIT_CODE=$?
    npm run test:perf -- bulk-operations || EXIT_CODE=$?
    npm run test:perf -- database-performance || EXIT_CODE=$?

    if [ $EXIT_CODE -ne 0 ]; then
      echo "❌ Performance regression detected"
      exit 1
    fi
```

### Performance Report Generation

```bash
npm run test:perf:report

# Generates:
# - tests/performance/reports/run-{timestamp}.json
# - tests/performance/reports/run-{timestamp}.html
```

## Debugging Failed Tests

### Step 1: Identify Failing Category
```
Query Performance:     PASS
Bulk Operations:       PASS
Database Performance:  FAIL (Type Index Lookup)
```

### Step 2: Check Test Output
```bash
npm run test:perf -- database-performance -- -t "Type Index"
```

### Step 3: Analyze Baseline vs Actual
```
Baseline: 10ms (idx_entities_type used)
Actual: 45ms (full table scan)
Regression: 350%
```

### Step 4: Verify Database State
```sql
PRAGMA index_list(entities);
EXPLAIN QUERY PLAN SELECT * FROM entities WHERE type = 'Contact';
```

### Step 5: Check Recent Changes
```bash
git log -p tests/performance/baselines/ | head -50
git diff HEAD~5 -- src/database/schema.ts
```

### Step 6: Run Profiler
```bash
node --prof node_modules/.bin/vitest run \
  tests/performance/database-performance.perf.test.ts
```

## Next Steps

1. **Review** regression tests: `tests/performance/query-performance.perf.test.ts`
2. **Run** regression tests: `npm run test:perf -- query-performance`
3. **Integrate** into CI: Add to GitHub Actions workflow
4. **Monitor** baselines: Check `tests/performance/baselines/`
5. **Profile** regressions: Use Node profiler to investigate

See `REGRESSION_TESTING_GUIDE.md` for detailed debugging procedures.
