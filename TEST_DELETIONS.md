# Test Deletions - Knowledge Graph Optimization Test Suite

## Summary

This document tracks test files that should be deleted or refactored as part of the KG test suite optimization. The focus is on removing tests for deprecated pre-KG functionality and heavy mock-based tests that should be replaced with real database integration tests.

## Status

**Analysis Phase Complete** - Ready for deletion review

## Files Marked for Deletion

### 1. Deprecated Service Tests (Pre-KG Architecture)

#### tests/unit/services/ContactService.\*.test.ts

- **Files**:
  - `ContactService.backward-compatibility.test.ts`
  - `ContactService.core.test.ts`
  - `ContactService.europe.test.ts`
  - `ContactService.interface.test.ts`
- **Reason**: These test the old ContactService which has been replaced by KG EntityService + WorkflowService pattern
- **Replacement**:
  - Entity creation: `tests/unit/services/kg/EntityService.test.ts`
  - Workflow orchestration: `tests/unit/services/kg/WorkflowService.test.ts`
  - Integration: `tests/integration/kg/entity-service-cache.test.ts`
- **Impact**: ~400 tests removed
- **Action**: DELETE after verifying KG coverage

#### tests/unit/services/SimplifiedContactService.test.ts

- **Reason**: Deprecated service that predates KG architecture
- **Replacement**: `tests/unit/services/kg/WorkflowService.test.ts` covers simplified workflows
- **Impact**: ~50 tests removed
- **Action**: DELETE

#### tests/unit/services/ContactEmailMatcher.test.ts

- **Reason**: Matching logic now handled by KG SearchService
- **Replacement**: `tests/unit/services/kg/SearchService.test.ts` (Email Search section)
- **Impact**: ~30 tests removed
- **Action**: DELETE

### 2. Heavy Mock-Based Integration Tests

#### tests/integration/contact-retrieval.test.ts

- **Reason**: Uses excessive mocks instead of real database
- **Replacement**: `tests/integration/kg/entity-service-cache.test.ts` with real SQLite
- **Impact**: ~40 tests replaced
- **Action**: REFACTOR or DELETE

#### tests/integration/deduplication-scan-button.test.ts

- **Reason**: UI integration test with heavy mocking; should use E2E instead
- **Replacement**: E2E test with Playwright
- **Impact**: ~25 tests removed
- **Action**: DELETE (move to E2E)

### 3. Duplicate/Redundant Tests

#### tests/unit/services/ContactDeduplicationService.test.ts

- **Reason**: Deduplication now handled by WorkflowService + SearchService in KG
- **Replacement**:
  - `tests/unit/services/kg/WorkflowService.test.ts` (Entity Merging section)
  - `tests/unit/services/kg/SearchService.test.ts` (Duplicate Detection section)
- **Impact**: ~60 tests replaced
- **Action**: DELETE after verifying coverage

#### tests/unit/services/contact-merge-processor.test.ts

- **Reason**: Merge logic now in WorkflowService.mergeEntities
- **Replacement**: `tests/unit/services/kg/WorkflowService.test.ts`
- **Impact**: ~35 tests replaced
- **Action**: DELETE

#### tests/unit/services/duplicate-decision-engine.test.ts

- **Reason**: Decision logic now in WorkflowService
- **Replacement**: KG WorkflowService tests
- **Impact**: ~45 tests removed
- **Action**: DELETE

### 4. Obsolete Configuration Tests

#### tests/unit/services/config.deduplication.test.ts

- **Reason**: Old deduplication config; KG uses entity-based settings
- **Replacement**: `tests/unit/services/kg/ValidationService.test.ts` for config validation
- **Impact**: ~20 tests removed
- **Action**: DELETE

#### tests/unit/services/roger-fedrer-config.test.ts

- **Reason**: Specific test data that's no longer relevant
- **Replacement**: None needed
- **Impact**: ~10 tests removed
- **Action**: DELETE

### 5. Company Service Tests (Pre-KG)

#### tests/unit/services/company/\*.test.ts

- **Files**:
  - `CompanyExtractionService.test.ts`
  - `CompanyDeduplicationService.test.ts`
  - `CompanyIntelligenceCoordinator.test.ts`
  - (8 additional company service tests)
- **Reason**: Company is now an entity type in KG, not a separate service
- **Replacement**:
  - Entity operations: `tests/unit/services/kg/EntityService.test.ts`
  - Company workflows: `tests/unit/services/kg/CompanyWorkflowOrchestrator.test.ts`
  - Intelligence: `tests/unit/services/kg/IntelligenceService.test.ts` (if exists)
- **Impact**: ~350 tests replaced
- **Action**: DELETE after audit

## Deletion Workflow

### Phase 1: Verification (COMPLETE)

- [x] Audit existing test files
- [x] Identify deprecated functionality
- [x] Map to KG replacements

### Phase 2: Coverage Check (PENDING)

- [ ] Run coverage on KG tests to identify gaps
- [ ] Add missing tests to KG suite
- [ ] Verify no critical logic is lost

### Phase 3: Deletion (PENDING)

- [ ] Delete files marked for deletion
- [ ] Update test imports in CI/CD
- [ ] Update package.json test scripts if needed

### Phase 4: Validation (PENDING)

- [ ] Run full test suite
- [ ] Verify coverage remains above 60%
- [ ] Check CI/CD pipelines pass

## Estimated Impact

### Test Count Reduction

- **Before**: 2,726 tests (1,485 passing, 1,210 failing, 31 skipped)
- **After Cleanup**: ~1,800 tests (estimated)
- **Reduction**: ~900 obsolete tests removed

### Coverage Impact

- **Current**: Variable (many tests failing due to outdated code)
- **Target**: 60%+ for KG services, 70%+ for core EntityService/RelationshipService
- **Expected**: Improved coverage quality with real database tests

### Maintenance Impact

- **Current**: 300 test files
- **Target**: ~200 test files (focused on KG architecture)
- **Benefit**: Faster test runs, clearer test intent, less maintenance

## Notes

- All deletions should be done in a separate branch
- Keep git history for reference
- Some tests may need to be refactored rather than deleted if they test edge cases not covered in KG
- Review with team before final deletion

## Related Files

- `OPTIMIZATION_TESTS_SUMMARY.md` - New tests added for KG optimizations
- `/tests/unit/services/kg/` - New KG service tests
- `/tests/integration/kg/` - New KG integration tests with real database
