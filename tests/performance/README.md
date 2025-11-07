# Performance Regression Test Suite

Comprehensive performance testing for PersonalFlow Knowledge Graph operations with baseline tracking and regression detection.

## Overview

This test suite measures and validates performance across all critical Knowledge Graph operations:

- **Entity Operations**: CRUD, batch operations, caching
- **Relationship Operations**: Creation, traversal, network queries
- **Search Operations**: Full-text search, duplicate detection, semantic search
- **Cache Performance**: LRU cache efficiency, hit rates, eviction
- **Intelligence Operations**: AI entity extraction, embeddings, deduplication

## Test Structure

```
tests/performance/
├── entity-operations.perf.test.ts        # Entity CRUD and batch operations
├── relationship-operations.perf.test.ts  # Relationship traversal and queries
├── search-operations.perf.test.ts        # Search and duplicate detection
├── cache-performance.perf.test.ts        # Cache hit rates and efficiency
├── intelligence-operations.perf.test.ts  # AI/LLM operations (mocked)
├── query-performance.perf.test.ts        # KG query regression tests
├── bulk-operations.perf.test.ts          # Large-scale bulk operation regression tests
├── database-performance.perf.test.ts     # SQLite index and transaction regression tests
├── utils/
│   ├── performance-matchers.ts           # Custom Vitest matchers
│   └── benchmark-reporter.ts             # Report generation
├── baselines/
│   └── performance-baseline.json         # Baseline metrics (45+ benchmarks)
└── reports/                              # Generated reports (git-ignored)
```

## Running Tests

### Run All Performance Tests

```bash
npm run test:perf
```

### Run Specific Test Suite

```bash
# Entity and relationship operations
npm run test:perf -- entity-operations
npm run test:perf -- relationship-operations

# Search and caching
npm run test:perf -- search-operations
npm run test:perf -- cache-performance

# Regression tests (new)
npm run test:perf -- query-performance
npm run test:perf -- bulk-operations
npm run test:perf -- database-performance

# Intelligence/AI operations
npm run test:perf -- intelligence-operations
```

### Generate HTML Report

```bash
npm run test:perf:report
```

Reports are saved to `tests/performance/reports/`:
- `run-{timestamp}.json` - JSON report with detailed metrics
- `run-{timestamp}.html` - HTML report with visual charts

### Update Baselines

```bash
npm run test:perf:baseline
```

This updates baseline metrics when performance improves by 10%+ and memory usage doesn't increase.

## Performance Regression Tests

The performance test suite now includes dedicated regression tests to catch performance degradation over time:

### Query Performance Tests (`query-performance.perf.test.ts`)

Measures Knowledge Graph query efficiency at scale:

- **Entity Retrieval by ID**: < 5ms (cached), < 5ms (uncached)
- **Search by Name/Email**: < 50ms
- **Filter by Property**: < 50ms
- **Relationship Traversal**: < 20ms per level
- **Complex Graph Queries**: < 100ms
- **Entity Network Analysis**: < 100ms

Key features:
- Tests with 500+ entities to validate index usage
- Cached vs uncached retrieval comparison
- Complex multi-join graph queries
- Percentile performance analysis (P50, P95, P99)

### Bulk Operations Tests (`bulk-operations.perf.test.ts`)

Validates large-scale data handling and pagination:

- **Batch Create 500**: < 1.5s
- **Batch Create 1000**: < 2.5s
- **Batch Create 2000**: < 5s
- **Batch Create 1000 Mixed Types**: < 2.5s
- **Batch Create 500 Relationships**: < 1.5s
- **Batch Create 1000 Relationships**: < 2.5s
- **Query 1000 Entities**: < 500ms
- **Query 2000 Entities**: < 1s
- **Paginate 10k Results**: < 2s
- **Bulk Update 100**: < 1s

Key features:
- Tests concurrent relationship creation
- Large result set handling
- Pagination performance verification
- Mixed entity type creation
- Parallel update operations

### Database Performance Tests (`database-performance.perf.test.ts`)

Tracks SQLite index effectiveness and transaction overhead:

- **Type Index Lookup**: < 20ms on 1000 rows
- **is_current Index Lookup**: < 20ms on 1000 rows
- **Composite Index (type + is_current)**: < 15ms
- **Query Plan Verification**: Confirms index usage
- **Transaction Overhead**: < 10%
- **WAL Mode Benefits**: Concurrent read/write capability
- **Statement Reuse**: 2-3x speedup from caching
- **WAL Checkpoint**: < 100ms
- **Cache Memory**: < 20MB for 100 entities

Key features:
- Index effectiveness verification with EXPLAIN QUERY PLAN
- Transaction isolation overhead measurement
- WAL mode concurrent access analysis
- Prepared statement cache efficiency
- Memory usage tracking

## Performance Thresholds

### Entity Operations
- **Create Entity**: < 10ms
- **Batch Create 100**: < 500ms
- **Batch Create 1000**: < 3s
- **Get Cached**: < 1ms
- **Get Uncached**: < 5ms
- **Search by Name**: < 50ms

### Relationship Operations
- **Create Relationship**: < 10ms
- **Batch Create 100**: < 500ms
- **Traverse 3 Levels**: < 100ms
- **Entity Network**: < 200ms
- **Query by Type**: < 50ms

### Search Operations
- **Full-Text Search (1000 entities)**: < 100ms
- **Find Duplicates (1000 contacts)**: < 1s
- **Search by Email**: < 50ms
- **Multi-Type Search**: < 150ms

### Cache Performance
- **Cache Hit Rate**: > 80%
- **Cache Lookup**: < 1ms
- **LRU Eviction**: < 5ms per lookup
- **Cache Memory (1000 entities)**: < 50MB

### Intelligence Operations
- **Extract from HTML**: < 2s (mocked)
- **Generate Embedding**: < 500ms (mocked)
- **Deduplicate Analysis**: < 1s (mocked)
- **Enrich Entity**: < 1s (mocked)

**Note**: Intelligence operation timings use mocked AI services. Real performance depends on model and hardware.

## Custom Matchers

The suite includes custom Vitest matchers for performance testing:

### `toMeetPerformanceThreshold`

Validates that performance meets absolute threshold requirements:

```typescript
expect(result).toMeetPerformanceThreshold({
  maxDuration: 100,    // Maximum duration in ms
  maxMemoryMB: 50,     // Maximum memory in MB
});
```

### `toBeWithinBaselineRange`

Checks if performance is within acceptable range of baseline (default 20% tolerance):

```typescript
expect(result).toBeWithinBaselineRange(baseline, 20);
```

### `toMeetCacheHitRate`

Validates cache hit rate meets minimum threshold:

```typescript
expect(cacheStats).toMeetCacheHitRate(80); // 80% minimum
```

## Baseline Management

### How Baselines Work

1. **Initial Baseline**: Established from `performance-baseline.json`
2. **Comparison**: Each test run compares against current baseline
3. **Auto-Update**: Baseline updates if performance improves by 10%+ without memory regression
4. **Regression Detection**: Fails test if performance degrades by 20%+

### Baseline File Format

```json
{
  "entity-create-contact": {
    "duration": 5.0,
    "memoryMB": 2.0,
    "timestamp": "2025-01-30T00:00:00.000Z",
    "samples": 1
  }
}
```

### Manual Baseline Update

To manually update baselines after intentional changes:

```bash
# Run tests and save as new baseline
npm run test:perf
# Baselines automatically update if performance improved
```

## Report Format

### JSON Report

```json
{
  "runId": "run-1706572800000",
  "timestamp": "2025-01-30T00:00:00.000Z",
  "results": [
    {
      "name": "Create Contact Entity",
      "category": "Entity Operations",
      "performance": {
        "duration": 4.5,
        "memoryUsed": 1.8
      },
      "baseline": { "duration": 5.0, "memoryMB": 2.0 },
      "passed": true,
      "regression": false,
      "regressionPercent": -10.0
    }
  ],
  "summary": {
    "total": 45,
    "passed": 43,
    "failed": 2,
    "regressions": 1,
    "totalDuration": 12500.5
  }
}
```

### HTML Report

Interactive HTML report with:
- Summary cards (total, passed, failed, regressions)
- Categorized results tables
- Performance metrics vs baselines
- Regression highlighting
- Environment information

## CI Integration

### GitHub Actions

```yaml
- name: Performance Tests
  run: npm run test:perf

- name: Upload Performance Report
  uses: actions/upload-artifact@v3
  with:
    name: performance-report
    path: tests/performance/reports/
```

### Performance Gates

Tests fail if:
- Any operation exceeds absolute threshold (e.g., > 10ms for entity creation)
- Performance regresses by > 20% from baseline
- Cache hit rate drops below 80%

## Interpreting Results

### Console Output

```
=================================================================
PERFORMANCE BENCHMARK SUMMARY
=================================================================
Total Tests: 45
✓ Passed: 43
✗ Failed: 2
⚠ Regressions: 1
Total Duration: 12500.50ms

ENTITY OPERATIONS
-----------------------------------------------------------------
✓ Create Contact Entity: 4.50ms (-10.0%)
✓ Batch Create 100 Contacts: 280.00ms (-6.7%)
✗ Get Cached Entity: 1.20ms (+50.0%) [REGRESSION]
```

### What Regressions Mean

- **Regression**: Performance degraded by > 20% from baseline
- **Tolerance**: 20% regression allowed before failing (configurable per test)
- **Action**: Investigate code changes that may have caused slowdown

### Regression Test Interpretation

When regression tests fail, check which category failed:

**Query Performance Regression**:
- Check if EntityService.getEntity() implementation changed
- Verify indexes are still being used (EXPLAIN QUERY PLAN)
- Check for new loops or nested queries
- Profile code to identify bottlenecks

**Bulk Operations Regression**:
- Verify batch operation transaction logic
- Check if pagination queries changed
- Look for unintended sequential processing
- Verify relationship creation batch handling

**Database Performance Regression**:
- Run EXPLAIN QUERY PLAN on affected queries
- Check if indexes were accidentally removed
- Verify WAL mode is still enabled (pragma journal_mode)
- Look for transaction isolation issues

### Improving Performance

If tests fail:

1. **Check Baseline**: Is the baseline realistic for current hardware?
2. **Review Changes**: What code changed since last passing run?
3. **Profile Code**: Use Node profiler to identify bottlenecks
4. **Optimize Queries**: Check SQLite query plans with `EXPLAIN QUERY PLAN`
5. **Cache Tuning**: Verify LRU cache size and eviction policy

## Development Workflow

### Before Committing

```bash
# Run performance tests
npm run test:perf

# If baselines are outdated, update them
npm run test:perf:baseline

# Commit baseline updates with your changes
git add tests/performance/baselines/
git commit -m "feat: improve entity creation performance"
```

### After Major Changes

```bash
# Run full test suite including performance
npm test
npm run test:perf

# Review reports
open tests/performance/reports/run-latest.html
```

## Troubleshooting

### Tests Timing Out

Increase timeout in test file:

```typescript
it('should handle large dataset', async () => {
  // Custom timeout for this test
}, { timeout: 60000 });
```

### Memory Leaks

Use `--expose-gc` flag and check memory usage:

```bash
node --expose-gc node_modules/.bin/vitest run tests/performance/
```

### Baseline Drift

If baselines seem incorrect, regenerate them:

```bash
# Delete existing baselines
rm tests/performance/baselines/*.json

# Run tests to establish new baselines
npm run test:perf:baseline
```

## Best Practices

1. **Run on Consistent Hardware**: Use same machine/environment for baseline comparisons
2. **Isolate Tests**: Run performance tests separately from unit tests
3. **Warm Up**: Include warmup iterations for accurate measurements
4. **Multiple Samples**: Use average of multiple runs for stability
5. **Monitor Trends**: Track performance over time, not just pass/fail
6. **Document Changes**: Update baselines with git commits explaining changes

## Future Enhancements

- [ ] Percentile metrics (P50, P95, P99)
- [ ] Performance trend tracking over time
- [ ] Integration with CI performance dashboards
- [ ] Real AI/LLM benchmarking (optional)
- [ ] Network latency simulation for realistic E2E tests
- [ ] Comparative benchmarks against similar CRM systems

## Resources

- [Vitest Performance Testing](https://vitest.dev/guide/performance.html)
- [SQLite Performance Tuning](https://www.sqlite.org/optoverview.html)
- [Node.js Profiling](https://nodejs.org/en/docs/guides/simple-profiling/)
- [V8 Memory Management](https://v8.dev/blog/trash-talk)
