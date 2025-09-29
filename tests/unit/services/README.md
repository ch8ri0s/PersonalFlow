# PersonalFlow Knowledge Graph Services - Test Suite

## Overview

This directory contains comprehensive unit tests for PersonalFlow CRM's Knowledge Graph services. The test suite is designed to achieve 95%+ code coverage and validate all aspects of the EntityService and RelationshipService implementations.

## 🎯 Test Coverage Goals

- **EntityService**: 95%+ coverage of all CRUD operations, batch processing, and advanced features
- **RelationshipService**: 95%+ coverage of relationship management, graph traversal, and caching
- **Performance**: Benchmarks for all critical operations with defined thresholds
- **Error Handling**: Comprehensive edge case and failure scenario testing
- **Real-world Scenarios**: Complex workflows that mirror production usage

## 📁 Test Files

### Core Test Suites

1. **`EntityService.enhanced.test.ts`** - Comprehensive EntityService testing
   - Core CRUD operations with validation
   - Batch operations with transaction support
   - Advanced queries and filtering
   - Temporal features and history tracking
   - Performance benchmarks and scalability tests
   - Error handling and edge cases
   - All 17 entity types coverage

2. **`RelationshipService.enhanced.test.ts`** - Comprehensive RelationshipService testing
   - Relationship CRUD operations
   - Graph traversal and path finding
   - Network extraction and analysis
   - Caching behavior and optimization
   - Batch relationship operations
   - Performance under load
   - All 23 relationship types coverage

### Supporting Infrastructure

3. **`kg-test-infrastructure.ts`** - Test utilities and infrastructure
   - MockDatabaseFactory with performance tracking
   - EntityTestDataFactory for realistic test data
   - RelationshipTestDataFactory for relationship data
   - PerformanceBenchmark utilities
   - TestScenarioGenerator for complex scenarios
   - CoverageHelper for comprehensive testing
   - KGAssertions for custom validations

4. **`test-verification.js`** - Infrastructure validation script
   - Validates all test utilities are working
   - Provides quick health check of test infrastructure
   - Demonstrates basic usage patterns

## 🚀 Running Tests

### Prerequisites

Ensure you have Vitest configured in your project:

```bash
npm install -D vitest @vitest/coverage-v8
```

### Basic Test Execution

```bash
# Run EntityService tests
npm test tests/unit/services/EntityService.enhanced.test.ts

# Run RelationshipService tests
npm test tests/unit/services/RelationshipService.enhanced.test.ts

# Run all KG service tests
npm test tests/unit/services/

# Run with coverage reporting
npm run test:coverage

# Run in watch mode for development
npm run test:watch tests/unit/services/
```

### Performance Testing

```bash
# Run performance benchmarks
npm run test:performance

# Run with verbose performance metrics
VERBOSE_TESTS=true npm test tests/unit/services/
```

### Verification

```bash
# Validate test infrastructure is working
node tests/unit/services/test-verification.js
```

## 📊 Test Coverage Matrix

### Entity Types (17 Total)

| Entity Type | Create | Read | Update | Delete | Query | Batch | Validation |
|-------------|--------|------|--------|--------|-------|-------|------------|
| Contact | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Company | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Email | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Phone | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Meeting | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Setting | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Tag | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| User | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| *+9 more* | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

### Relationship Types (23 Total)

| Relationship Type | Create | Query | Traverse | Delete | Batch | Performance |
|-------------------|--------|-------|----------|--------|-------|-------------|
| has_email | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| has_phone | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| works_at | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| participated_in | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| tagged_with | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| subsidiary_of | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| *+17 more* | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

## 🎯 Test Scenarios

### Core Operations
- ✅ Entity lifecycle management (create → read → update → delete)
- ✅ Relationship lifecycle management
- ✅ Batch operations with transaction support
- ✅ Complex queries with filtering and pagination
- ✅ Temporal data and versioning

### Advanced Features
- ✅ Graph traversal and path finding
- ✅ Network extraction with depth control
- ✅ Caching behavior and invalidation
- ✅ Performance optimization under load
- ✅ Concurrent access and data consistency

### Real-World Workflows
- ✅ Complete contact management workflow
- ✅ Company hierarchy management
- ✅ Meeting participation tracking
- ✅ Bulk data import scenarios
- ✅ Error recovery and resilience

### Performance Benchmarks
- ✅ Single entity operations (< 50ms)
- ✅ Batch operations (< 10ms per entity)
- ✅ Graph traversal (< 100ms for complex paths)
- ✅ Network extraction (< 200ms for 500+ nodes)
- ✅ Concurrent operations (< 200ms for 10 simultaneous)
- ✅ Large datasets (efficient handling of 10,000+ entities)

## 🛡️ Error Handling

### Database Errors
- ✅ Connection failures
- ✅ Constraint violations (UNIQUE, FOREIGN KEY)
- ✅ Disk space errors (SQLITE_FULL)
- ✅ Lock errors (SQLITE_BUSY)
- ✅ Transaction rollback scenarios

### Data Validation
- ✅ Invalid entity types
- ✅ Missing required fields
- ✅ Malformed JSON properties
- ✅ Circular references
- ✅ Unicode and special characters

### Performance Edge Cases
- ✅ Large property objects (10KB+)
- ✅ High concurrency scenarios
- ✅ Memory pressure conditions
- ✅ Deep graph traversal (5+ hops)
- ✅ Cache overflow situations

## 📈 Performance Monitoring

### Metrics Tracked
- Operation duration and throughput
- Database query efficiency
- Cache hit/miss rates
- Memory usage patterns
- Error rates and types

### Performance Thresholds
- Entity creation: < 50ms per entity
- Batch operations: < 1 second for 100 entities
- Graph traversal: < 100ms for 3-hop paths
- Network queries: < 200ms for 500-node graphs
- Cache hit rate: > 80% for repeated queries

## 🔧 Test Infrastructure

### MockDatabaseFactory
- Enhanced database mocking with performance tracking
- Configurable latency simulation
- Cache behavior simulation
- Transaction support

### Test Data Factories
- **EntityTestDataFactory**: Realistic entity data for all types
- **RelationshipTestDataFactory**: Proper relationship data with metadata
- **TestScenarioGenerator**: Complex real-world scenarios

### Performance Utilities
- **PerformanceBenchmark**: Operation timing and analysis
- **Concurrent testing**: Multi-threaded operation simulation
- **Memory monitoring**: Resource usage tracking

### Coverage Utilities
- **CoverageHelper**: Ensures all types and operations are tested
- **KGAssertions**: Custom assertions for Knowledge Graph validation
- **Test matrix generation**: Automated comprehensive test coverage

## 📋 Test Development Guidelines

### Adding New Tests

1. **Use the test infrastructure**: Leverage existing factories and utilities
2. **Follow the pattern**: Core operations → Advanced features → Error cases
3. **Include performance tests**: Add benchmarks for new operations
4. **Test edge cases**: Validate error handling and boundary conditions
5. **Document coverage**: Update the coverage matrix for new features

### Test Structure Template

```typescript
describe('NewFeature', () => {
  describe('Core Operations', () => {
    it('should handle basic operation', async () => {
      // Arrange
      const testData = EntityTestDataFactory.createContact();

      // Act
      const result = await service.newOperation(testData);

      // Assert
      KGAssertions.assertServiceResult(result, true);
      expect(result.data).toMatchObject(expectedShape);
    });
  });

  describe('Performance', () => {
    it('should complete within threshold', async () => {
      const benchmark = new PerformanceBenchmark();

      const result = await benchmark.measureOperation('new-feature', async () => {
        return await service.newOperation(testData);
      });

      KGAssertions.assertPerformanceWithinThreshold(
        benchmark.getDuration(),
        100, // 100ms threshold
        'new-feature'
      );
    });
  });

  describe('Error Handling', () => {
    it('should handle errors gracefully', async () => {
      // Setup error condition
      mockDb.db.prepare().run.mockImplementation(() => {
        throw new Error('Test error');
      });

      const result = await service.newOperation(invalidData);

      KGAssertions.assertServiceResult(result, false);
      expect(result.error).toContain('Test error');
    });
  });
});
```

## 🔄 Continuous Integration

### CI Pipeline Integration

```yaml
- name: Run KG Service Tests
  run: |
    npm run test:coverage tests/unit/services/
    npm run test:performance

- name: Upload Coverage
  uses: codecov/codecov-action@v3
  with:
    file: ./coverage/lcov.info

- name: Performance Regression Check
  run: |
    npm run test:performance -- --reporter=json > performance-results.json
    node scripts/check-performance-regression.js
```

### Quality Gates
- ✅ Minimum 95% test coverage
- ✅ All performance benchmarks pass
- ✅ Zero test failures
- ✅ No performance regressions > 10%

## 📚 Resources

### Documentation
- [Knowledge Graph Architecture](../../../docs/kg-architecture.md)
- [Service API Documentation](../../../docs/service-api.md)
- [Performance Guidelines](../../../docs/performance.md)

### Related Tests
- [Integration Tests](../../integration/kg/)
- [E2E Tests](../../e2e/kg/)
- [Performance Tests](../../performance/kg/)

## 🎉 Success Criteria

This test suite is considered successful when:

1. **Coverage**: 95%+ code coverage for both services
2. **Performance**: All benchmarks pass consistently
3. **Reliability**: Zero flaky tests, consistent results
4. **Maintainability**: Easy to add new tests and scenarios
5. **Documentation**: Clear test documentation and examples
6. **CI Integration**: Smooth integration with build pipeline

The comprehensive test suite ensures PersonalFlow's Knowledge Graph services are production-ready, performant, and reliable under all conditions.