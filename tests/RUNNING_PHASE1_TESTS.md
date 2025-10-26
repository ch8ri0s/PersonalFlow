# Running Phase 1 Transaction and Security Tests

## Quick Start

```bash
# Run all Phase 1 tests
npm test -- tests/unit/database tests/unit/security tests/integration/transaction-atomicity.test.ts tests/unit/performance --run

# Run with coverage report
npm run test:coverage -- tests/unit/database tests/unit/security tests/integration tests/unit/performance
```

## Individual Test Suites

### 1. Transaction Edge Cases (25+ tests)

```bash
npm test -- tests/unit/database/MainDatabaseService.transaction.test.ts --run
```

**What it tests**:

- Transaction locking and concurrency
- Commit failure handling
- Savepoint stack integrity
- Transaction depth tracking
- Error recovery
- ACID properties

**Expected Runtime**: ~5-10 seconds

### 2. SQL Injection Prevention (25+ tests)

```bash
npm test -- tests/unit/security/sql-injection.test.ts --run
```

**What it tests**:

- Savepoint name injection attacks
- WHERE clause injection
- ORDER BY injection
- JSON validation and circular references
- Parameter binding security
- Second-order SQL injection

**Expected Runtime**: ~5-10 seconds

### 3. Transaction Atomicity Integration (20+ tests)

```bash
npm test -- tests/integration/transaction-atomicity.test.ts --run
```

**What it tests**:

- Batch operations (all or nothing)
- Concurrent transaction isolation
- Nested transactions with partial rollback
- Foreign key cascades
- Cross-repository coordination
- Real SQLite behavior

**Expected Runtime**: ~10-15 seconds

### 4. Performance Regression (15+ tests)

```bash
npm test -- tests/unit/performance/transaction-overhead.test.ts --run
```

**What it tests**:

- Transaction locking overhead (<5ms)
- Commit failure overhead (<10ms)
- Nested transaction performance
- Batch operation benchmarks (10,000 entities)
- Performance baselines

**Expected Runtime**: ~10-15 seconds

## Watch Mode for Development

```bash
# Watch mode for rapid development
npm test -- tests/unit/database/MainDatabaseService.transaction.test.ts

# Watch all Phase 1 tests
npm test -- tests/unit/database tests/unit/security tests/integration/transaction-atomicity.test.ts tests/unit/performance
```

## Debugging Tests

### Run with Vitest UI

```bash
npm run test:ui
```

Then navigate to the specific test file in the browser interface.

### Run Single Test

```bash
npm test -- tests/unit/database/MainDatabaseService.transaction.test.ts -t "should prevent concurrent beginTransaction"
```

### Verbose Output

```bash
npm test -- tests/unit/database/MainDatabaseService.transaction.test.ts --reporter=verbose --run
```

## Expected Behavior

### Before Phase 1 Fixes

Some tests will FAIL - this is expected! The failures indicate:

- Transaction locking is not yet implemented
- Commit failure handling needs work
- Savepoint stack management has issues
- SQL injection prevention needs enhancement

### After Phase 1 Fixes

All tests should PASS with:

- ✅ 100% pass rate for transaction edge cases
- ✅ 100% pass rate for SQL injection prevention
- ✅ 100% pass rate for integration tests
- ✅ All performance baselines met

## Performance Thresholds

The tests include performance assertions that may be relaxed for CI environments:

- **Transaction locking overhead**: Target <5ms, CI allows <50ms
- **Commit failure handling**: Target <10ms, CI allows <100ms
- **Nested transactions (1000 levels)**: Target <100ms, CI allows <200ms
- **Batch insert (10,000 entities)**: Target <500ms, CI allows <1000ms

## Test Environment

- **Database**: SQLite in-memory (`:memory:`)
- **Framework**: Vitest v3.2.4
- **Environment**: Node.js
- **Isolation**: Each test gets fresh database
- **Cleanup**: Automatic rollback and closure

## Common Issues

### Issue: "Database not initialized"

**Solution**: Tests handle initialization automatically. If you see this, ensure `beforeEach` hooks are running.

### Issue: "UNIQUE constraint failed"

**Solution**: This is expected in constraint violation tests. Check that the test is properly catching the error.

### Issue: "Foreign key constraint failed"

**Solution**: Ensure `PRAGMA foreign_keys = ON` is set in test setup.

### Issue: Tests timeout

**Solution**: Increase timeout with `--testTimeout=30000` flag:

```bash
npm test -- tests/unit/database/MainDatabaseService.transaction.test.ts --testTimeout=30000 --run
```

## Coverage Report

Generate coverage for Phase 1 critical code:

```bash
npm run test:coverage -- tests/unit/database tests/unit/security tests/integration tests/unit/performance
```

Coverage targets:

- `MainDatabaseService.ts` transaction methods: >95%
- `EntityRepository.ts` security paths: >90%
- `RelationRepository.ts` integration: >85%

## CI/CD Integration

Add to `.github/workflows/test.yml`:

```yaml
- name: Run Phase 1 Critical Tests
  run: |
    npm test -- tests/unit/database tests/unit/security tests/integration/transaction-atomicity.test.ts tests/unit/performance --run --reporter=junit --outputFile=./coverage/phase1-junit.xml

- name: Upload Phase 1 Test Results
  uses: actions/upload-artifact@v3
  with:
    name: phase1-test-results
    path: coverage/phase1-junit.xml
```

## Test Maintenance

### Adding New Test Cases

1. **Transaction Edge Case**: Add to `tests/unit/database/MainDatabaseService.transaction.test.ts`
2. **Security Vector**: Add to `tests/unit/security/sql-injection.test.ts`
3. **Integration Scenario**: Add to `tests/integration/transaction-atomicity.test.ts`
4. **Performance Benchmark**: Add to `tests/unit/performance/transaction-overhead.test.ts`

### Updating Performance Baselines

If hardware improves or optimizations are made:

1. Run performance tests: `npm test -- tests/unit/performance/transaction-overhead.test.ts --run`
2. Note actual timings in console output
3. Update thresholds in test file if consistently better
4. Document changes in git commit

## Next Steps After Tests Pass

1. ✅ Verify all 85+ tests pass
2. ✅ Check coverage report (>90% for critical paths)
3. ✅ Run performance tests and verify baselines
4. ✅ Integration test with full PersonalFlow app
5. ✅ Merge to main branch

## Support

- **Test Documentation**: See `tests/TEST_COVERAGE_SUMMARY.md`
- **Architecture**: See `/docs/04-specification/01-service-architecture.md`
- **CLAUDE.md**: Project-level guidance
- **Vitest Docs**: https://vitest.dev/

---

**Status**: Ready for Phase 1 validation
**Last Updated**: 2025-10-26
