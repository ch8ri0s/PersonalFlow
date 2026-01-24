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

- [ ] T001 Run unit tests to verify passing baseline: `npx vitest run tests/unit/repositories/EntityRepository.test.ts tests/unit/services/kg/IntelligenceService.test.ts tests/unit/services/kg/RelationshipService.test.ts`
- [ ] T002 Document current line counts: `wc -l src/services/kg/IntelligenceService.ts src/services/kg/RelationshipService.ts src/repositories/EntityRepository.ts`
- [ ] T003 [P] Run ESLint to document current violations: `npm run lint -- src/services/kg/IntelligenceService.ts src/services/kg/RelationshipService.ts src/repositories/EntityRepository.ts`

**Checkpoint**: Baseline documented - 115 unit tests should pass, line counts recorded

---

## Phase 2: User Story 0 - Fix All Related Tests First (Priority: P0) 🚫 GATE

**Goal**: All tests for target services pass before any code modifications

**Independent Test**: Run `npx vitest run` on all affected test files and verify 0 failures

**⚠️ CRITICAL**: No refactoring work (US1-US3) can begin until this phase is complete with 0 test failures

### Fix Test Imports

- [ ] T004 [US0] Fix EntityService import in `src/services/kg/__tests__/RelationshipService.integration.test.ts:3` - change from `EntityService.types` to `EntityServiceFacade as EntityService`
- [ ] T005 [US0] Fix RelationshipServiceFacade import in `tests/integration/kg/RelationshipServiceFacade.test.ts:14` - use relative import instead of path alias

### Fix Test Implementations

- [ ] T006 [US0] Debug and fix embedding storage test failures in `tests/integration/kg/IntelligenceServiceFacade.test.ts:108,145`
- [ ] T007 [US0] Debug and fix entity extraction test failures in `src/services/kg/__tests__/IntelligenceService.integration.test.ts:283,421,484`

### Fix ESLint Errors (Code Review Issues)

- [ ] T007a [US0] Refactor `findPotentialDuplicates` in `src/services/company/CompanyDeduplicationService.ts:180` to reduce cognitive complexity from 48 to ≤15 - extract field scoring, confidence calculation, and match building into separate private methods
- [ ] T007b [US0] Fix duplicate branch logic in `src/services/company/CompanyDeduplicationService.ts:336-339` - both `if (highestConfidence >= 0.85)` and `else if (highestConfidence >= 0.7)` branches have identical code; differentiate behavior or consolidate

### Validate P0 Complete

- [ ] T008 [US0] Run full integration test suite: `npx vitest run src/services/kg/__tests__/ tests/integration/kg/`
- [ ] T009 [US0] Verify all 115+ tests pass (unit + integration) - SC-000 validation

**Checkpoint**: P0 Gate passed - all tests green, refactoring can proceed

---

## Phase 3: User Story 1 - Maintain Existing Functionality (Priority: P1) 🎯 MVP

**Goal**: Refactor IntelligenceService to <500 lines while preserving all behavior

**Independent Test**: Run `npx vitest run tests/unit/services/kg/IntelligenceService.test.ts src/services/kg/__tests__/IntelligenceService.integration.test.ts` after each task

### IntelligenceService Refactoring (1,250 → <500 lines)

- [ ] T010 [US1] Analyze IntelligenceService.ts and identify methods to delegate to EntityExtractionService in `src/services/kg/intelligence/EntityExtractionService.ts`
- [ ] T011 [US1] Analyze IntelligenceService.ts and identify methods to delegate to EmbeddingService in `src/services/kg/intelligence/EmbeddingService.ts`
- [ ] T012 [US1] Analyze IntelligenceService.ts and identify methods to delegate to DuplicationIntelligenceService in `src/services/kg/intelligence/DuplicationIntelligenceService.ts`
- [ ] T013 [US1] Extract entity extraction logic from `src/services/kg/IntelligenceService.ts` to delegate to `src/services/kg/intelligence/EntityExtractionService.ts`
- [ ] T014 [US1] Extract embedding logic from `src/services/kg/IntelligenceService.ts` to delegate to `src/services/kg/intelligence/EmbeddingService.ts`
- [ ] T015 [US1] Extract duplicate detection logic from `src/services/kg/IntelligenceService.ts` to delegate to `src/services/kg/intelligence/DuplicationIntelligenceService.ts`
- [ ] T016 [US1] Refactor IntelligenceService constructor to use config object pattern (FR-004) - max 5 params
- [ ] T017 [US1] Run tests after IntelligenceService refactoring: `npx vitest run tests/unit/services/kg/IntelligenceService.test.ts`
- [ ] T018 [US1] Remove eslint-disable comment from `src/services/kg/IntelligenceService.ts` and verify ESLint passes
- [ ] T019 [US1] Verify IntelligenceService is under 500 lines: `wc -l src/services/kg/IntelligenceService.ts`

**Checkpoint**: IntelligenceService refactored, tests passing, <500 lines

---

## Phase 4: User Story 1 Continued - RelationshipService (Priority: P1)

**Goal**: Refactor RelationshipService to <500 lines while preserving all behavior

**Independent Test**: Run `npx vitest run tests/unit/services/kg/RelationshipService.test.ts src/services/kg/__tests__/RelationshipService.integration.test.ts` after each task

### RelationshipService Refactoring (2,386 → <500 lines)

- [ ] T020 [US1] Analyze RelationshipService.ts and identify CRUD methods to delegate to `src/services/kg/relationship/RelationshipCRUDService.ts`
- [ ] T021 [US1] Analyze RelationshipService.ts and identify network/traversal methods to delegate to `src/services/kg/relationship/RelationshipNetworkService.ts`
- [ ] T022 [US1] Analyze RelationshipService.ts and identify query methods to delegate to `src/services/kg/relationship/RelationshipQueryService.ts`
- [ ] T023 [US1] Extract CRUD operations from `src/services/kg/RelationshipService.ts` to delegate to `src/services/kg/relationship/RelationshipCRUDService.ts`
- [ ] T024 [US1] Extract network/graph traversal from `src/services/kg/RelationshipService.ts` to delegate to `src/services/kg/relationship/RelationshipNetworkService.ts`
- [ ] T025 [US1] Extract query operations from `src/services/kg/RelationshipService.ts` to delegate to `src/services/kg/relationship/RelationshipQueryService.ts`
- [ ] T026 [US1] Extract remaining helper logic from `src/services/kg/RelationshipService.ts` to delegate to `src/services/kg/relationship/RelationshipHelperService.ts`
- [ ] T027 [US1] Run tests after RelationshipService refactoring: `npx vitest run tests/unit/services/kg/RelationshipService.test.ts`
- [ ] T028 [US1] Remove eslint-disable comment from `src/services/kg/RelationshipService.ts` and verify ESLint passes
- [ ] T029 [US1] Verify RelationshipService is under 500 lines: `wc -l src/services/kg/RelationshipService.ts`

**Checkpoint**: RelationshipService refactored, tests passing, <500 lines

---

## Phase 5: User Story 1 Continued - EntityRepository (Priority: P1)

**Goal**: Refactor EntityRepository to <500 lines while preserving all behavior

**Independent Test**: Run `npx vitest run tests/unit/repositories/EntityRepository.test.ts` after each task

### EntityRepository Refactoring (762 → <500 lines)

- [ ] T030 [US1] Analyze EntityRepository.ts and identify embedding operations to delegate to `src/repositories/helpers/EntityEmbeddingHelper.ts`
- [ ] T031 [US1] Analyze EntityRepository.ts and identify mapping operations to delegate to `src/repositories/helpers/EntityMapperHelper.ts`
- [ ] T032 [US1] Analyze EntityRepository.ts and identify validation operations to delegate to `src/repositories/helpers/EntityValidationHelper.ts`
- [ ] T033 [US1] Extract embedding operations from `src/repositories/EntityRepository.ts` to delegate to helpers
- [ ] T034 [US1] Extract type-specific query operations from `src/repositories/EntityRepository.ts` to new helper if needed
- [ ] T035 [US1] Extract complex query building from `src/repositories/EntityRepository.ts` to helper methods
- [ ] T036 [US1] Run tests after EntityRepository refactoring: `npx vitest run tests/unit/repositories/EntityRepository.test.ts`
- [ ] T037 [US1] Remove eslint-disable comment from `src/repositories/EntityRepository.ts` and verify ESLint passes
- [ ] T038 [US1] Verify EntityRepository is under 500 lines: `wc -l src/repositories/EntityRepository.ts`

**Checkpoint**: EntityRepository refactored, tests passing, <500 lines - US1 Complete

---

## Phase 6: User Story 2 - Improve Code Maintainability (Priority: P2)

**Goal**: Verify ESLint compliance and code quality across all refactored files

**Independent Test**: Run `npm run lint -- src/services/kg/IntelligenceService.ts src/services/kg/RelationshipService.ts src/repositories/EntityRepository.ts` and verify 0 errors

### ESLint Compliance Validation

- [ ] T039 [US2] Run ESLint on IntelligenceService.ts and verify no complexity violations: max-lines, max-lines-per-function, max-params, complexity, max-depth, cognitive-complexity
- [ ] T040 [P] [US2] Run ESLint on RelationshipService.ts and verify no complexity violations
- [ ] T041 [P] [US2] Run ESLint on EntityRepository.ts and verify no max-lines violations
- [ ] T042 [US2] Review extracted helper services for Single Responsibility Principle compliance (SC-008)
- [ ] T043 [US2] Verify each extracted service has fewer than 5 constructor dependencies (SC-006)
- [ ] T044 [US2] Verify each function has complexity score below 15 (SC-007)

**Checkpoint**: All ESLint checks pass, code quality validated - US2 Complete

---

## Phase 7: User Story 3 - Improve Testability (Priority: P3)

**Goal**: Verify extracted services are easier to test independently

**Independent Test**: Review test mocking requirements for extracted services

### Testability Validation

- [ ] T045 [US3] Review EntityExtractionService for testability - verify fewer than 3 dependencies need mocking
- [ ] T046 [P] [US3] Review EmbeddingService for testability - verify fewer than 3 dependencies need mocking
- [ ] T047 [P] [US3] Review DuplicationIntelligenceService for testability - verify fewer than 3 dependencies need mocking
- [ ] T048 [P] [US3] Review RelationshipCRUDService for testability - verify fewer than 3 dependencies need mocking
- [ ] T049 [P] [US3] Review RelationshipNetworkService for testability - verify fewer than 3 dependencies need mocking
- [ ] T050 [US3] Document testability improvements in PR description

**Checkpoint**: Testability validated - US3 Complete

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Final validation and cleanup

- [ ] T051 Run full test suite: `npm test`
- [ ] T052 Run TypeScript check: `npm run typecheck`
- [ ] T053 Run ESLint on entire project: `npm run lint`
- [ ] T054 Run build: `npm run build`
- [ ] T055 [P] Update index exports if new files were created in `src/services/kg/intelligence/index.ts`, `src/services/kg/relationship/index.ts`, `src/repositories/index.ts`
- [ ] T056 Verify all Success Criteria (SC-000 through SC-008) are met
- [ ] T057 Final line count verification: All three files under 500 lines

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
