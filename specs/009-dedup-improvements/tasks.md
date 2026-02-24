# Tasks: Deduplication System Improvements

**Input**: Design documents from `/specs/009-dedup-improvements/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/
**Post-Merge Status**: 008-golden-record-hash merged on 2026-01-21

**Tests**: This feature is primarily about test coverage improvements. Tests are INCLUDED as they are explicitly requested in the feature specification (FR-001 through FR-006, SC-001 through SC-006).

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2, US3, US4)
- Include exact file paths in descriptions

## Path Conventions

- **Project type**: Electron desktop app (main + renderer)
- **Source code**: `src/` at repository root
- **Tests**: `tests/` at repository root

---

## Phase 1: Setup (Shared Infrastructure) ✅ COMPLETE (from 008)

**Purpose**: Create foundational utilities needed by all user stories

- [x] T001 [P] Create hashUtils.ts with SHA-256 hash generation in src/utils/hashUtils.ts ✅ (from 008)
- [x] T002 [P] Create normalization helpers via EmailNormalizer/PhoneNormalizer in src/services/kg/workflows/deduplication/normalization/ ✅ (from 008)
- [ ] T003 Add DedupeKeySchema Zod validation in src/services/kg/schemas/DedupeKeySchemas.ts
- [x] T004 Create DedupeKeyService in src/services/kg/workflows/deduplication/DedupeKeyService.ts ✅ (from 008)

---

## Phase 2: Foundational (Blocking Prerequisites) ⚠️ PARTIAL (from 008)

**Purpose**: Core infrastructure that MUST be complete before user story implementation

- [x] T005 Create database migration for idx_entities_dedupe_primary_key index in src/database/migrations/20251219000000-add-dedupe-key-index.ts ✅ (from 008)
- [ ] T006 Add atomicUpdateProperties method with json_set() to EntityRepository in src/repositories/EntityRepository.ts (NOT implemented - uses JSON.stringify read-modify-write instead)
- [ ] T007 Register DedupeKeyService in dependency injection container in src/services/di/ (NOT verified)

**Checkpoint**: Foundation mostly ready - atomic updates still needed for code quality improvements

---

## Phase 3: User Story 1 - Reliable Hash Key Operations (Priority: P1) ⚠️ PARTIAL

**Goal**: Comprehensive test coverage ensures no regressions in hash key logic, providing confidence in O(1) exact-match guarantee

**Independent Test**: Run `npm test -- tests/unit/utils/hashUtils.test.ts tests/integration/deduplication/` and verify all FR/SC validation tests pass

### Tests for User Story 1

> **NOTE: Tests are the PRIMARY deliverable for this user story - write tests FIRST**

- [ ] T008 [P] [US1] Unit test for generateDedupeKey() SHA-256 generation and 16-char truncation in tests/unit/utils/hashUtils.test.ts (FR-001) - **NOT CREATED** (no tests/unit/utils/hashUtils.test.ts exists)
- [ ] T009 [P] [US1] Unit test for isValidDedupeKey() format validation (16-char lowercase hex) in tests/unit/utils/hashUtils.test.ts (FR-002)
- [ ] T010 [P] [US1] Unit test for generatePrimaryDedupeKey() combining name + email in tests/unit/utils/hashUtils.test.ts
- [ ] T011 [P] [US1] Unit test for normalizeEmail() and normalizePhone() functions in tests/unit/utils/hashUtils.test.ts
- [ ] T012 [P] [US1] Integration test for SC-004 false positives (1000+ contacts, zero collisions) in tests/integration/deduplication/SC004-false-positives.test.ts (FR-003) - **NOT CREATED**
- [ ] T013 [P] [US1] Integration test for SC-005 detection rate (100% exact match) in tests/integration/deduplication/SC005-detection-rate.test.ts (FR-004) - **NOT CREATED**
- [ ] T014 [P] [US1] Integration test verifying hash matching runs before fuzzy matching in tests/integration/deduplication/pipeline-order.test.ts (FR-005)
- [ ] T015 [P] [US1] Integration test verifying fuzzy matching preserved after hash matching in tests/integration/deduplication/pipeline-order.test.ts (FR-006)

### Implementation for User Story 1 ✅ COMPLETE (from 008)

- [x] T016 [US1] Implement generateDedupeKey() with SHA-256 and 16-char truncation in src/utils/hashUtils.ts ✅ (from 008)
- [x] T017 [US1] Implement isValidDedupeKey() with regex validation in src/utils/hashUtils.ts ✅ (from 008)
- [x] T018 [US1] Implement generatePrimaryDedupeKey() combining normalized email + phone in src/utils/hashUtils.ts ✅ (from 008)
- [x] T019 [US1] Implement normalizeEmail() via EmailNormalizer in src/services/kg/workflows/deduplication/normalization/ ✅ (from 008)
- [x] T020 [US1] Implement normalizePhone() via PhoneNormalizer in src/services/kg/workflows/deduplication/normalization/ ✅ (from 008)
- [x] T021 [US1] Export all hash utilities from src/utils/hashUtils.ts ✅ (from 008)
- [ ] T022 [US1] Verify all US1 tests pass with `npm test -- tests/unit/utils/hashUtils.test.ts tests/integration/deduplication/SC004*.test.ts tests/integration/deduplication/SC005*.test.ts`

**Checkpoint**: Hash utilities implemented but unit tests for hashUtils.ts and integration tests SC004/SC005 still needed

---

## Phase 4: User Story 2 - Code Quality and Safety (Priority: P1) ⚠️ PARTIAL

**Goal**: Defensive coding patterns prevent SQL injection, race conditions, and data corruption

**Independent Test**: Run ESLint security rules and concurrency stress test to verify atomic updates and type safety

### Tests for User Story 2 ⚠️ PARTIAL (some tests exist in DedupeKeyService.test.ts)

- [x] T023 [P] [US2] Unit test for DedupeKeyService.generateKeys() in tests/unit/services/kg/workflows/deduplication/DedupeKeyService.test.ts ✅ (from 008 - covers key generation)
- [ ] T023b [P] [US2] Unit test for queryByArrayKey() type narrowing (only accepts 'email_keys' | 'phone_keys') - **NOT IMPLEMENTED** (keyType is currently string, not literal type)
- [ ] T024 [P] [US2] Integration test for saveKeysToEntity() atomic updates using json_set() in tests/integration/deduplication/atomic-updates.test.ts (FR-008) - **NOT CREATED**
- [ ] T025 [P] [US2] Integration test for generateAndSaveKeys() IMMEDIATE transactions in tests/integration/deduplication/transactions.test.ts (FR-009) - **NOT CREATED**
- [ ] T026 [US2] Concurrency stress test (100 parallel updates, same entity, 10ms jitter) in tests/integration/deduplication/concurrency-stress.test.ts (SC-004) - **NOT CREATED**

### Implementation for User Story 2 ⚠️ PARTIAL

- [ ] T027 [US2] Define DedupeKeyType literal type ('email_keys' | 'phone_keys') in src/services/kg/workflows/deduplication/DedupeKeyService.ts (FR-007) - **NOT DONE** (keyType is string)
- [ ] T028 [US2] Implement queryByArrayKey() with type-narrowed keyType parameter in src/services/kg/workflows/deduplication/DedupeKeyService.ts (FR-007) - **NOT DONE** (uses string interpolation)
- [ ] T029 [US2] Implement saveKeysToEntity() using json_set() for atomic updates in src/services/kg/workflows/deduplication/DedupeKeyService.ts (FR-008) - **NOT DONE** (uses JSON.stringify)
- [ ] T030 [US2] Implement generateAndSaveKeys() with BEGIN IMMEDIATE transaction in src/services/kg/workflows/deduplication/DedupeKeyService.ts (FR-009) - **NOT DONE** (no explicit transaction)
- [x] T031 [US2] Implement queryByPrimaryKey() using indexed lookup in src/services/kg/workflows/deduplication/DedupeKeyService.ts ✅ (from 008)
- [ ] T032 [US2] Add ESLint security rules for SQL injection detection in .eslintrc.js
- [ ] T033 [US2] Verify all US2 tests pass with `npm test -- tests/unit/services/kg/workflows/deduplication/DedupeKeyService.test.ts tests/integration/deduplication/`

**Checkpoint**: Code quality improvements partially complete - type narrowing, json_set(), and IMMEDIATE transactions still needed

---

## Phase 5: User Story 3 - Optimized Search Integration (Priority: P2) ❌ NOT STARTED

**Goal**: SearchService leverages hash keys for O(1) email/phone lookups, improving UX for high-frequency operations

**Independent Test**: Performance benchmark comparing hash-based vs property-based search shows ≥30% improvement

### Tests for User Story 3

- [ ] T034 [P] [US3] Unit test for findByEmailOptimized() using hash key lookup in tests/unit/services/kg/SearchService.hashkey.test.ts (FR-010)
- [ ] T035 [P] [US3] Unit test for findByPhoneOptimized() using hash key lookup in tests/unit/services/kg/SearchService.hashkey.test.ts (FR-011)
- [ ] T036 [P] [US3] Performance benchmark test comparing hash vs property search (10K contacts) in tests/integration/search/hash-key-search.test.ts (SC-005)

### Implementation for User Story 3

- [ ] T037 [US3] Add findByEmailOptimized() method to SearchService in src/services/kg/SearchService.ts (FR-010)
- [ ] T038 [US3] Add findByPhoneOptimized() method to SearchService in src/services/kg/SearchService.ts (FR-011)
- [ ] T039 [US3] Add findByPrimaryKey() method to SearchService in src/services/kg/SearchService.ts
- [ ] T040 [US3] Update SearchServiceFacade to expose optimized methods in src/services/kg/SearchServiceFacade.ts
- [ ] T041 [US3] Add graceful fallback to property-based search when hash keys missing in src/services/kg/SearchService.ts
- [ ] T042 [US3] Verify all US3 tests pass and performance benchmark shows ≥30% improvement with `npm test -- tests/unit/services/kg/SearchService.hashkey.test.ts tests/integration/search/hash-key-search.test.ts`

**Checkpoint**: Search optimization complete - hash-based search ≥30% faster than property-based (SC-005)

---

## Phase 6: User Story 4 - Database Performance Visibility (Priority: P3) ❌ NOT STARTED

**Goal**: Developers can programmatically verify hash key lookups use database indexes as expected

**Independent Test**: EXPLAIN QUERY PLAN integration tests verify index usage for all hash key queries

### Tests for User Story 4

- [ ] T043 [P] [US4] Integration test using EXPLAIN QUERY PLAN to verify idx_entities_dedupe_primary_key usage in tests/integration/deduplication/index-usage.test.ts (FR-013)
- [ ] T044 [P] [US4] Performance consistency test with 10K+ contacts verifying O(1) lookup time in tests/integration/deduplication/index-usage.test.ts (FR-014)
- [ ] T045 [US4] Test helper assertIndexUsed() for EXPLAIN QUERY PLAN assertions in tests/helpers/queryPlanAssertions.ts

### Implementation for User Story 4

- [ ] T046 [US4] Create QueryPlanAssertions helper class in tests/helpers/queryPlanAssertions.ts
- [ ] T047 [US4] Implement assertIndexUsed() method checking EXPLAIN QUERY PLAN output in tests/helpers/queryPlanAssertions.ts
- [ ] T048 [US4] Implement assertNoTableScan() method for query plan validation in tests/helpers/queryPlanAssertions.ts
- [ ] T049 [US4] Add index verification to CI pipeline (runs on every PR) in vitest.config.ts
- [ ] T050 [US4] Verify all US4 tests pass with `npm test -- tests/integration/deduplication/index-usage.test.ts`

**Checkpoint**: Performance visibility complete - index usage verified programmatically (SC-006)

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Final validation and cross-story integration

- [ ] T051 Run full test suite to verify no regressions with `npm test`
- [ ] T052 [P] Run TypeScript type checking with `npm run typecheck`
- [ ] T053 [P] Run ESLint with `npm run lint`
- [ ] T054 Verify quickstart.md examples work correctly
- [ ] T055 Update CLAUDE.md Active Technologies section if needed
- [ ] T056 Final coverage report to verify 100% FR and SC coverage with `npm run test:coverage`

---

## Post-Merge Summary (2026-01-21)

After merging 008-golden-record-hash, here's what remains for 009:

### Completed from 008
| Phase | Status | Description |
|-------|--------|-------------|
| Phase 1 | ✅ 3/4 | hashUtils.ts, normalizers, DedupeKeyService created |
| Phase 2 | ✅ 1/3 | Index migration created |
| Phase 3 Impl | ✅ 6/7 | Hash utilities fully implemented |
| Phase 4 Impl | ✅ 1/7 | queryByPrimaryKey implemented |

### Remaining Work for 009
| Priority | Phase | Tasks | Description |
|----------|-------|-------|-------------|
| P1 | 1 | T003 | Zod schema validation |
| P1 | 2 | T006-T007 | json_set() atomic updates, DI registration |
| P1 | 3 Tests | T008-T015 | Unit tests for hashUtils, SC-004/SC-005 integration tests |
| P1 | 4 | T023b-T033 | Type narrowing, json_set(), IMMEDIATE transactions, concurrency tests |
| P2 | 5 | T034-T042 | SearchService optimization (findByEmailOptimized, etc.) |
| P3 | 6 | T043-T050 | EXPLAIN QUERY PLAN tests, index verification |
| P3 | 7 | T051-T056 | Final validation |

### Key Gaps Identified
1. **Missing Unit Tests**: No `tests/unit/utils/hashUtils.test.ts` exists
2. **Missing Integration Tests**: SC-004 (false positives), SC-005 (detection rate) not created
3. **Code Quality**: queryByArrayKey uses string interpolation (SQL injection risk), saveKeysToEntity uses JSON.stringify instead of json_set()
4. **Search Optimization**: findByEmailOptimized/findByPhoneOptimized not implemented

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: ✅ Mostly complete - only T003 (Zod schema) remaining
- **Foundational (Phase 2)**: ⚠️ Partially complete - T006 (json_set) and T007 (DI) needed
- **User Stories (Phase 3-6)**: Can proceed with tests now, implementation improvements later
  - US1: Implementation done, tests needed
  - US2: Significant work needed (type narrowing, json_set, transactions)
  - US3: Not started
  - US4: Not started
- **Polish (Phase 7)**: Depends on all user stories being complete

### User Story Dependencies

- **User Story 1 (P1)**: Can start after Foundational - No dependencies on other stories
- **User Story 2 (P1)**: Can start after Foundational - No dependencies on other stories
- **User Story 3 (P2)**: Requires DedupeKeyService from US2 (T027-T031)
- **User Story 4 (P3)**: Can start after Foundational - No dependencies on US1/US2/US3

### Within Each User Story

- Tests MUST be written and FAIL before implementation
- Implementation tasks follow test tasks
- Story complete when all tests pass

### Parallel Opportunities

- All Setup tasks marked [P] can run in parallel (T001-T002)
- All tests within a user story marked [P] can run in parallel
- US1 and US2 can be worked on in parallel (both P1)
- US3 and US4 can be worked on in parallel (after US2 completes)

---

## Parallel Example: User Story 1 Tests

```bash
# Launch all US1 tests in parallel (8 test files):
Task: "Unit test for generateDedupeKey() in tests/unit/utils/hashUtils.test.ts" [T008]
Task: "Unit test for isValidDedupeKey() in tests/unit/utils/hashUtils.test.ts" [T009]
Task: "Unit test for generatePrimaryDedupeKey() in tests/unit/utils/hashUtils.test.ts" [T010]
Task: "Unit test for normalizeEmail/Phone in tests/unit/utils/hashUtils.test.ts" [T011]
Task: "Integration test SC-004 false positives in tests/integration/deduplication/SC004-false-positives.test.ts" [T012]
Task: "Integration test SC-005 detection rate in tests/integration/deduplication/SC005-detection-rate.test.ts" [T013]
Task: "Integration test pipeline order (hash before fuzzy) in tests/integration/deduplication/pipeline-order.test.ts" [T014-T015]
```

---

## Parallel Example: User Story 2 Code Quality

```bash
# Launch all US2 tests in parallel (4 test files):
Task: "Unit test queryByArrayKey type narrowing in tests/unit/.../DedupeKeyService.test.ts" [T023]
Task: "Integration test atomic updates in tests/integration/deduplication/atomic-updates.test.ts" [T024]
Task: "Integration test IMMEDIATE transactions in tests/integration/deduplication/transactions.test.ts" [T025]
Task: "Concurrency stress test in tests/integration/deduplication/concurrency-stress.test.ts" [T026]
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup (hash utilities skeleton)
2. Complete Phase 2: Foundational (index, atomic updates, DI)
3. Complete Phase 3: User Story 1 (hash utilities with tests)
4. **STOP and VALIDATE**: Verify 100% test coverage for FR-001, FR-002, SC-004, SC-005
5. This provides the foundational test coverage improvement

### Incremental Delivery

1. Complete Setup + Foundational → Foundation ready
2. Add User Story 1 → Test independently → FR-001, FR-002, SC-004, SC-005 covered (MVP!)
3. Add User Story 2 → Test independently → FR-007, FR-008, FR-009, SC-003 covered
4. Add User Story 3 → Test independently → FR-010, FR-011, SC-005 (performance) covered
5. Add User Story 4 → Test independently → FR-013, FR-014, SC-006 covered
6. Each story adds measurable test coverage

### Parallel Team Strategy

With multiple developers:

1. Team completes Setup + Foundational together
2. Once Foundational is done:
   - Developer A: User Story 1 (hash utilities + tests)
   - Developer B: User Story 2 (code quality + atomic updates)
3. After US2 completes:
   - Developer A: User Story 3 (search integration)
   - Developer B: User Story 4 (performance visibility)
4. All stories integrate without conflicts

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Verify tests FAIL before implementing
- Commit after each task or logical group
- Stop at any checkpoint to validate story independently
- This feature is primarily test-focused - tests ARE the primary deliverable
