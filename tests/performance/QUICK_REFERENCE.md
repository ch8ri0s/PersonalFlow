# Performance Regression Testing - Quick Reference

Fast lookup guide for running and interpreting performance regression tests.

## Run Tests

```bash
# All regression tests
npm run test:perf

# Specific suite
npm run test:perf -- query-performance
npm run test:perf -- bulk-operations
npm run test:perf -- database-performance

# Specific test
npm run test:perf -- query-performance -- -t "Entity Retrieval"

# Generate report
npm run test:perf:report

# Update baselines (after optimization)
npm run test:perf:baseline
```

## Test Suites Overview

| Suite | Tests | Coverage | Time |
|-------|-------|----------|------|
| Query Performance | 10 | Entity retrieval, search, relationships | ~10s |
| Bulk Operations | 10 | Batch create, pagination, updates | ~25s |
| Database | 15+ | Index, transactions, WAL, memory | ~20s |

## Performance Thresholds Quick Guide

| Operation | Max Duration | Tolerance | Sample Size |
|-----------|--------------|-----------|-------------|
| Entity retrieval (cached) | 5ms | 20% | 50 |
| Entity retrieval (uncached) | 5ms | 20% | 20 |
| Search by name/email | 50ms | 20% | 20 |
| Relationship traversal | 20ms | 20% | 20 |
| Complex graph query | 100ms | 20% | 5 |
| Batch 500 entities | 1500ms | 20% | 1 |
| Batch 1000 entities | 2500ms | 20% | 1 |
| Batch 2000 entities | 5000ms | 20% | 1 |
| Query 1000 entities | 500ms | 20% | 3 |
| Bulk update 100 | 1000ms | 20% | 1 |
| Index lookup | 20ms | 20% | 30 |

## Failure Patterns & Quick Fixes

### Query Performance Fails

**Symptom**: `Entity Retrieval (Cached)` regression 50%+

**Likely Cause**:
- Cache not clearing in beforeEach()
- EntityService.getEntity() implementation changed
- New query in entity retrieval loop

**Quick Fix**:
```typescript
// Check beforeEach() has:
if (typeof entityService.clearCache === 'function') {
  entityService.clearCache();
}

// Check EntityService.getEntity() for:
// - No new queries added
// - Cache is being used
// - No new loops
```

### Bulk Operations Fails

**Symptom**: `Batch Create 1000` slower 300%+

**Likely Cause**:
- Transaction removed
- Sequential instead of parallel
- N+1 query problem in batch loop

**Quick Fix**:
```bash
# Check git diff
git diff HEAD -- src/services/kg/EntityService.ts

# Look for:
# - Missing db.transaction()
# - Removed Promise.all()
# - New .forEach() inside .map()
```

### Database Performance Fails

**Symptom**: `Type Index Lookup` 350%+ slower

**Likely Cause**:
- Index was dropped
- Query changed and doesn't use index
- WAL mode disabled

**Quick Fix**:
```bash
# Verify indexes exist
sqlite3 :memory: "PRAGMA index_list(entities);"

# Check query plan
sqlite3 :memory: "EXPLAIN QUERY PLAN SELECT * FROM entities WHERE type = 'Contact';"

# Verify WAL mode
sqlite3 :memory: "PRAGMA journal_mode;"
```

## Debugging Steps

### 1. Identify Failing Test
```bash
npm run test:perf -- database-performance 2>&1 | grep "✗"
```

### 2. Run Failing Test in Isolation
```bash
npm run test:perf -- database-performance -- -t "Type Index"
```

### 3. Check Baseline vs Actual
```bash
# Review test output:
# Expected: < 20ms (baseline: 10ms ± 20%)
# Actual: 45ms
# Regression: 350%
```

### 4. Profile Code
```bash
node --prof node_modules/.bin/vitest run \
  tests/performance/database-performance.perf.test.ts
```

### 5. Review Changes
```bash
git log -p HEAD~5 -- src/services/kg/ | head -100
git diff -- src/database/schema.ts
```

## Understanding Results

### Performance Report Example

```
✓ Query Regression Tests (10 tests)
  ✓ Entity Retrieval (Cached): 0.32ms (baseline: 0.3ms, +6.7%)
  ✓ Entity Retrieval (Uncached): 2.8ms (baseline: 3.0ms, -6.7%)
  ✓ Search by Name: 28.5ms (baseline: 25.0ms, +14%)
  ✗ Search by Email: 52.0ms (baseline: 20.0ms, +160%) [REGRESSION]

✓ Bulk Operations Tests (10 tests)
  ✓ Batch Create 1000: 2280ms (2200ms baseline, +3.6%)
  ✗ Batch Create 500: 1800ms (1200ms baseline, +50%) [REGRESSION]

✗ Database Tests (15 tests)
  ✓ Type Index: 9.8ms
  ✗ Composite Index: 22.0ms (8.0ms baseline, +175%) [REGRESSION]
  ✗ WAL Checkpoint: 105ms (30ms baseline, +250%) [REGRESSION]

Summary:
  Total: 35 tests
  Passed: 32
  Failed: 3
  Regressions: 3
```

### Interpreting Numbers

```
Baseline: 25.0ms
Actual: 28.5ms
Regression %: +14%

Status: PASS (within 20% tolerance)
Reason: 14% < 20% = acceptable variance
```

```
Baseline: 20.0ms
Actual: 52.0ms
Regression %: +160%

Status: FAIL (exceeds 20% tolerance)
Reason: 160% > 20% = performance regression
Action: Investigate code changes
```

## Common Regression Causes

| Category | Common Cause | Test | Fix |
|----------|--------------|------|-----|
| Query | Cache not clearing | Entity Retrieval | Add clearCache() in beforeEach() |
| Query | N+1 queries | Search by Name | Remove loop from query |
| Query | Missing index | Index Lookup | Verify CREATE INDEX exists |
| Bulk | No transaction | Batch Create | Wrap in db.transaction() |
| Bulk | Sequential ops | Batch Relations | Use Promise.all() |
| DB | Index dropped | Type Index | Run CREATE INDEX |
| DB | WAL disabled | WAL Checkpoint | Set journal_mode = WAL |
| DB | Query changed | Query Plan | Use EXPLAIN QUERY PLAN |

## Baseline Management

### When to Update
```bash
# After intentional optimization
npm run test:perf:baseline

# Review changes
git diff tests/performance/baselines/

# Commit
git commit -m "perf: optimize entity retrieval (10% faster)"
```

### Never Update Baselines For:
- Flaky tests
- Regressions (fix first)
- Without understanding the change
- On different hardware

## CI Integration

### Check Status
```bash
# In PR
git log --oneline | grep "performance regression"

# On main
npm run test:perf 2>&1 | grep -E "(✓|✗)"
```

### Block PR If Regression
```yaml
- name: Performance Gate
  run: |
    npm run test:perf || exit 1
    # OR: grep -q "✗" && exit 1
```

## Memory Thresholds

| Test | Max Memory | Typical |
|------|-----------|---------|
| Query (50 iterations) | 5MB | 1-2MB |
| Batch 100 | 20MB | 5-10MB |
| Batch 1000 | 80MB | 60-75MB |
| Batch 2000 | 120MB | 95-110MB |
| Database tests | 30MB | 5-15MB |

## File Locations

- **Tests**: `/tests/performance/*.perf.test.ts`
- **Baselines**: `/tests/performance/baselines/performance-baseline.json`
- **Reports**: `/tests/performance/reports/` (generated)
- **Documentation**: `/tests/performance/README.md`
- **Guide**: `/tests/performance/REGRESSION_TESTING_GUIDE.md`
- **Examples**: `/tests/performance/REGRESSION_TEST_EXAMPLES.md`
- **Utils**: `/tests/performance/utils/`

## Key Commands

```bash
# Run all tests
npm run test:perf

# Run category
npm run test:perf -- query-performance

# Generate report
npm run test:perf:report

# Update baselines
npm run test:perf:baseline

# Single test
npm run test:perf -- query-performance -- -t "Retrieval"

# Verbose output
npm run test:perf -- --reporter=verbose

# Watch mode
npm run test:perf -- --watch
```

## Performance Budgets

Expected per-test completion times:

```
Query Performance:     10-15 seconds
Bulk Operations:       20-30 seconds
Database Performance:  15-20 seconds
─────────────────────────────────────
Total:                 45-65 seconds
```

## When Tests Pass ✓

- All 35+ tests pass
- No regressions detected
- Baselines are current
- Memory usage acceptable
- Reports generate successfully

## When Tests Fail ✗

1. Read failure message
2. Identify affected category
3. Run single failing test
4. Check `git diff` for recent changes
5. Use debugging table above
6. Profile if needed
7. Fix and re-run

## Questions?

**More Info**:
- Full guide: `REGRESSION_TESTING_GUIDE.md`
- Examples: `REGRESSION_TEST_EXAMPLES.md`
- Main README: `README.md`

**Quick Debugging**:
- Test code: `/tests/performance/query-performance.perf.test.ts`
- Baselines: `baselines/performance-baseline.json`
- Matchers: `utils/performance-matchers.ts`
