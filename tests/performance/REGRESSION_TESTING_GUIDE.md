# Performance Regression Testing Guide

Comprehensive guide for using PersonalFlow's performance regression tests to catch performance degradation over time.

## Overview

PersonalFlow includes three dedicated performance regression test suites designed to catch performance issues early:

1. **Query Performance Regression Tests** - Catch regressions in entity retrieval, search, and relationship traversal
2. **Bulk Operations Regression Tests** - Detect slowdowns in large-scale data operations
3. **Database Performance Regression Tests** - Monitor SQLite index effectiveness and transaction overhead

## Quick Start

### Run All Regression Tests

```bash
npm run test:perf -- query-performance
npm run test:perf -- bulk-operations
npm run test:perf -- database-performance
```

### Run All Performance Tests (Including Regression)

```bash
npm run test:perf
```

### Generate Performance Report

```bash
npm run test:perf:report
```

Reports are saved to `tests/performance/reports/` with HTML visualization.

## Performance Regression Categories

### 1. Query Performance Regressions

**What's Tested**: Knowledge Graph query efficiency
- Entity retrieval by ID (cached/uncached)
- Search by name and email
- Relationship traversal
- Complex graph queries

**Typical Root Causes**:
- N+1 query problems (loading related entities in loops)
- Missing or unused database indexes
- Inefficient query filters
- Excessive data transfers
- Cache invalidation issues

**Debugging Steps**:

1. **Check query execution plans**:
   ```sql
   EXPLAIN QUERY PLAN SELECT * FROM entities WHERE type = 'Contact';
   ```

2. **Profile the code**:
   ```bash
   node --prof node_modules/.bin/vitest run tests/performance/query-performance.perf.test.ts
   ```

3. **Review recent code changes**:
   - Did EntityService.getEntity() change?
   - Were indexes modified?
   - Were new filters added?

4. **Measure improvements**:
   ```bash
   npm run test:perf -- query-performance
   ```

### 2. Bulk Operations Regressions

**What's Tested**: Large-scale data handling
- Batch entity creation (500, 1000, 2000)
- Batch relationship creation
- Large result set queries
- Pagination through 10k items
- Bulk updates

**Typical Root Causes**:
- Synchronous operations instead of batching
- Missing transaction usage
- Inefficient pagination logic
- Memory leaks in batch processing
- Connection pool exhaustion

**Debugging Steps**:

1. **Check transaction handling**:
   ```typescript
   // Good: Uses transaction for batch
   const transaction = db.transaction(() => {
     for (const item of items) {
       insert(item);
     }
   });
   transaction();

   // Bad: No transaction, slower
   for (const item of items) {
     insert(item);
   }
   ```

2. **Verify batch size optimization**:
   ```bash
   npm run test:perf -- bulk-operations --reporter=verbose
   ```

3. **Check for memory usage**:
   ```bash
   node --expose-gc node_modules/.bin/vitest run tests/performance/bulk-operations.perf.test.ts
   ```

4. **Profile memory with large datasets**:
   ```bash
   npm run test:perf -- bulk-operations 2>&1 | grep -i memory
   ```

### 3. Database Performance Regressions

**What's Tested**: SQLite optimization
- Index lookup performance
- Query plan efficiency
- Transaction overhead
- WAL mode benefits
- Prepared statement caching

**Typical Root Causes**:
- Indexes accidentally removed
- Query plan changed (wrong index used)
- WAL mode disabled
- Missing prepared statement reuse
- Inefficient query structure

**Debugging Steps**:

1. **Verify indexes exist**:
   ```sql
   PRAGMA index_list(entities);
   PRAGMA index_info(idx_entities_type);
   ```

2. **Check query plan changed**:
   ```bash
   # Before change
   EXPLAIN QUERY PLAN SELECT * FROM entities WHERE type = 'Contact';

   # After change
   EXPLAIN QUERY PLAN SELECT * FROM entities WHERE type = 'Contact';
   ```

3. **Verify WAL mode**:
   ```bash
   node -e "
     const db = require('better-sqlite3')(':memory:');
     console.log(db.pragma('journal_mode'));
   "
   ```

4. **Test index creation**:
   ```bash
   npm run test:perf -- database-performance --reporter=verbose
   ```

## Interpreting Test Failures

### Understanding Baseline Comparison

Each test compares against a baseline (default: 20% tolerance):

```
BASELINE: 5.0ms
CURRENT: 6.2ms
REGRESSION: +24% (exceeds 20% tolerance) ✗ FAIL

BASELINE: 5.0ms
CURRENT: 5.9ms
OK: +18% (within 20% tolerance) ✓ PASS
```

### Common Failure Scenarios

**Scenario 1: Single test slightly slower**
```
Expected: < 50ms
Actual: 52ms
Action: Review code changes, profile to identify bottleneck
```

**Scenario 2: Multiple tests slower (systematic regression)**
```
Query Performance Tests: -15% to -25% across all tests
Likely Cause: Index removed, cache disabled, or loop added
Action: Check git diff for database schema or service changes
```

**Scenario 3: Memory regression**
```
Expected: < 30MB
Actual: 45MB
Likely Cause: Memory leak or large data structure not cleaned up
Action: Enable --expose-gc flag and check heap growth
```

## CI Integration for Regression Tests

### GitHub Actions Workflow

Create `.github/workflows/performance-regression.yml`:

```yaml
name: Performance Regression Tests

on:
  pull_request:
    branches: [main, dev]
  push:
    branches: [main, dev]
  schedule:
    # Run nightly to catch gradual regressions
    - cron: '0 2 * * *'

jobs:
  regression-tests:
    runs-on: macos-13  # Use same OS as development
    timeout-minutes: 30

    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: '22'
          cache: 'npm'

      - run: npm ci
      - run: npm run rebuild:node

      - name: Run Regression Tests
        run: |
          npm run test:perf -- query-performance
          npm run test:perf -- bulk-operations
          npm run test:perf -- database-performance

      - name: Upload Reports
        uses: actions/upload-artifact@v4
        if: always()
        with:
          name: regression-report-${{ github.sha }}
          path: tests/performance/reports/

      - name: Check for Regressions
        if: failure()
        uses: actions/github-script@v7
        with:
          script: |
            const fs = require('fs');
            const files = fs.readdirSync('tests/performance/reports/');
            const latestJson = files
              .filter(f => f.endsWith('.json'))
              .sort()
              .pop();

            if (latestJson) {
              const report = JSON.parse(
                fs.readFileSync(
                  `tests/performance/reports/${latestJson}`,
                  'utf-8'
                )
              );

              const regressions = report.results.filter(r => r.regression);
              if (regressions.length > 0) {
                console.log('Performance Regressions Detected:');
                regressions.forEach(r => {
                  console.log(
                    `  ${r.name}: ${r.regressionPercent.toFixed(1)}% slower`
                  );
                });
              }
            }
```

### Pre-commit Hook Integration

Add to `package.json`:

```json
{
  "husky": {
    "hooks": {
      "pre-push": "npm run test:perf -- query-performance --reporter=brief"
    }
  }
}
```

### Performance Gates

Configure strict performance gates in CI:

```yaml
- name: Performance Gate
  run: |
    npm run test:perf -- query-performance 2>&1 | tee perf.log
    if grep -q "REGRESSION" perf.log; then
      echo "❌ Performance regression detected"
      exit 1
    fi
```

## Baseline Management

### When to Update Baselines

Update baselines when:
1. **Intentional optimization** - Code change improves performance by 10%+
2. **Hardware change** - Running tests on faster/slower hardware
3. **Quarterly review** - Natural performance drift over time

Do NOT update baselines:
- When tests are flaky
- To hide regressions
- Without understanding the change
- Before reviewing the code change

### Update Process

```bash
# 1. Make your optimization
# 2. Verify it passes tests
npm run test:perf

# 3. Update baselines if improvement > 10%
npm run test:perf:baseline

# 4. Review baseline changes
git diff tests/performance/baselines/

# 5. Commit with explanation
git commit -m "perf: optimize entity retrieval (10% faster)"
```

### Baseline File Format

```json
{
  "query-entity-by-id-cached": {
    "duration": 0.3,          // ms
    "memoryMB": 0.1,          // optional
    "timestamp": "ISO-8601",  // when baseline was set
    "samples": 50,            // how many measurements
    "description": "..."      // what it tests
  }
}
```

## Performance Analysis Reports

### Understanding Report Structure

Each test generates a report with:

```json
{
  "runId": "run-1704067200000",
  "timestamp": "2024-01-01T00:00:00.000Z",
  "results": [
    {
      "name": "Entity Retrieval by ID (Cached)",
      "category": "Query Performance",
      "performance": {
        "duration": 0.35,
        "memoryUsed": 102400,
        "iterations": 50
      },
      "baseline": {
        "duration": 0.3,
        "memoryMB": 0.1,
        "samples": 50
      },
      "passed": true,
      "regression": false,
      "regressionPercent": 16.7,  // < 20% = pass
      "timestamp": "2024-01-01T00:00:00.000Z"
    }
  ],
  "summary": {
    "total": 45,
    "passed": 44,
    "failed": 1,
    "regressions": 0,
    "totalDuration": 15000.5
  },
  "environment": {
    "nodeVersion": "v22.0.0",
    "platform": "darwin",
    "arch": "arm64",
    "cpus": 8,
    "totalMemoryGB": 16
  }
}
```

### Analyzing Results

**Category Summary**:
```
Query Performance:     40 tests, 40 passed, 0 regressions
Bulk Operations:       15 tests, 15 passed, 0 regressions
Database Performance:  20 tests, 19 passed, 1 regression
```

**Finding Regressions**:
```bash
# Show only failures
grep -A 5 '"regression": true' report.json

# Show regression percentage
grep 'regressionPercent' report.json | sort -t: -k2 -nr
```

## Troubleshooting

### Tests Are Flaky (Inconsistent Results)

**Symptoms**: Same test passes sometimes, fails others

**Solutions**:
1. Increase warmup iterations (first runs often slower)
2. Run in single-process mode:
   ```bash
   npm run test:perf -- query-performance -- --no-pool
   ```
3. Disable other processes:
   ```bash
   npm run test:perf -- --isolate
   ```
4. Use multiple samples and average

### Performance Gets Progressively Worse

**Symptoms**: First run of test is fast, subsequent runs slower

**Likely Cause**: Memory leak or cache not being cleared

**Solution**:
```typescript
beforeEach(() => {
  db.exec('DELETE FROM entities');
  db.exec('DELETE FROM relations');

  // Critical: clear service caches
  if (typeof entityService.clearCache === 'function') {
    entityService.clearCache();
  }
});
```

### Different Performance on Different Machines

**Symptoms**: Tests pass on dev machine, fail on CI

**Solutions**:
1. Use relative performance (% change) vs absolute
2. Use same OS/hardware for baselines
3. Exclude memory measurements (more variable)
4. Use percentile measurements (P95, P99)

### High Memory Usage in Tests

**Debug memory**:
```bash
node --expose-gc --max-old-space-size=4096 \
  node_modules/.bin/vitest run \
  tests/performance/bulk-operations.perf.test.ts
```

**Solutions**:
- Clear databases between tests
- Use smaller test datasets
- Force garbage collection: `global.gc?.()`
- Check for memory leaks with heap snapshots

## Best Practices

### 1. Regular Monitoring

```bash
# Weekly
npm run test:perf

# Check trends
git log --oneline tests/performance/baselines/ | head -10
```

### 2. Incremental Optimization

Test performance after each change:

```bash
# Make change
# Test immediately
npm run test:perf

# Only proceed if passing
git add .
git commit -m "..."
```

### 3. Document Known Issues

If a test fails due to known limitation:

```javascript
it('should query 10k entities < 2s', async () => {
  // Skip on CI due to limited resources
  if (process.env.CI) {
    this.skip();
  }
  // ...
});
```

### 4. Use Category-Specific Assertions

```typescript
// Bad: Too strict
expect(result.duration).toBeLessThan(5);

// Good: Category-specific
expect(result).toMeetPerformanceThreshold({
  maxDuration: 5,        // Absolute max
  regressionTolerance: 20 // Allow 20% vs baseline
});
```

### 5. Set Realistic Baselines

Baselines should represent:
- Typical/expected performance
- Not best-case scenario
- Account for system variance
- Include warmup/cache effects

## Performance Budgets

Define performance budgets in `performance-budget.json`:

```json
{
  "budgets": {
    "query-entity-by-id": {
      "max": 5,     // Absolute max in ms
      "warn": 3,    // Warning threshold
      "samples": 50 // Number of samples
    },
    "bulk-entity-1000": {
      "max": 2500,
      "warn": 2000
    },
    "db-index-lookup": {
      "max": 20,
      "warn": 15
    }
  }
}
```

Enforce in CI:

```bash
node -e "
  const budget = require('./performance-budget.json');
  const report = require('./tests/performance/reports/latest.json');

  for (const result of report.results) {
    const key = result.name
      .toLowerCase()
      .replace(/ /g, '-')
      .replace(/[()]/g, '');

    const budgetItem = budget.budgets[key];
    if (budgetItem && result.performance.duration > budgetItem.max) {
      console.error(\`BUDGET EXCEEDED: \${result.name}\`);
      process.exit(1);
    }
  }
"
```

## Advanced: Custom Regression Tests

### Template for New Regression Test

```typescript
describe('Custom Performance Regression', () => {
  it('should measure operation < Xms', async () => {
    // Load baseline
    const baseline = reporter.loadBaseline('my-operation');

    // Measure performance
    const result = await measurePerformance(async () => {
      // Your operation here
      return someOperation();
    });

    // Check absolute threshold
    expect(result).toMeetPerformanceThreshold({
      maxDuration: 100, // ms
      maxMemoryMB: 50,
    });

    // Check regression vs baseline
    if (baseline) {
      expect(result).toBeWithinBaselineRange(baseline, 20); // 20% tolerance
    }

    // Record result
    reporter.addResult({
      name: 'My Operation',
      category: 'Custom',
      performance: result,
      baseline: baseline || undefined,
      threshold: { maxDuration: 100 },
      passed: result.duration <= 100,
      regression: baseline ? result.duration > baseline.duration * 1.2 : false,
      regressionPercent: baseline
        ? ((result.duration / baseline.duration - 1) * 100)
        : undefined,
      timestamp: new Date().toISOString(),
    });

    // Update baseline if better
    reporter.updateBaselineIfBetter('my-operation', result);
  });
});
```

## References

- Performance Matcher API: See `tests/performance/utils/performance-matchers.ts`
- Baseline Format: See `tests/performance/baselines/performance-baseline.json`
- CI Integration: See `tests/performance/CI_INTEGRATION.md`
- Main Performance Tests: See `tests/performance/README.md`

## Resources

- [SQLite Performance](https://www.sqlite.org/optoverview.html)
- [Node.js Profiling](https://nodejs.org/en/docs/guides/simple-profiling/)
- [Vitest Performance](https://vitest.dev/guide/performance.html)
- [better-sqlite3 Performance](https://github.com/JoshuaWise/better-sqlite3/blob/master/docs/performance.md)
