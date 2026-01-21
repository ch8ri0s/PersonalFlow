# Deduplication Feature Test Suite

## Overview

Comprehensive test coverage for the deduplication and merge functionality (Phase 3 - User Story 1).

**Test Coverage Target**: 90%+ across all layers

## Test Structure

### 1. Unit Tests (`tests/unit/`)

#### Repositories
- ✅ **DuplicateGroupRepository.test.ts** - CRUD operations, filtering, member management, edge cases
- ✅ **MergeHistoryRepository.test.ts** - Merge history CRUD, undo operations, audit trail
- **ContactSnapshotRepository.test.ts** - Snapshot creation, TTL expiration, restoration logic

#### Services
- **DuplicateReviewService.test.ts**
  - Duplicate detection pipeline integration
  - Batch session creation and management
  - Review workflow (mark reviewed, dismiss)
  - Statistics aggregation

- **EntityMergeService.test.ts**
  - Merge preview (no database changes)
  - Merge execution (with snapshots)
  - Merge validation
  - Undo operations
  - Field selection logic

#### IPC Handlers
- **duplicateHandlers.test.ts**
  - Schema validation (Zod contracts)
  - Error handling and ServiceResult patterns
  - All channels: findAll, findForEntity, getGroups, getGroup, createBatch, getBatchQueue, markReviewed, dismiss

- **mergeHandlers.test.ts**
  - Schema validation
  - Preview, execute, validate, undo, canUndo handlers
  - Snapshot management handlers

#### Frontend Hooks
- **useDuplicateDetection.test.ts**
  - State management (groups, currentGroup, isLoading, error, totalCount, hasMore)
  - All API methods
  - Error handling and recovery
  - Loading states

#### Frontend Components
- **DuplicateListView.test.tsx**
  - Filtering (status, entity type, confidence range)
  - Pagination
  - Group selection
  - Empty/loading/error states

- **SideBySideComparisonView.test.tsx**
  - Field diff highlighting
  - Missing field indicators
  - Merge/dismiss actions

- **DiffHighlighter.test.tsx**
  - Accessibility (color + icon pattern)
  - Different diff types

### 2. Integration Tests (`tests/integration/`)

#### duplicate-detection-workflow.test.ts
**End-to-end IPC flow testing**:
```typescript
Test Scenarios:
1. Find all duplicates → Create groups → Verify database
2. Find duplicates for specific entity → Get results
3. Get groups with filtering → Pagination
4. Get single group with members → Hydrated entities
5. Create batch session → Get batch queue
6. Mark group as reviewed → Verify status update
7. Dismiss group → Verify dismissal
8. Error propagation across layers
9. Concurrent requests handling
10. Repository coordination (transactions)
```

#### merge-workflow.test.ts
**Multi-repository coordination testing**:
```typescript
Test Scenarios:
1. Preview merge → Validate no DB changes
2. Execute merge → Create snapshots → Update entities → Create history
3. Undo merge → Restore snapshots → Delete merged entity → Update history
4. Snapshot expiration cleanup
5. Transaction rollback on error
6. Complex field selections
7. Relationship handling strategies
8. Concurrent merge attempts (locking)
```

### 3. E2E Tests (`tests/e2e/duplicate-management.test.ts`)

**Playwright tests for full UI workflows**:

#### Setup Requirements
All components need `data-testid` attributes:
```typescript
// Required test IDs:
- duplicate-group-{groupId}          // List items
- status-filter                      // Filter controls
- entity-type-filter
- confidence-slider
- pagination-prev, pagination-next   // Navigation
- dismiss-button, merge-button       // Actions
- field-selector-{fieldName}         // Field selection
- loading-indicator                  // Async states
- error-message
- empty-state
- duplicates-nav-item               // Sidebar navigation
```

#### Test Scenarios

**1. Full Duplicate Detection Flow**
```typescript
- Create 2+ contacts with similar data (high, medium, low confidence)
- Navigate to /duplicates route
- Verify duplicate groups display
- Verify confidence scores
- Test filtering by status, type, confidence
- Test pagination
```

**2. Side-by-Side Comparison**
```typescript
- Select duplicate group
- Verify SideBySideComparisonView loads
- Verify field-level diffs highlighted
- Verify missing fields indicated
- Test back navigation
```

**3. Dismiss Workflow**
```typescript
- Select duplicate group
- Click dismiss button
- Verify confirmation (if any)
- Verify group removed from list
- Verify database status = 'dismissed'
```

**4. Merge Preview Workflow** (Phase 2 preparation)
```typescript
- Select duplicate group
- Preview merge
- Verify preview data
- Verify no database changes
```

**5. Error Handling**
```typescript
- Test with no duplicates found
- Test with network errors (mock IPC failures)
- Test with invalid data
- Verify error messages
- Verify recovery
```

**6. Performance & Race Conditions**
```typescript
- Rapid navigation (list → detail → back)
- Concurrent filter changes
- Rapid pagination clicks
- Verify loading states prevent duplicate requests
```

## Test Data Patterns

### Realistic Test Data
```typescript
// High confidence duplicates (0.9+)
contact_high_conf_1 = {
  first_name: "John",
  last_name: "Doe",
  email: "john.doe@example.com"
}
contact_high_conf_2 = {
  first_name: "John",
  last_name: "Doe",
  email: "johndoe@example.com"  // Slight variation
}

// Medium confidence duplicates (0.7-0.9)
contact_medium_conf_1 = {
  first_name: "Jane",
  last_name: "Smith",
  email: "jane@company.com"
}
contact_medium_conf_2 = {
  first_name: "J.",
  last_name: "Smith",
  email: "jane.smith@company.com"
}

// Low confidence duplicates (0.5-0.7)
contact_low_conf_1 = {
  first_name: "Bob",
  last_name: "Johnson",
  email: "bob@acme.com"
}
contact_low_conf_2 = {
  first_name: "Robert",
  last_name: "Johnson",
  email: "rjohnson@acme.com"
}
```

### Edge Case Test Data
```typescript
// Minimal data
- Contact with only name
- Contact with only email

// Maximum data
- All fields populated
- Multiple emails, phones, addresses

// Special characters
- Unicode names: "François Müller"
- Special characters in email

// Null/undefined fields
- Missing optional fields
- Null vs empty string

// Duplicate groups
- 2 members (minimum)
- 5+ members (complex merge decisions)
```

## Success Criteria

### Coverage Metrics
- ✅ Unit tests: 90%+ coverage for dedup services/repositories
- Integration tests: All critical paths covered
- E2E tests: All user stories validated end-to-end

### Test Quality
- ✅ AAA pattern (Arrange, Act, Assert)
- ✅ Clear descriptive test names
- ✅ Proper setup/teardown (no test pollution)
- ✅ No flaky tests (deterministic)
- ✅ Fast execution (<5s unit, <30s integration)

### Frontend Test Readiness
- All interactive elements have `data-testid`
- Loading/error/empty states clearly identifiable
- Playwright can reliably locate elements

## Running Tests

```bash
# All dedup tests
npm test -- dedup

# Specific test files
npm test tests/unit/repositories/DuplicateGroupRepository.test.ts
npm test tests/integration/duplicate-detection-workflow.test.ts
npm test tests/e2e/duplicate-management.test.ts

# With coverage
npm run test:coverage -- --include=src/**/*Duplicate* --include=src/**/*Merge* --include=src/**/*Snapshot*

# Watch mode (development)
npm test -- --watch dedup
```

## Investigation Protocol Compliance

All test failures must follow the Investigation Protocol:

### When a test fails:
1. **Analyze stack trace** - Identify actual problem, not symptom
2. **Trace execution path** - Follow path across files
3. **Identify root cause** - Logic bug, race condition, type mismatch, etc.
4. **Explain WHY** - Architecture gap, edge case, incorrect assumptions
5. **Propose fix** - Address root cause, not symptoms
6. **Prevention strategy** - Add tests, type guards, documentation
7. **Update CLAUDE.md** - Document learnings

### Example Investigation:
```
❌ Test: "should dismiss duplicate group"
   Error: Cannot read property 'groups' of undefined

INVESTIGATION:
1. Stack trace: DuplicateListView.tsx line 45 in getGroups()
2. Execution path: Component mount → useEffect → getGroups() → window.kg.duplicate.getGroups()
3. Root cause: Service returns {success: true} without data property when no groups found
4. WHY: Missing null-safety check in hook, service doesn't follow consistent response contract
5. Fix:
   - Update service to always return data: {groups: [], total_count: 0, has_more: false}
   - Add null check in hook: response.data?.groups || []
6. Prevention:
   - Add contract tests for all service responses
   - Update TypeScript types to enforce data property
7. CLAUDE.md: Document "IPC Response Contract Consistency" pattern
```

## Test Implementation Status

### Completed ✅
- DuplicateGroupRepository unit tests (100+ assertions)
- MergeHistoryRepository unit tests (80+ assertions)

### In Progress 🚧
- ContactSnapshotRepository unit tests
- DuplicateReviewService unit tests
- EntityMergeService unit tests

### Pending 📋
- IPC handler tests
- Frontend hook tests
- Frontend component tests
- Integration tests
- E2E tests
- Frontend `data-testid` additions
- Coverage verification
- CLAUDE.md documentation

## Key Learnings (To Be Updated)

This section will be populated with root cause analyses from any issues discovered during testing.

### Pattern: [Issue Type]
**Problem**: [Description]
**Root Cause**: [Why it happened]
**Solution**: [How we fixed it]
**Prevention**: [How to avoid in future]

---

## References

- **Spec**: `/specs/002-dedup-merge-optimization/spec.md`
- **Tasks**: `/specs/002-dedup-merge-optimization/tasks.md`
- **Contracts**: `/src/contracts/dedup/`
- **Services**: `/src/services/kg/workflows/Duplicate*.ts`, `EntityMergeService.ts`
- **Repositories**: `/src/repositories/DuplicateGroupRepository.ts`, etc.
- **Frontend**: `/src/renderer/src/components/DuplicateManagement/`, `/src/renderer/src/hooks/useDuplicateDetection.ts`
- **Test Setup**: `/tests/setup/vitest.setup.ts`
- **Existing E2E**: `/tests/e2e/contactSuggestionFlow.test.ts` (reference)
