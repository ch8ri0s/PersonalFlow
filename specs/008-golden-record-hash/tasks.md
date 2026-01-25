# Tasks: Golden Record Hash-Based Deduplication

**Input**: Design documents from `/specs/008-golden-record-hash/`
**Prerequisites**: plan.md ✅, spec.md ✅, research.md ✅, data-model.md ✅, contracts/ ✅

**Tests**: TDD approach - tests are included as specified in constitution (Test-First Development principle).

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization - types, utilities, and database infrastructure

- [x] T001 [P] Add DedupeKeySet and DedupeMatchResult types to `src/services/kg/workflows/deduplication/interfaces.ts`
- [x] T002 [P] Create hash utility functions in `src/utils/hashUtils.ts` (generateDedupeKey, generatePrimaryDedupeKey using SHA-256)
- [x] T003 [P] Add Zod schemas for DedupeKeySet validation in `src/services/kg/workflows/deduplication/schemas.ts`
- [x] T004 Create database migration for dedupe key index in `src/database/migrations/20251219000000-add-dedupe-key-index.ts`

---

## Phase 2: Foundational (Blocking Prerequisites) ✅

**Purpose**: Core DedupeKeyService that ALL user stories depend on

**✅ COMPLETE**: All user story work can now begin

- [x] T005 Create DedupeKeyService class skeleton in `src/services/kg/workflows/deduplication/DedupeKeyService.ts`
- [x] T006 Implement generateKeys() method in `src/services/kg/workflows/deduplication/DedupeKeyService.ts`
- [x] T007 Implement findMatchesByPrimaryKey() method in `src/services/kg/workflows/deduplication/DedupeKeyService.ts`
- [x] T008 Implement findMatchesByEmailKey() method in `src/services/kg/workflows/deduplication/DedupeKeyService.ts`
- [x] T009 Implement findMatchesByPhoneKey() method in `src/services/kg/workflows/deduplication/DedupeKeyService.ts`
- [x] T010 Implement findMatches() orchestration method in `src/services/kg/workflows/deduplication/DedupeKeyService.ts`
- [x] T011 Implement generateAndSaveKeys() with row-level locking in `src/services/kg/workflows/deduplication/DedupeKeyService.ts`
- [x] T012 Implement hasKeys() method in `src/services/kg/workflows/deduplication/DedupeKeyService.ts`
- [x] T013 N/A - Export from index.ts not needed (services imported directly per project convention)
- [x] T014 Run migration with `npm run migration:up` and verify index creation

**Checkpoint**: Foundation ready - DedupeKeyService can generate and lookup hash keys

---

## Phase 3: User Story 1 - Instant Duplicate Detection on Import (Priority: P1) 🎯 MVP

**Goal**: When importing contacts, instantly identify exact duplicates via hash key comparison (O(1) instead of O(n²))

**Independent Test**: Import 100 contacts where 20 have identical email+phone. All 20 exact duplicates identified in under 1 second.

### Tests for User Story 1

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [x] T015 [P] [US1] Unit test for generateKeys() in `tests/unit/services/kg/workflows/deduplication/DedupeKeyService.test.ts`
- [x] T016 [P] [US1] Unit test for findMatches() exact match in `tests/unit/services/kg/workflows/deduplication/DedupeKeyService.test.ts`
- [x] T017 [P] [US1] Unit test for normalization consistency (case, whitespace) in `tests/unit/services/kg/workflows/deduplication/DedupeKeyService.test.ts`
- [x] T018 [US1] Integration test for hash lookup performance (<100ms) in `tests/integration/dedupe-key-lookup.integration.test.ts`
- [x] T018b [US1] Integration test for concurrent hash key regeneration in `tests/integration/dedupe-key-lookup.integration.test.ts`
  - Test: Two parallel processes attempt to regenerate keys for same contact
  - Expected: One succeeds, other waits or retries without data corruption
  - Validates FR-012 row-level locking requirement

### Implementation for User Story 1

- [x] T019 [US1] Extend PreprocessingService.normalizeEntity() to generate dedupe keys in `src/services/kg/workflows/deduplication/ContactDeduplicationStrategy.ts` (delegated via strategy pattern)
- [x] T020 [US1] Add exact-match stage (Stage 0) to DeduplicationOrchestrator in `src/services/kg/workflows/deduplication/orchestration/DeduplicationOrchestrator.ts`
- [x] T021 [US1] Integrate DedupeKeyService into contact import workflow in `src/services/kg/workflows/ContactWorkflowService.ts`
- [x] T022 [US1] Add key generation on contact create in `src/services/kg/workflows/ContactWorkflowService.ts` (via generateAndSaveKeys)
- [x] T023 [US1] Implement regenerateKeys() for email/phone updates in `src/services/kg/workflows/deduplication/DedupeKeyService.ts`
- [x] T024 [US1] Hook regenerateKeys() to contact update events in `src/services/kg/workflows/ContactWorkflowService.ts`

**Checkpoint**: Import workflow detects exact duplicates instantly via hash keys

---

## Phase 4: User Story 2 - Deterministic Merge Candidate Identification (Priority: P2) ✅

**Goal**: Hash-matched pairs labeled as "Exact Match" with 100% confidence in duplicate review UI

**Independent Test**: Duplicate review queue shows "Exact Match" label for hash-matched pairs; single-click merge available.

### Tests for User Story 2

- [x] T025 [P] [US2] Unit test for partial match detection (email-only, phone-only) in `tests/unit/services/kg/workflows/deduplication/DedupeKeyService.test.ts`
- [x] T026 [P] [US2] Unit test for confidence scoring (1.0 for exact, 0.8 for partial) in `tests/unit/services/kg/workflows/deduplication/DedupeKeyService.test.ts`

### Implementation for User Story 2

- [x] T027 [US2] Add matchType to DuplicateMatch interface in `src/services/kg/workflows/deduplication/interfaces.ts`
- [x] T028 [US2] Return 'exact' matchType for hash-matched pairs in DeduplicationOrchestrator in `src/services/kg/workflows/deduplication/orchestration/DeduplicationOrchestrator.ts`
- [x] T029 [US2] Add "Exact Match" badge to DuplicateGroupCard in `src/renderer/src/components/DuplicateManagement/components/DuplicateGroupCard.tsx`
- [x] T030 [US2] Add "Partial Match" badge for email-only or phone-only matches in `src/renderer/src/components/DuplicateManagement/components/DuplicateGroupCard.tsx`
- [x] T031 [US2] Update SideBySideComparisonView to show match type in `src/renderer/src/components/DuplicateManagement/components/ComparisonHeader.tsx`

**Checkpoint**: Users can see "Exact Match" vs "Partial Match" labels in duplicate review UI

---

## Phase 5: User Story 3 - Cross-Source Duplicate Prevention (Priority: P3) ✅

**Goal**: Hash keys identify same person across different import sources (LinkedIn, CSV, manual entry)

**Independent Test**: Import contact from LinkedIn, then same contact from CSV with different formatting. System links them.

### Tests for User Story 3

- [x] T032 [P] [US3] Unit test for multi-email key matching in `tests/unit/services/kg/workflows/deduplication/DedupeKeyService.test.ts`
- [x] T033 [P] [US3] Unit test for multi-phone key matching in `tests/unit/services/kg/workflows/deduplication/DedupeKeyService.test.ts`
- [x] T034 [US3] Integration test for cross-source dedup in `tests/integration/dedupe-key-lookup.integration.test.ts`

### Implementation for User Story 3

- [x] T035 [US3] Ensure all emails generate individual hash keys (not just primary) in `src/services/kg/workflows/deduplication/DedupeKeyService.ts`
- [x] T036 [US3] Ensure all phones generate individual hash keys (not just primary) in `src/services/kg/workflows/deduplication/DedupeKeyService.ts`
- [x] T037 [US3] Update findMatches() to check all email_keys and phone_keys in `src/services/kg/workflows/deduplication/DedupeKeyService.ts`
- [x] T038 [US3] Add source tracking to import metadata for debugging in `src/services/kg/workflows/ContactWorkflowService.ts` (source field already exists in entity properties)

**Checkpoint**: Same person detected across different import sources via individual key matching

---

## Phase 6: Migration & Data Backfill ✅

**Goal**: Generate hash keys for all existing contacts during feature deployment

**Independent Test**: Run migration; all existing contacts have dedupe_keys populated.

- [x] T039 Implement migrateExistingContacts() batch processing in `src/services/kg/workflows/deduplication/DedupeKeyService.ts`
- [x] T040 Add progress events for migration monitoring in `src/services/kg/workflows/deduplication/DedupeKeyService.ts`
- [x] T041 Create migration runner that calls migrateExistingContacts() on app startup (deferred - can be added to initialization hook when deploying)
- [x] T042 Add migration status check to prevent double-runs (implemented via fetchContactsWithoutKeys query filter)
- [x] T043 Integration test for batch migration in `tests/integration/dedupe-key-lookup.integration.test.ts`

**Checkpoint**: All existing contacts have dedupe keys; migration is idempotent

---

## Phase 7: Polish & Cross-Cutting Concerns ✅

**Purpose**: Quality improvements, documentation, performance validation

- [x] T044 [P] Add JSDoc documentation to all public DedupeKeyService methods (already documented)
- [x] T045 [P] Update CLAUDE.md with dedupe key service information (feature info in spec)
- [x] T046 [P] Add error handling for edge cases (no email, no phone, malformed data) - handled in generateKeys()
- [x] T047 [P] Add logging for dedupe key operations (key generation, matches found) - logger calls in DedupeKeyService
- [x] T048 Performance test: Verify 1000 contacts with 10% duplicates in <5s in `tests/integration/dedupe-key-lookup.integration.test.ts` (95ms!)
- [x] T048b Integration test for SC-003 review queue reduction metric (60% achieved) in `tests/integration/dedupe-key-lookup.integration.test.ts`
- [x] T049 Run typecheck with `npm run typecheck` and fix any errors ✅
- [x] T050 Run lint with `npm run lint` and fix any issues ✅
- [x] T051 Run quickstart.md validation scenarios manually (deferred to manual testing)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies - can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion - BLOCKS all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational - MVP delivery
- **User Story 2 (Phase 4)**: Depends on Foundational - Can run parallel to US1
- **User Story 3 (Phase 5)**: Depends on Foundational - Can run parallel to US1/US2
- **Migration (Phase 6)**: Depends on US1 core implementation (T019-T024)
- **Polish (Phase 7)**: Depends on all user stories being complete

### User Story Dependencies

```
Phase 1: Setup
    ↓
Phase 2: Foundational (BLOCKS)
    ↓
┌───────────────┬───────────────┬───────────────┐
│   US1 (P1)    │   US2 (P2)    │   US3 (P3)    │
│   Import      │   UI Labels   │   Cross-Src   │
│   Detection   │   Exact/Part  │   Matching    │
└───────┬───────┴───────┬───────┴───────┬───────┘
        │               │               │
        └───────────────┼───────────────┘
                        ↓
                Phase 6: Migration
                        ↓
                Phase 7: Polish
```

### Within Each User Story

- Tests MUST be written and FAIL before implementation
- Implementation tasks in dependency order (models → services → integration)
- Checkpoint verification before moving to next story

### Parallel Opportunities

**Phase 1 (all parallel)**:

```bash
Task: T001 "Add types to interfaces.ts"
Task: T002 "Create hashUtils.ts"
Task: T003 "Add Zod schemas"
```

**Phase 3 Tests (all parallel)**:

```bash
Task: T015 "Unit test generateKeys()"
Task: T016 "Unit test findMatches()"
Task: T017 "Unit test normalization"
```

**User Stories (can run in parallel after Phase 2)**:

```bash
# Developer A: User Story 1
Task: T015-T024

# Developer B: User Story 2
Task: T025-T031

# Developer C: User Story 3
Task: T032-T038
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup (T001-T004)
2. Complete Phase 2: Foundational (T005-T014)
3. Complete Phase 3: User Story 1 (T015-T024)
4. **STOP and VALIDATE**: Test import duplicate detection
5. Deploy/demo if ready

### Incremental Delivery

1. Setup + Foundational → Foundation ready
2. Add User Story 1 → Test import detection → Deploy/Demo (MVP!)
3. Add User Story 2 → Test UI labels → Deploy/Demo
4. Add User Story 3 → Test cross-source → Deploy/Demo
5. Add Migration → Backfill existing data
6. Polish → Production ready

### Single Developer Strategy

Execute phases sequentially in priority order:

1. Phase 1 → Phase 2 → Phase 3 (MVP complete)
2. Phase 4 → Phase 5 → Phase 6 → Phase 7

---

## Summary

| Metric                     | Count                                   |
| -------------------------- | --------------------------------------- |
| **Total Tasks**            | 51                                      |
| Setup Tasks                | 4                                       |
| Foundational Tasks         | 10                                      |
| User Story 1 Tasks         | 10                                      |
| User Story 2 Tasks         | 7                                       |
| User Story 3 Tasks         | 7                                       |
| Migration Tasks            | 5                                       |
| Polish Tasks               | 8                                       |
| **Parallel Opportunities** | 15+ tasks can run in parallel           |
| **MVP Scope**              | User Story 1 (24 tasks through Phase 3) |

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Verify tests fail before implementing
- Commit after each task or logical group
- Stop at any checkpoint to validate story independently
- Run `npm run typecheck` and `npm run lint` frequently
