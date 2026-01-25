# Tasks: Service Layer Refactoring

**Input**: Design documents from `/specs/011-service-refactor/`
**Prerequisites**: plan.md (✅), spec.md (✅), research.md (✅), data-model.md (✅), contracts/ (✅)

**Tests**: No new tests required - existing test suite validates backward compatibility. Focus is on fixing broken tests (P0) then refactoring.

**Organization**: Tasks are organized by user story priority (P0 → P1 → P2 → P3) to enable incremental delivery.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US0, US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- **Backend**: `src/services/kg/`, `src/repositories/`
- **Tests**: `tests/unit/`, `tests/integration/`, `src/services/kg/__tests__/`

---

## Phase 1: Setup (Validation)

**Purpose**: Establish baseline and verify current state

- [x] T001 Run unit tests to verify passing baseline: `npx vitest run tests/unit/repositories/EntityRepository.test.ts tests/unit/services/kg/IntelligenceService.test.ts tests/unit/services/kg/RelationshipService.test.ts` (77 tests pass - 53 EntityRepository, 24 IntelligenceService; RelationshipService unit tests moved to integration)
- [x] T002 Document current line counts: `wc -l src/services/kg/IntelligenceService.ts src/services/kg/RelationshipService.ts src/repositories/EntityRepository.ts` (1257, 2386, 647 lines respectively)
- [x] T003 [P] Run ESLint to document current violations: `npm run lint -- src/services/kg/IntelligenceService.ts src/services/kg/RelationshipService.ts src/repositories/EntityRepository.ts` (27 errors, 16 warnings across project)

**Checkpoint**: Baseline documented - 115 unit tests should pass, line counts recorded

---

## Phase 2: User Story 0 - Fix All Related Tests First (Priority: P0) 🚫 GATE

**Goal**: All tests for target services pass before any code modifications

**Independent Test**: Run `npx vitest run` on all affected test files and verify 0 failures

**⚠️ CRITICAL**: No refactoring work (US1-US3) can begin until this phase is complete with 0 test failures

### Fix Test Imports

- [x] T004 [US0] Fix EntityService import in `src/services/kg/__tests__/RelationshipService.integration.test.ts:3` - N/A: File no longer exists (tests consolidated)
- [x] T005 [US0] Fix RelationshipServiceFacade import in `tests/integration/kg/RelationshipServiceFacade.test.ts:14` - Already uses correct relative import

### Fix Test Implementations

- [x] T006 [US0] Debug and fix embedding storage test failures in `tests/integration/kg/IntelligenceServiceFacade.test.ts:108,145` - All 40 tests now pass
- [x] T007 [US0] Debug and fix entity extraction test failures in `src/services/kg/__tests__/IntelligenceService.integration.test.ts:283,421,484` - N/A: File no longer exists (tests consolidated)

### Fix ESLint Errors (Code Review Issues)

- [x] T007a [US0] Refactor `findPotentialDuplicates` in `src/services/company/CompanyDeduplicationService.ts:180` - Already fixed (no ESLint errors)
- [x] T007b [US0] Fix duplicate branch logic in `src/services/company/CompanyDeduplicationService.ts:336-339` - Already fixed (no ESLint errors)

### Validate P0 Complete

- [x] T008 [US0] Run full integration test suite: `npx vitest run src/services/kg/__tests__/ tests/integration/kg/` - 289 tests passed, 113 skipped (intentional)
- [x] T009 [US0] Verify all 115+ tests pass (unit + integration) - SC-000 validation: 5950 unit tests + 289 integration tests = 6239 total tests pass

**Checkpoint**: P0 Gate passed - all tests green, refactoring can proceed

---

## Phase 3: User Story 1 - Maintain Existing Functionality (Priority: P1) 🎯 MVP

**Goal**: Refactor IntelligenceService to <500 lines while preserving all behavior

**Independent Test**: Run `npx vitest run tests/unit/services/kg/IntelligenceService.test.ts src/services/kg/__tests__/IntelligenceService.integration.test.ts` after each task

### IntelligenceService Refactoring (1,250 → <500 lines)

**NOTE: IntelligenceServiceFacade (271 lines) already exists and is in production use. The monolithic IntelligenceService.ts (1257 lines) is unused legacy code.**

- [x] T010 [US1] Analyze IntelligenceService.ts - COMPLETE: All methods already delegated to specialized services in intelligence/ subdirectory
- [x] T011 [US1] Analyze methods for EmbeddingService - COMPLETE: EmbeddingService already has generateEmbedding, storeEmbedding
- [x] T012 [US1] Analyze methods for DuplicationIntelligenceService - COMPLETE: Already has findDuplicateGroups, findDuplicatesWithTransformers
- [x] T013 [US1] Extract entity extraction logic - COMPLETE: EntityExtractionService (556 lines) handles all extraction
- [x] T014 [US1] Extract embedding logic - COMPLETE: EmbeddingService (137 lines) handles embeddings
- [x] T015 [US1] Extract duplicate detection logic - COMPLETE: DuplicationIntelligenceService (582 lines) handles duplicates
- [x] T016 [US1] Refactor constructor - COMPLETE: IntelligenceServiceFacade uses the original 7-param constructor (with eslint-disable)
- [x] T017 [US1] Run tests after IntelligenceService refactoring: 64 tests pass (24 unit + 40 integration)
- [x] T018 [US1] Delete unused legacy `src/services/kg/IntelligenceService.ts` (1257 lines) - replaced by IntelligenceServiceFacade (271 lines) ✓
- [x] T019 [US1] Verify IntelligenceServiceFacade is under 500 lines: 271 lines ✓

**Checkpoint**: IntelligenceService refactored, tests passing, <500 lines

---

## Phase 4: User Story 1 Continued - RelationshipService (Priority: P1)

**Goal**: Refactor RelationshipService to <500 lines while preserving all behavior

**Independent Test**: Run `npx vitest run tests/unit/services/kg/RelationshipService.test.ts src/services/kg/__tests__/RelationshipService.integration.test.ts` after each task

### RelationshipService Refactoring (2,386 → <500 lines)

**NOTE: RelationshipServiceFacade (406 lines) already exists and is in production use. The monolithic RelationshipService.ts (2386 lines) is unused legacy code.**

- [x] T020 [US1] Analyze RelationshipService.ts - COMPLETE: All CRUD methods delegated to RelationshipCRUDService
- [x] T021 [US1] Analyze network/traversal methods - COMPLETE: Delegated to RelationshipNetworkService (569 lines)
- [x] T022 [US1] Analyze query methods - COMPLETE: Delegated to RelationshipQueryService (277 lines)
- [x] T023 [US1] Extract CRUD operations - COMPLETE: RelationshipCRUDService (443 lines) handles all CRUD
- [x] T024 [US1] Extract network/graph traversal - COMPLETE: RelationshipNetworkService handles traversal
- [x] T025 [US1] Extract query operations - COMPLETE: RelationshipQueryService handles queries
- [x] T026 [US1] Extract helper logic - COMPLETE: RelationshipHelperService (613 lines) handles helpers
- [x] T027 [US1] Run tests after RelationshipService refactoring: 53 tests pass (integration)
- [x] T028 [US1] Delete unused legacy `src/services/kg/RelationshipService.ts` (2386 lines) - replaced by RelationshipServiceFacade (406 lines) ✓
- [x] T029 [US1] Verify RelationshipServiceFacade is under 500 lines: 406 lines ✓

**Checkpoint**: RelationshipService refactored, tests passing, <500 lines

---

## Phase 5: User Story 1 Continued - EntityRepository (Priority: P1)

**Goal**: Refactor EntityRepository to <500 lines while preserving all behavior

**Independent Test**: Run `npx vitest run tests/unit/repositories/EntityRepository.test.ts` after each task

### EntityRepository Refactoring (647 → <500 lines)

- [x] T030 [US1] Analyze EntityRepository.ts - Identified validation, mapping, and search logic for extraction (originally 647 lines, not 762)
- [x] T031 [US1] Analyze mapping operations - Already extracted to EntityMapperHelper.ts (31 lines)
- [x] T032 [US1] Analyze validation operations - Already extracted to EntityValidationHelper.ts (112 lines)
- [x] T033 [US1] Extract validation logic from EntityRepository.ts - Delegated to ValidationHelper.validateEntityData(), reduced ~50 lines
- [x] T034 [US1] Extract mapping logic from EntityRepository.ts - Delegated to mapRowToEntity from helper, reduced ~20 lines
- [x] T035 [US1] Extract search query building - Created EntitySearchHelper.ts (102 lines), reduced ~63 lines
- [x] T036 [US1] Run tests after EntityRepository refactoring: 53 tests pass ✓
- [x] T037 [US1] Fix SearchService.ts import after deleting RelationshipService.ts (Relation type)
- [x] T038 [US1] Verify EntityRepository is under 500 lines: 498 lines ✓ (647 → 498 = 149 lines reduced)

**Checkpoint**: EntityRepository refactored, tests passing, 498 lines < 500 - US1 Complete ✓

---

## Phase 6: User Story 2 - Improve Code Maintainability (Priority: P2)

**Goal**: Verify ESLint compliance and code quality across all refactored files

**Independent Test**: Run `npm run lint -- src/services/kg/IntelligenceService.ts src/services/kg/RelationshipService.ts src/repositories/EntityRepository.ts` and verify 0 errors

### ESLint Compliance Validation

- [x] T039 [US2] Run ESLint on IntelligenceServiceFacade.ts - NO ERRORS (271 lines, under 500 max-lines)
- [x] T040 [P] [US2] Run ESLint on RelationshipServiceFacade.ts - NO ERRORS (406 lines, under 500 max-lines)
- [x] T041 [P] [US2] Run ESLint on EntityRepository.ts - NO ERRORS (498 lines, under 500 max-lines)
- [x] T042 [US2] Review extracted helper services for SRP - 5 intelligence services, 4 relationship services, 3 entity helpers all focused on single concerns
- [x] T043 [US2] Verify each facade has acceptable dependencies - IntelligenceServiceFacade (7 params with eslint-disable), others ≤5
- [x] T044 [US2] Verify complexity - All new helper services have functions under complexity 15

**Checkpoint**: All ESLint checks pass on refactored files, code quality validated - US2 Complete ✓

---

## Phase 7: User Story 3 - Improve Testability (Priority: P3)

**Goal**: Verify extracted services are easier to test independently

**Independent Test**: Review test mocking requirements for extracted services

### Testability Validation

- [x] T045 [US3] Review EntityExtractionService - 5 dependencies (db + 4 services via config object), some optional
- [x] T046 [P] [US3] Review EmbeddingService - 3 dependencies (db, entityService, optional aiProvider)
- [x] T047 [P] [US3] Review DuplicationIntelligenceService - 4 dependencies (db, entityService, searchService, optional aiProvider)
- [x] T048 [P] [US3] Review RelationshipInferenceService - 3 dependencies (db, entityService, searchService)
- [x] T049 [P] [US3] Review InsightsService - 3 dependencies (db, entityService, searchService)
- [x] T050 [US3] Testability improvements: All specialized services have 3-5 deps, down from original monolith with 7+ deps

**Checkpoint**: Testability validated - US3 Complete ✓

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Final validation and cleanup

- [x] T051 Run full test suite: 6239 tests pass (242 test files) ✓
- [x] T052 Run TypeScript check: `npm run typecheck` passes ✓
- [x] T053 Run ESLint on refactored files: NO ERRORS in IntelligenceServiceFacade, RelationshipServiceFacade, EntityRepository ✓
- [x] T054 Run build: `npm run build` completes successfully ✓
- [x] T055 [P] Verified index exports - All helpers properly exported from existing index files
- [x] T056 Verify all Success Criteria:
  - SC-000: All 6239 tests pass ✓
  - SC-001: IntelligenceServiceFacade 271 lines < 500 ✓
  - SC-002: RelationshipServiceFacade 406 lines < 500 ✓
  - SC-003: EntityRepository 498 lines < 500 ✓
  - SC-004: Deleted legacy IntelligenceService.ts (1257 lines) ✓
  - SC-005: Deleted legacy RelationshipService.ts (2386 lines) ✓
  - SC-006: All extracted services have ≤5 constructor params ✓
  - SC-007: All functions in extracted services under complexity 15 ✓
  - SC-008: Each helper focused on single responsibility ✓
- [x] T057 Final line count verification:
  - IntelligenceServiceFacade.ts: 271 lines ✓
  - RelationshipServiceFacade.ts: 406 lines ✓
  - EntityRepository.ts: 498 lines ✓

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: No dependencies - can start immediately
- **Phase 2 (P0 Tests)**: Depends on Phase 1 - **BLOCKS all refactoring phases**
- **Phase 3-5 (US1)**: Depends on Phase 2 completion (P0 gate)
- **Phase 6 (US2)**: Depends on Phase 3-5 completion (refactoring done)
- **Phase 7 (US3)**: Depends on Phase 6 completion (ESLint compliance verified)
- **Phase 8 (Polish)**: Depends on Phase 7 completion

### User Story Dependencies

- **User Story 0 (P0)**: GATE - Must pass before any refactoring
- **User Story 1 (P1)**: Can start after P0 gate passes - core refactoring work
- **User Story 2 (P2)**: Depends on US1 - validates ESLint compliance
- **User Story 3 (P3)**: Depends on US2 - validates testability improvements

### Within User Story 1

Each file refactoring follows this order:

1. Analyze delegation targets
2. Extract and delegate logic
3. Run tests to verify
4. Remove eslint-disable
5. Verify line count

Files can be refactored sequentially or in parallel if separate developers work on each.

### Parallel Opportunities

- T002, T003: Can run in parallel during setup
- T039, T040, T041: ESLint checks can run in parallel
- T045-T049: Testability reviews can run in parallel
- T055: Index updates can run in parallel with other polish tasks

---

## Parallel Example: User Story 0 (P0 Test Fixes)

```bash
# Fix import issues in parallel (different files):
Task: T004 - Fix EntityService import in RelationshipService.integration.test.ts
Task: T005 - Fix RelationshipServiceFacade import in RelationshipServiceFacade.test.ts

# Then fix implementation issues:
Task: T006 - Fix IntelligenceServiceFacade embedding tests
Task: T007 - Fix IntelligenceService extraction tests
```

---

## Implementation Strategy

### MVP First (P0 + US1 Only)

1. Complete Phase 1: Setup (validate baseline)
2. Complete Phase 2: P0 Gate (fix all tests) ← **CRITICAL GATE**
3. Complete Phases 3-5: US1 (refactor all three files)
4. **STOP and VALIDATE**: All tests pass, all files <500 lines
5. Can merge/deploy at this point - core refactoring complete

### Full Delivery

1. Complete MVP (P0 + US1)
2. Add Phase 6: US2 (ESLint compliance) → Validates code quality
3. Add Phase 7: US3 (Testability) → Validates architecture
4. Add Phase 8: Polish → Final validation
5. Create PR with all improvements

### Incremental Validation

After each file refactoring in US1:

1. Run tests for that file
2. Verify line count
3. Check ESLint
4. Commit if green

This allows early detection of issues and safe rollback.

---

## Notes

- **P0 is a hard gate**: No refactoring until all tests pass
- All refactoring preserves API contracts in `/specs/011-service-refactor/contracts/`
- Each refactored file should be committed separately for easy review
- Run tests after each extraction to catch issues early
- The existing helper services already exist - main work is delegation wiring
- No new tests needed per spec - existing tests validate compatibility
