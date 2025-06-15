# PersonalFlow CRM - Test Coverage Action Plan

## Executive Summary

✅ **Fixed Critical Issue**: ThemeManager circular reference resolved - test coverage collection now works  
❌ **Current Coverage**: ~28% overall, well below target of 70%  
🎯 **Goal**: Achieve 70% test coverage with reliable, maintainable tests

## Current Status

### ✅ What's Working
- Multi-project Jest configuration is excellent
- Test infrastructure is properly set up
- Coverage collection is now functional
- Basic i18n test structure created

### ❌ Critical Issues Identified
1. **i18n Tests Failing**: 10/23 tests failing due to mocking issues
2. **Missing Service Tests**: Core services like DatabaseService, ContactService lack coverage
3. **Component Test Gaps**: Major UI components untested
4. **TypeScript Errors**: 263 errors blocking reliable test execution

## Immediate Action Plan (Next 2 Weeks)

### Phase 1: Fix Critical Test Infrastructure (Days 1-3)

#### 1.1 Fix i18n Test Mocking
```bash
# Current issue: SettingsService mock not working properly
# Fix: Update i18n test to properly mock the service integration
```

**Action Items:**
- [ ] Fix SettingsService mock in i18n tests
- [ ] Add missing translation keys to test files
- [ ] Ensure i18n initialization works in test environment

#### 1.2 Address TypeScript Errors
```bash
# Priority: Fix logger parameter type errors (most common)
# These are blocking reliable test execution
```

**Action Items:**
- [ ] Fix logger.error() parameter type issues (163 instances)
- [ ] Resolve database service type mismatches
- [ ] Fix knowledge graph service type errors

### Phase 2: Core Service Test Coverage (Days 4-7)

#### 2.1 DatabaseService Tests (CRITICAL)
```typescript
// Target: 85% coverage for critical database operations
describe('DatabaseService', () => {
  describe('Connection Management', () => {
    test('should initialize database with encryption');
    test('should handle connection failures gracefully');
  });
  
  describe('CRUD Operations', () => {
    test('should create records with validation');
    test('should update records atomically');
    test('should delete with cascade handling');
  });
});
```

#### 2.2 ContactService Tests
```typescript
// Target: 80% coverage for contact management
describe('ContactService', () => {
  test('should create contact with validation');
  test('should update contact preserving relationships');
  test('should handle duplicate email detection');
  test('should integrate with knowledge graph');
});
```

#### 2.3 SettingsService Tests
```typescript
// Target: 75% coverage for settings persistence
describe('SettingsService', () => {
  test('should persist language settings');
  test('should handle encryption key storage');
  test('should validate setting values');
});
```

### Phase 3: Component Test Coverage (Days 8-10)

#### 3.1 Critical UI Components
```typescript
// AddContactModal - Recently updated with i18n
describe('AddContactModal', () => {
  test('should display form in selected language');
  test('should validate required fields');
  test('should handle form submission');
});

// Dashboard - Core user interface
describe('Dashboard', () => {
  test('should display contact metrics');
  test('should handle loading states');
  test('should navigate to detail views');
});

// Settings - Language switching functionality
describe('Settings', () => {
  test('should change language immediately');
  test('should persist language preference');
  test('should update UI translations');
});
```

### Phase 4: Integration Tests (Days 11-14)

#### 4.1 End-to-End Workflows
```typescript
describe('Contact Management Workflow', () => {
  test('should create, edit, and delete contact');
  test('should import contacts from CSV');
  test('should sync with knowledge graph');
});

describe('i18n Integration', () => {
  test('should persist language across app restart');
  test('should update all UI elements on language change');
});
```

## Specific Test Files to Create

### Priority 1 (Week 1)
```
tests/unit/services/DatabaseService.test.ts
tests/unit/services/ContactService.test.ts  
tests/unit/services/SettingsService.test.ts
tests/unit/components/AddContactModal.test.tsx
tests/unit/components/Dashboard.test.tsx
```

### Priority 2 (Week 2)
```
tests/unit/components/Settings.test.tsx
tests/unit/components/Sidebar.test.tsx
tests/integration/i18n.integration.test.ts
tests/integration/contact-workflow.test.ts
```

## Coverage Targets by Component

| Component | Current | Target | Priority |
|-----------|---------|--------|----------|
| i18n | 28% | 80% | HIGH |
| DatabaseService | 0% | 85% | CRITICAL |
| ContactService | 0% | 80% | HIGH |
| SettingsService | 0% | 75% | HIGH |
| UI Components | ~40% | 60% | MEDIUM |
| Integration | ~30% | 70% | MEDIUM |

## Test Quality Standards

### 1. Test Structure
```typescript
describe('ComponentName', () => {
  describe('when specific condition', () => {
    test('should have expected behavior', () => {
      // Arrange: Set up test data and mocks
      // Act: Execute the functionality
      // Assert: Verify the results
    });
  });
});
```

### 2. Mock Management
```typescript
// Use consistent mock factories
const createMockContact = (overrides = {}) => ({
  id: 'test-id',
  name: 'Test User',
  email: 'test@example.com',
  ...overrides
});

// Clean up mocks between tests
beforeEach(() => {
  jest.clearAllMocks();
});
```

### 3. Async Testing
```typescript
// Proper async/await handling
test('should handle async operations', async () => {
  const result = await service.asyncMethod();
  expect(result).toEqual(expectedValue);
});

// Promise rejection testing
test('should handle errors gracefully', async () => {
  await expect(service.failingMethod()).rejects.toThrow('Expected error');
});
```

## Monitoring and Success Metrics

### Daily Metrics
- [ ] Test pass rate > 95%
- [ ] Coverage increase > 2% per day
- [ ] TypeScript errors decreasing

### Weekly Goals
- [ ] Week 1: Fix infrastructure, achieve 50% service coverage
- [ ] Week 2: Add component tests, achieve 60% overall coverage
- [ ] Week 3: Integration tests, achieve 70% overall coverage

### Quality Gates
- [ ] All tests must pass before merging
- [ ] Coverage cannot decrease
- [ ] New features require 80% test coverage

## Tools and Commands

### Running Tests
```bash
# Run all tests
npm test

# Run specific test suites
npm run test:services
npm run test:renderer
npm run test:integration

# Run with coverage
npm run test:coverage

# Watch mode for development
npm run test:watch
```

### Coverage Analysis
```bash
# Generate detailed coverage report
npm run test:coverage -- --verbose

# Coverage for specific files
npm run test:coverage -- --collectCoverageFrom="src/services/**/*.ts"

# Open coverage report in browser
open coverage/lcov-report/index.html
```

## Risk Mitigation

### High-Risk Areas
1. **Database Operations**: Critical for data integrity
2. **i18n System**: Recently implemented, needs validation
3. **Contact Management**: Core business logic

### Mitigation Strategies
- Start with highest-risk components
- Use property-based testing for complex logic
- Implement integration tests for critical workflows
- Set up coverage monitoring in CI/CD

## Success Criteria

### Short-term (2 weeks)
- [ ] All critical test infrastructure issues resolved
- [ ] i18n tests passing with 80% coverage
- [ ] Core services have 70%+ coverage
- [ ] TypeScript errors reduced by 80%

### Medium-term (1 month)
- [ ] Overall test coverage > 70%
- [ ] All major UI components tested
- [ ] Integration test suite established
- [ ] Test execution time < 30 seconds

### Long-term (3 months)
- [ ] Coverage > 80% maintained
- [ ] Test reliability > 99%
- [ ] Automated coverage reporting
- [ ] Performance regression testing

## Next Steps

1. **Start immediately** with fixing i18n test mocking issues
2. **Prioritize** DatabaseService and ContactService tests
3. **Set up** daily coverage monitoring
4. **Review progress** weekly and adjust priorities
5. **Document** test patterns for team consistency

This plan provides a clear roadmap to achieve reliable, comprehensive test coverage while maintaining development velocity and code quality. 