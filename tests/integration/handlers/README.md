# Handler Integration Tests

This directory contains comprehensive integration tests for the refactored handler system. These tests validate that all components work together correctly and demonstrate the performance improvements achieved through refactoring.

## Test Structure

### 1. Handler Registry Integration (`handler-registry-integration.test.ts`)
Tests the complete handler registration process and service integration:
- **Handler Registration**: Validates that HandlerRegistry.registerAll works correctly
- **Service Integration**: Tests that all registered handlers properly integrate with services
- **CRUD Operations**: Verifies complete Create, Read, Update, Delete workflows
- **Custom Handlers**: Tests specialized handlers and custom operations
- **Configuration**: Validates different registry configurations
- **Error Handling**: Tests graceful handling of service failures
- **Concurrent Operations**: Tests handler performance under concurrent load

**Key Validations:**
- All handlers are properly registered
- IPC channels are correctly established
- Service methods are properly wrapped
- Configuration options work as expected
- Backward compatibility is maintained

### 2. UnifiedHandlerFactory Integration (`unified-handler-factory-integration.test.ts`)
Tests CRUD operations, caching, metrics, and middleware execution:
- **CRUD Workflows**: Complete Create → Read → Update → Delete flows
- **Caching Integration**: Validates cache hits/misses and performance benefits
- **Metrics Collection**: Tests performance tracking and measurement
- **Custom Handlers**: Integration of custom business logic handlers
- **Middleware Execution**: Proper middleware ordering and error handling
- **Performance Optimization**: Demonstrates caching and optimization benefits

**Key Validations:**
- Service operations execute correctly
- Caching provides performance improvements
- Metrics are collected accurately
- Middleware executes in correct order
- Custom handlers integrate seamlessly

### 3. AI Handlers Integration (`ai-handlers-integration.test.ts`)
Tests complete AI workflows with validation, prompt processing, and error handling:
- **AI Workflow Pipeline**: Text generation, summarization, contact enrichment
- **Validation Integration**: PII sanitization and input validation
- **Rate Limiting**: AI-specific rate limiting and quota management
- **Error Handling**: AI service failures and recovery
- **Performance**: AI operation timing and optimization
- **Cross-Module Integration**: AI utilities working together

**Key Validations:**
- AI operations execute through complete pipeline
- Input validation prevents invalid requests
- Rate limiting protects against overuse
- PII is properly sanitized
- Error handling is robust

### 4. Cross-Module Integration (`cross-module-integration.test.ts`)
Tests ValidationUtils + ServiceUtils + CacheUtils + MetricsUtils working together:
- **Module Cooperation**: All utility modules working in harmony
- **Data Flow**: Validation → Service → Cache → Metrics pipeline
- **Error Propagation**: Errors handled correctly across modules
- **Performance Benefits**: Combined optimizations from all modules
- **Resource Management**: Memory and cache management
- **Concurrent Processing**: Multi-module operations under load

**Key Validations:**
- Modules integrate without conflicts
- Performance improvements are cumulative
- Error handling spans all modules
- Resource usage is optimized
- Concurrent operations are handled correctly

### 5. Performance Benchmarks (`performance-benchmarks.test.ts`)
Compares performance before/after refactoring and validates improvements:
- **Before/After Comparisons**: Legacy vs. modern handler performance
- **Caching Benefits**: Performance gains from intelligent caching
- **Memory Efficiency**: Memory usage optimization measurements
- **Concurrent Performance**: Multi-user scenario benchmarking
- **Real-World Workflows**: Typical CRM operation performance
- **Regression Detection**: Ensures no performance regressions

**Key Validations:**
- Modern handlers are faster than legacy
- Caching provides measurable benefits
- Memory usage is optimized
- Concurrent operations perform better
- No performance regressions exist

### 6. Error Propagation Integration (`error-propagation-integration.test.ts`)
Tests error handling and propagation through all layers:
- **Error Layer Propagation**: Validation → Service → Cache → Handler → IPC
- **Error Type Handling**: Different error types (validation, service, network, database)
- **Error Recovery**: Transient error handling and retry mechanisms
- **Error Tracking**: Complete error audit trail
- **Cascading Failures**: System behavior during multiple failures
- **Error Context**: Debugging information and error context

**Key Validations:**
- Errors propagate correctly through all layers
- Different error types are handled appropriately
- System recovers from transient errors
- Error tracking provides debugging information
- System remains stable during error storms

### 7. End-to-End Handler Workflows (`end-to-end-handler-workflows.test.ts`)
Tests complete real-world workflows with full service integration:
- **Complete Contact Creation Workflow**: 6-step streamlined contact creation process
- **Deduplication Integration**: Vector similarity and fuzzy matching workflows
- **Company Intelligence**: Automated company extraction and linking
- **Cross-Service Data Consistency**: Data integrity across contact and company services
- **Concurrent Workflow Execution**: Multiple workflows running simultaneously
- **Performance Under Load**: Bulk operations and sustained load testing

**Key Validations:**
- Full workflows execute successfully end-to-end
- Deduplication prevents duplicate contacts
- Company intelligence extracts and links companies correctly
- Data remains consistent across services
- System handles concurrent operations reliably
- Performance remains acceptable under realistic load

### 8. Real-World Service Integration (`real-world-service-integration.test.ts`)
Tests handlers with actual service implementations and database operations:
- **Real Database Operations**: SQLite integration with actual schema
- **Service Dependency Injection**: Full DI container and service manager integration
- **Transaction Handling**: Database transactions and rollback scenarios
- **Data Validation**: Schema enforcement and constraint validation
- **Service Lifecycle Management**: Proper service initialization and shutdown
- **Concurrent Database Operations**: Multi-user database access patterns

**Key Validations:**
- All services initialize correctly with real dependencies
- Database operations persist data correctly
- Concurrent operations maintain data integrity
- Service lifecycle events are handled properly
- Error conditions are handled gracefully
- Performance remains acceptable with real database operations

### 9. Handler Load and Stress Testing (`handler-load-and-stress.test.ts`)
Validates handler performance under realistic and extreme conditions:
- **High-Volume Concurrent Operations**: 100+ simultaneous operations
- **Memory Usage Monitoring**: Garbage collection and memory leak detection
- **Response Time Consistency**: Performance stability over time
- **System Resource Utilization**: CPU, memory, and I/O monitoring
- **Degradation Patterns**: System behavior under increasing load
- **Traffic Spike Handling**: Sudden load increases and recovery

**Key Validations:**
- System maintains performance under high concurrent load
- Memory usage remains stable over extended periods
- Response times remain consistent
- System recovers gracefully from traffic spikes
- No memory leaks or resource exhaustion occurs
- Performance meets acceptable thresholds

### 10. Edge Cases and Regression Testing (`edge-cases-and-regression.test.ts`)
Tests boundary conditions, special cases, and regression scenarios:
- **Special Character Handling**: Unicode, emojis, SQL injection attempts
- **Boundary Value Testing**: Extreme numbers, dates, and string lengths
- **Error Recovery Scenarios**: Service failures, timeouts, conflicts
- **Bulk Operation Edge Cases**: Empty batches, oversized operations
- **Malformed Input Handling**: Invalid data structures and formats
- **Memory Pressure Testing**: Large data sets and resource constraints

**Key Validations:**
- System handles all special characters and Unicode correctly
- Boundary conditions are managed safely
- System recovers from various error scenarios
- Bulk operations handle edge cases gracefully
- Invalid inputs are rejected with appropriate errors
- System remains stable under memory pressure

## Running the Tests

### Individual Test Suites
```bash
# Core integration tests
npm run test tests/integration/handlers/handler-registry-integration.test.ts
npm run test tests/integration/handlers/unified-handler-factory-integration.test.ts
npm run test tests/integration/handlers/cross-module-integration.test.ts

# End-to-end workflow tests
npm run test tests/integration/handlers/end-to-end-handler-workflows.test.ts
npm run test tests/integration/handlers/real-world-service-integration.test.ts

# Performance and stress tests
npm run test tests/integration/handlers/performance-benchmarks.test.ts
npm run test tests/integration/handlers/handler-load-and-stress.test.ts

# Edge case and regression tests
npm run test tests/integration/handlers/edge-cases-and-regression.test.ts
npm run test tests/integration/handlers/error-propagation-integration.test.ts

# Run with coverage
npm run test:coverage tests/integration/handlers/

# Run in watch mode for development
npm run test:watch tests/integration/handlers/
```

### Test Categories
```bash
# Run all core functionality tests
npm run test tests/integration/handlers/handler-registry-integration.test.ts \
              tests/integration/handlers/unified-handler-factory-integration.test.ts \
              tests/integration/handlers/cross-module-integration.test.ts

# Run all end-to-end workflow tests
npm run test tests/integration/handlers/end-to-end-handler-workflows.test.ts \
              tests/integration/handlers/real-world-service-integration.test.ts

# Run all performance tests
npm run test tests/integration/handlers/performance-benchmarks.test.ts \
              tests/integration/handlers/handler-load-and-stress.test.ts

# Run all edge case tests
npm run test tests/integration/handlers/edge-cases-and-regression.test.ts \
              tests/integration/handlers/error-propagation-integration.test.ts
```

### All Handler Integration Tests
```bash
# Run all handler integration tests
npm run test tests/integration/handlers/

# Run with detailed output
npm run test tests/integration/handlers/ -- --reporter=verbose

# Run with performance timing
npm run test tests/integration/handlers/ -- --reporter=default --timeout=60000

# Run sequentially for accurate performance measurements
npm run test tests/integration/handlers/ -- --pool=forks --poolOptions.forks.singleFork=true
```

### Extended Performance Testing
```bash
# Run comprehensive performance benchmarks
npm run test tests/integration/handlers/performance-benchmarks.test.ts -- --timeout=120000

# Run load and stress tests
npm run test tests/integration/handlers/handler-load-and-stress.test.ts -- --timeout=300000

# Run with memory profiling
node --max-old-space-size=4096 node_modules/.bin/vitest run \
  tests/integration/handlers/handler-load-and-stress.test.ts

# Run performance tests with extended monitoring
PERFORMANCE_LOGGING=true npm run test tests/integration/handlers/performance-benchmarks.test.ts
```

## Test Configuration

### Environment Variables
```bash
# Enable detailed performance logging
PERFORMANCE_LOGGING=true npm run test:integration

# Set test timeout for long-running benchmarks
TEST_TIMEOUT=60000 npm run test:integration

# Enable debug logging
DEBUG=true npm run test:integration
```

### Vitest Configuration
The tests use the project's Vitest configuration with these specific settings:
- **Test Environment**: Node.js for integration tests
- **Timeout**: Extended timeouts for performance tests
- **Concurrency**: Controlled concurrency for accurate benchmarking
- **Mocking**: Real service integration with minimal mocking

## Expected Results

### Performance Improvements
The comprehensive test suite should demonstrate these performance improvements:

**Core Performance Metrics**:
- **Response Time**: 20-40% faster response times across all operations
- **Cache Hit Rate**: 80%+ cache hit rate for read operations
- **Memory Usage**: 10-25% reduction in memory usage with stable patterns
- **Concurrent Throughput**: 30-50% better concurrent operation handling

**Load Testing Metrics**:
- **Sustained Load**: Handle 50+ operations per second consistently
- **Peak Load**: Handle 100+ concurrent operations without failures
- **Memory Stability**: No memory leaks over 1000+ operations
- **Error Recovery**: 95%+ success rate during error simulation scenarios

**Real-World Workflow Performance**:
- **Contact Creation Workflow**: Complete 6-step workflow in <200ms
- **Deduplication Processing**: Vector similarity matching in <50ms
- **Company Intelligence**: Company extraction and linking in <100ms
- **Bulk Operations**: Process 100+ items in <5 seconds

### Quality Metrics

**Test Coverage**:
- **Integration Scenarios**: 95%+ coverage of integration workflows
- **Edge Cases**: 90%+ coverage of boundary conditions and special cases
- **Error Scenarios**: 100% of error paths tested and validated
- **Performance Scenarios**: All critical performance paths benchmarked

**Reliability Metrics**:
- **Zero Unhandled Errors**: No crashes or unhandled exceptions
- **Graceful Degradation**: System remains stable under all test conditions
- **Data Consistency**: 100% data integrity maintained across services
- **Backward Compatibility**: All existing API patterns continue to work

### Comprehensive Validation Criteria

✅ **Core Functionality**:
- All handler registration and IPC communication works correctly
- CRUD operations execute successfully with proper validation
- Service integration maintains data consistency

✅ **End-to-End Workflows**:
- Complete contact creation workflow with deduplication
- Company intelligence extraction and linking
- Cross-service data synchronization and consistency

✅ **Performance and Scalability**:
- Measurable performance improvements over legacy implementations
- System handles concurrent load gracefully
- Memory usage remains stable under sustained operations
- Cache integration provides significant performance benefits

✅ **Error Handling and Recovery**:
- Robust error propagation through all system layers
- Graceful recovery from transient failures
- Proper error context and debugging information
- System stability maintained during error conditions

✅ **Edge Cases and Boundaries**:
- Special characters and Unicode handled correctly
- Boundary values processed safely
- Malformed inputs rejected appropriately
- System remains stable under extreme conditions

✅ **Real-World Integration**:
- Actual database operations with transaction integrity
- Service lifecycle management works correctly
- Dependency injection and service resolution functions properly
- Performance acceptable with real service implementations

### Success Thresholds

**Must Pass (Blocking)**:
- ✅ All core functionality tests pass
- ✅ No performance regressions detected
- ✅ Error handling covers all scenarios
- ✅ Data consistency maintained

**Should Pass (Warning)**:
- ✅ Performance improvements meet targets
- ✅ Load tests complete successfully
- ✅ Edge cases handled gracefully
- ✅ Memory usage optimized

**May Pass (Informational)**:
- 📊 Extended performance benchmarks
- 📊 Stress test limits identified
- 📊 Memory pressure thresholds documented
- 📊 Optimization opportunities noted  

## Troubleshooting

### Common Issues

**Timeout Errors**
```bash
# Increase timeout for performance tests
npm run test:integration tests/integration/handlers/ -- --timeout=60000
```

**Memory Issues**
```bash
# Run tests with increased Node.js memory
node --max-old-space-size=4096 node_modules/.bin/vitest run tests/integration/handlers/
```

**Mock Service Issues**
```bash
# Verify mock services are properly initialized
DEBUG=true npm run test:integration tests/integration/handlers/handler-registry-integration.test.ts
```

### Performance Debugging

**Enable Performance Logging**
```javascript
// Add to test setup
console.log = vi.fn(); // Disable during benchmarks
process.env.PERFORMANCE_LOGGING = 'true';
```

**Memory Profiling**
```bash
# Run with memory profiling
node --inspect node_modules/.bin/vitest run tests/integration/handlers/performance-benchmarks.test.ts
```

## Contributing

When adding new integration tests:

1. **Follow Naming Convention**: `*-integration.test.ts`
2. **Use Real Services**: Minimize mocking, use real service instances
3. **Include Performance Tests**: Add timing and memory measurements
4. **Test Error Scenarios**: Include comprehensive error testing
5. **Document Expected Results**: Clear success criteria
6. **Add Cleanup**: Proper beforeEach/afterEach cleanup

### Test Template
```typescript
describe('New Integration Test', () => {
  let fakeIpc: ReturnType<typeof createFakeIpc>;
  let mockServices: Services;

  beforeEach(() => {
    fakeIpc = createFakeIpc();
    mockServices = createTestServices();
  });

  afterEach(() => {
    vi.clearAllMocks();
    // Cleanup resources
  });

  it('should validate integration scenario', async () => {
    // Setup
    // Execute
    // Validate
    expect(result).toBeDefined();
  });
});
```

## Integration with CI/CD

These tests are integrated into the CI/CD pipeline:
- **Pull Requests**: All integration tests must pass
- **Performance Gates**: Performance regressions block deployment
- **Coverage Reports**: Integration coverage reported separately
- **Benchmark Tracking**: Performance trends tracked over time

The integration tests serve as the final validation that the refactored handler system maintains functionality while improving performance and maintainability.