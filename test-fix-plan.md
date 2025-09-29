# PersonalFlow Test Suite Fix Plan

## Overview
This document tracks the systematic fix of PersonalFlow's test suite to align with the Knowledge Graph architecture and modern Vitest testing practices.

## Test Status

### ✅ Fixed Tests (Passing)

1. **CompanyIntelligencePanel.test.tsx** - 16/16 tests passing
   - Fixed missing Dialog components in UI mock
   - Implemented proper vi.hoisted() for mock functions
   - Updated test patterns to match Knowledge Graph architecture
   - All rendering, interaction, and state tests working

### 🔧 Partially Fixed Tests

2. **EntityService.integration.test.ts** - 14/18 tests passing
   - Created centralized KG service mocks (`tests/helpers/kg-service-mocks.ts`)
   - Fixed database interface mocking issues
   - Core CRUD operations testing properly
   - **Remaining Issues**: JSON parsing expectations, SQL query patterns

### ❌ Failing Tests (Need Fixes)

3. **ContactIntelligencePanel.test.tsx** - All tests failing
   - **Issue**: Similar Dialog component mocking issues
   - **Fix**: Apply same pattern as CompanyIntelligencePanel

4. **Error Propagation Integration Tests** - Multiple failures
   - **Issue**: Complex validation layer expectations
   - **Fix**: Update to match current service architecture

5. **SearchService.integration.test.ts** - Database interface issues
   - **Issue**: FTS initialization failing with mock DB
   - **Fix**: Enhance mock database to support FTS methods

6. **Other KG Service Tests** - Various database mocking issues
   - **Issue**: Need consistent mock implementation
   - **Fix**: Apply centralized mock pattern

## Fix Methodology

### 1. Component Test Pattern
```typescript
// Use vi.hoisted() for proper mock hoisting
const { mockFunctions } = vi.hoisted(() => ({
  mockFunctions: vi.fn()
}));

// Comprehensive UI component mocking with Dialog support
vi.mock('path/to/ui', () => ({
  Dialog: ({ children, open, onOpenChange }) => open ? <div>{children}</div> : null,
  DialogContent: ({ children }) => <div>{children}</div>,
  // ... other components
}));
```

### 2. Service Test Pattern
```typescript
// Use centralized mocks for consistency
import { setupServiceWithMocks } from '../../../tests/helpers/kg-service-mocks';

const { service, mocks } = await setupServiceWithMocks(ServiceClass);
```

### 3. Database Mock Pattern
```typescript
// Enhanced database mock with full better-sqlite3 interface
const mockDatabase = {
  db: {
    prepare: vi.fn(() => mockPreparedStatement),
    exec: vi.fn(), // For FTS initialization
    pragma: vi.fn().mockReturnValue([]),
    transaction: vi.fn().mockImplementation(fn => fn())
  }
};
```

## Next Steps

### Phase 1: Complete Core Service Tests
1. **SearchService** - Fix FTS mocking issues
2. **RelationshipService** - Update database mocks
3. **IntelligenceService** - Fix AI service dependencies
4. **WorkflowService** - Update business logic tests

### Phase 2: Component Test Completion
1. **ContactIntelligencePanel** - Apply Dialog fix pattern
2. **Other Component Tests** - Systematic UI mock updates
3. **Hook Tests** - Update to match KG patterns

### Phase 3: Integration Test Fixes
1. **Error Propagation Tests** - Align with service architecture
2. **Handler Integration Tests** - Update IPC patterns
3. **End-to-End Workflows** - Complete user journey tests

## Architecture Alignment

### Knowledge Graph Services (7 Core)
- ✅ EntityService - Mostly working
- 🔧 RelationshipService - Needs database mock fixes
- 🔧 SearchService - FTS initialization issues
- ❌ IntelligenceService - AI dependencies need mocking
- ❌ WorkflowService - Business logic test updates
- ❌ SettingsService - Simple, should be quick fix
- ❌ UserService - Authentication mock requirements

### Test Coverage Goals
- **Unit Tests**: 80%+ coverage on all KG services
- **Integration Tests**: All handler workflows covered
- **Component Tests**: All UI components with user interaction paths
- **E2E Tests**: Core user journeys (create contact, search, etc.)

## Files Modified
- ✅ `tests/unit/renderer/components/CompanyIntelligencePanel.test.tsx`
- ✅ `tests/helpers/kg-service-mocks.ts` (created)
- 🔧 `src/services/kg/__tests__/EntityService.integration.test.ts`

## Files To Fix
- `tests/unit/renderer/components/ContactIntelligencePanel.test.tsx`
- `tests/integration/handlers/error-propagation-integration.test.ts`
- `src/services/kg/__tests__/SearchService.integration.test.ts`
- All other KG service tests

## Success Metrics
- [ ] All component tests passing (0 failures)
- [ ] All KG service tests passing (core business logic)
- [ ] Integration tests covering error handling
- [ ] 80%+ test coverage on critical paths
- [ ] CI/CD pipeline passing consistently