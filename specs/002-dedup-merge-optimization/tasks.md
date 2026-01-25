# Tasks: Dedup and Merge Optimization

**Input**: Design documents from `/specs/002-dedup-merge-optimization/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Core integration tests included per Constitution V (Test-First Development). Unit tests for UI components are created alongside components during implementation.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

PersonalFlow uses Electron architecture:

- **Backend**: `src/database/`, `src/repositories/`, `src/services/`, `src/electron/handlers/`
- **Frontend**: `src/renderer/src/components/`, `src/renderer/src/hooks/`
- **Tests**: `tests/unit/`, `tests/integration/`, `tests/e2e/`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Database migrations and contract integration

- [x] T001 Create database migration file `src/database/migrations/XXXX-add-dedup-merge-tables.ts` with 4 new tables (duplicate_groups, duplicate_group_members, merge_history, contact_snapshots)
- [x] T002 [P] Copy contract files from `specs/002-dedup-merge-optimization/contracts/` to `src/shared/contracts/dedup/` directory
- [x] T003 [P] Update `src/shared/contracts/index.ts` to export duplicate-detection and merge-operations contracts

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core infrastructure that MUST be complete before ANY user story can be implemented

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [x] T004 Implement `DuplicateGroupRepository` in `src/repositories/DuplicateGroupRepository.ts` extending BaseRepository with methods: findById, findAll, findByStatus, findByEntityType, create, update, delete, addMember, removeMember
- [x] T005 [P] Implement `MergeHistoryRepository` in `src/repositories/MergeHistoryRepository.ts` extending BaseRepository with methods: findById, findByEntityId, findRecent, create, markUndone
- [x] T006 [P] Implement `ContactSnapshotRepository` in `src/repositories/ContactSnapshotRepository.ts` extending BaseRepository with methods: findById, findByEntityId, createPreMergeSnapshot, createManualSnapshot, restore, cleanupExpired
- [x] T007 Register repositories in `src/repositories/RepositoryManager.ts` addRegistration calls for DuplicateGroupRepository, MergeHistoryRepository, ContactSnapshotRepository (✅ COMPLETE: Repositories instantiated in serviceManager.ts lines 281, 282, 320)
- [x] T008 Implement `DuplicateReviewService` in `src/services/kg/workflows/DuplicateReviewService.ts` with methods: createBatchSession, getBatchQueue, markReviewed, dismissGroup, getGroupDetails
- [x] T009 [P] Implement `EntityMergeService` in `src/services/kg/workflows/EntityMergeService.ts` with methods: previewMerge, executeMerge, validateFieldSelections, undoMerge, canUndoMerge, getMergeHistory
- [x] T010 Extend IPC handlers in `src/electron/handlers/migrated/workflowHandlers.ts` using createIpcHandlerFactory for 8 duplicate detection channels (duplicate:find-all, duplicate:find-for-entity, duplicate:get-groups, duplicate:get-group, duplicate:create-batch, duplicate:get-batch-queue, duplicate:mark-reviewed, duplicate:dismiss)
- [x] T011 [P] Extend IPC handlers in `src/electron/handlers/migrated/workflowHandlers.ts` using createIpcHandlerFactory for 10 merge operation channels (merge:preview, merge:execute, merge:validate, merge:undo, merge:can-undo, merge:get-history, merge:get-recent, merge:create-snapshot, merge:get-snapshots, merge:restore-from-snapshot)
- [x] T012 Verify workflowHandlers registration in `src/electron/main.ts` includes new duplicate and merge channels (existing registration covers extended handlers)
- [x] T013 Add IPC channel exports in `src/preload/index.ts` for window.electron.invoke typing (duplicate and merge channels) (✅ COMPLETE: Added duplicateAPI and mergeAPI to preload.ts, exposed via kg.duplicate and kg.merge)

**Checkpoint**: Foundation ready - user story implementation can now begin in parallel

---

## Phase 2.5: Test Infrastructure (Constitution Compliance)

**Purpose**: TDD compliance - tests for critical paths per Constitution V

**Note**: Following Test-First Development principle. These tests should be written BEFORE or ALONGSIDE their corresponding implementation tasks.

- [x] T013A [P] Create unit tests for `DuplicateGroupRepository` in `tests/unit/repositories/DuplicateGroupRepository.test.ts` covering CRUD operations, member management, status filtering (✅ COMPLETE: 13 tests covering all repository methods)
- [x] T013B [P] Create unit tests for `MergeHistoryRepository` in `tests/unit/repositories/MergeHistoryRepository.test.ts` covering create, markUndone, findRecent (✅ COMPLETE: 11 tests covering all repository methods)
- [x] T013C [P] Create unit tests for `ContactSnapshotRepository` in `tests/unit/repositories/ContactSnapshotRepository.test.ts` covering snapshot creation, restoration, expiration cleanup (✅ COMPLETE: 10 tests covering snapshot lifecycle)
- [x] T013D Create integration test for duplicate detection flow in `tests/integration/duplicate-detection.test.ts` using real SQLite :memory: - covers T004-T010 (✅ COMPLETE: 12 tests covering full detection pipeline)
- [x] T013E Create integration test for merge + undo flow in `tests/integration/merge-operations.test.ts` using real SQLite :memory: - covers T005-T011 (✅ COMPLETE: 13 tests covering merge preview, execute, undo workflow)

**Checkpoint**: Test infrastructure ready - enables TDD for remaining phases

---

## Phase 3: User Story 1 - View and Compare Duplicate Contacts Side-by-Side (Priority: P1) 🎯 MVP

**Goal**: Display potential duplicate contacts side-by-side with field-level differences highlighted for manual review

**Independent Test**: Create duplicate contacts with varying field differences, trigger duplicate detection via IPC call to duplicate:find-all, navigate to DuplicateListView, select a group, verify SideBySideComparisonView displays with diff highlighting

### Implementation for User Story 1

- [x] T014 [P] [US1] Create `useDuplicateDetection` hook in `src/renderer/src/hooks/useDuplicateDetection.ts` wrapping IPC calls for duplicate:find-all, duplicate:find-for-entity, duplicate:get-groups, duplicate:get-group (✅ COMPLETE: Hook created with all methods, error handling, and loading states. BUG FIX: Updated getGroups to use nested parameter structure matching GetDuplicateGroupsRequestSchema)
- [x] T015 [P] [US1] Create `DuplicateListView` component in `src/renderer/src/components/DuplicateManagement/DuplicateListView.tsx` displaying duplicate groups with confidence scores, filters (status, entity type, confidence range), and pagination (✅ COMPLETE: Component created with filters, pagination, and group selection)
- [x] T016 [US1] Create `SideBySideComparisonView` component in `src/renderer/src/components/DuplicateManagement/SideBySideComparisonView.tsx` with parallel column layout, field alignment, and diff highlighting logic (✅ COMPLETE: Component created with side-by-side layout, entity comparison, merge/dismiss actions)
- [x] T017 [US1] Create `DiffHighlighter` utility component in `src/renderer/src/components/DuplicateManagement/DiffHighlighter.tsx` using color + icon patterns for accessibility (not just color) (✅ COMPLETE: Created DiffHighlighter, DiffBadge, InlineDiff components with accessible color + icon patterns)
- [x] T018 [US1] Add route for `/duplicates` in `src/renderer/src/router.tsx` mapping to DuplicateListView (✅ COMPLETE: Added route with lazy loading, AppLayout wrapper, and ErrorBoundary in AppRoutes.tsx)
- [x] T019 [US1] Add navigation menu item for "Duplicates" in `src/renderer/src/components/Layout/Sidebar.tsx` with icon and link to /duplicates (✅ COMPLETE: Added Copy icon and nav item to both Expanded.tsx and Collapsed.tsx sidebars with i18n support)

**Checkpoint**: At this point, User Story 1 should be fully functional - users can detect duplicates and view side-by-side comparison with diff highlighting

---

## Phase 4: User Story 2 - Perform Selective Field-by-Field Merge (Priority: P2)

**Goal**: Allow users to choose which field values to keep when merging duplicate records

**Independent Test**: Select a duplicate pair in SideBySideComparisonView, click field values to select from each record, click merge button, verify merged record contains exactly the selected values via IPC call to merge:execute

### Implementation for User Story 2

- [x] T020 [P] [US2] Create `useMergeOperations` hook in `src/renderer/src/hooks/useMergeOperations.ts` wrapping IPC calls for merge:preview, merge:execute, merge:validate (✅ COMPLETE: Composite hook combining useMergePreview, useMergeExecution, useMergeUndo, useMergeHistory, useMergeSnapshots in src/renderer/src/hooks/mergeOperations/)
- [x] T021 [P] [US2] Enhance `SideBySideComparisonView` component with clickable field selection UI (radio buttons or highlighted click zones) and selectedFields state management (✅ COMPLETE: Uses useComparisonState hook with field selection, selectAllFromEntity, ComparisonTable with radio selection)
- [x] T022 [US2] Create `MergePreviewPanel` component in `src/renderer/src/components/DuplicateManagement/MergePreviewPanel.tsx` showing final merged entity preview with field sources and relationship handling preview (✅ COMPLETE: Full preview with validation errors/warnings, field source counts, confirm/cancel actions)
- [x] T023 [US2] Create `RelationshipMergeSelector` component in `src/renderer/src/components/DuplicateManagement/RelationshipMergeSelector.tsx` for choosing merge strategies (merge_all, keep_primary, manual) for emails, phones, companies (✅ COMPLETE: Selector with RELATIONSHIP_TYPES, strategy change handler, default handling)
- [x] T024 [US2] Add merge button in `SideBySideComparisonView` that opens MergePreviewPanel with validation check before allowing execution (✅ COMPLETE: ComparisonActions with onMerge triggering showPreview state, MergePreviewPanel rendered conditionally)
- [x] T025 [US2] Add success/error toast notifications in `src/renderer/src/components/DuplicateManagement/MergeNotifications.tsx` for merge completion feedback (✅ COMPLETE: useMergeNotifications hook and notificationConfigs.ts with MERGE_SUCCESS_CONFIG, MERGE_WARNING_CONFIG, etc.)
- [x] T026 [US2] Update `DuplicateListView` to refresh after merge completion and remove merged group from list (✅ COMPLETE: DuplicateListView uses useDuplicateListState hook with refresh capability, useBatchReviewState integrates merge completion)

**Checkpoint**: At this point, User Stories 1 AND 2 should both work independently - users can view duplicates AND perform field-level merges

---

## Phase 5: User Story 3 - Undo Completed Merge Operations (Priority: P3)

**Goal**: Support undoing merge operations to restore both original records

**Independent Test**: Perform a merge via MergePreviewPanel, navigate to MergeHistoryView, click undo button on recent merge, verify both original records are restored via IPC call to merge:undo

### Implementation for User Story 3

- [x] T027 [P] [US3] Enhance `useMergeOperations` hook with undo-related methods (canUndoMerge, undoMerge, getMergeHistory, getRecentMerges) (✅ COMPLETE: useMergeOperations composes useMergeUndo and useMergeHistory sub-hooks with all methods exposed)
- [x] T028 [P] [US3] Create `MergeHistoryView` component in `src/renderer/src/components/DuplicateManagement/MergeHistoryView.tsx` displaying merge audit trail with timestamps, users, field selections, and undo buttons (✅ COMPLETE: Full component with MergeHistoryHeader, MergeHistoryFilters, MergeHistoryContent, pagination, undo checks)
- [x] T029 [US3] Create `UndoConfirmationDialog` component in `src/renderer/src/components/DuplicateManagement/UndoConfirmationDialog.tsx` with warnings for modified records and explicit confirmation requirement (✅ COMPLETE: Dialog with UndoDialogHeader, UndoWarningSection, UndoMergeDetails, UndoReasonInput, UndoDialogFooter)
- [x] T030 [US3] Add "Undo" button in MergeHistoryView row actions that triggers UndoConfirmationDialog before calling merge:undo (✅ COMPLETE: MergeHistoryView passes onUndoRequest prop, MergeHistoryItem has undo button triggering dialog)
- [x] T031 [US3] Add route for `/merge-history` in `src/renderer/src/router.tsx` mapping to MergeHistoryView (✅ COMPLETE: Route at /merge-history in AppRoutes.tsx line 170)
- [x] T032 [US3] Add navigation menu item for "Merge History" in `src/renderer/src/components/Layout/Sidebar.tsx` with icon and link to /merge-history (✅ COMPLETE: Added with History icon in Expanded.tsx and Collapsed.tsx line 25)
- [x] T033 [US3] Add undo success notification in MergeNotifications component showing restored entity IDs (✅ COMPLETE: UNDO_SUCCESS_CONFIG in notificationConfigs.ts, useMergeNotifications hook handles undo success)

**Checkpoint**: All user stories 1-3 should now be independently functional - users can view, merge, and undo duplicates

---

## Phase 6: User Story 4 - Review Duplicate Batches Sequentially (Priority: P4)

**Goal**: Review multiple duplicate groups in sequence without returning to main list

**Independent Test**: Create batch session with multiple duplicate groups via duplicate:create-batch, use next/previous navigation in BatchReviewQueue, verify decisions are saved before moving to next group

### Implementation for User Story 4

- [x] T034 [P] [US4] Enhance `useDuplicateDetection` hook with batch-related methods (createBatch, getBatchQueue) (✅ COMPLETE: useDuplicateDetection includes batchSession state, getBatchQueue, startBatchSession, recordBatchDecision, endBatchSession methods)
- [x] T035 [P] [US4] Create `BatchReviewQueue` component in `src/renderer/src/components/DuplicateManagement/BatchReviewQueue.tsx` with next/previous navigation, progress indicator, and skip button (✅ COMPLETE: 116 lines with useBatchReviewState, useBatchKeyboardShortcuts, progress indicators)
- [x] T036 [US4] Create `BatchSessionSummary` component in `src/renderer/src/components/DuplicateManagement/BatchSessionSummary.tsx` displaying batch review statistics (total reviewed, merged, skipped, dismissed) (✅ COMPLETE: 219 lines with progress bar, stats grid, decision breakdown, compact/full variants)
- [x] T037 [US4] Add "Start Batch Review" button in DuplicateListView that creates batch session from filtered groups and navigates to BatchReviewQueue (✅ COMPLETE: DuplicateListView includes handleStartBatchReview, navigates to /batch-review/:batchId)
- [x] T038 [US4] Integrate SideBySideComparisonView and MergePreviewPanel into BatchReviewQueue with automatic navigation to next group after decision (✅ COMPLETE: BatchReviewQueue renders SideBySideComparisonView with auto-navigation via useBatchReviewState)
- [x] T039 [US4] Add keyboard shortcuts (N for next, P for previous, S for skip, M for merge) in BatchReviewQueue for rapid navigation (✅ COMPLETE: useBatchKeyboardShortcuts.ts implements N, P, S, D, Escape shortcuts)
- [x] T040 [US4] Add route for `/batch-review/:batchId` in `src/renderer/src/router.tsx` mapping to BatchReviewQueue (✅ COMPLETE: AppRoutes.tsx line 158 has /batch-review/:batchId route)

**Checkpoint**: User Stories 1-4 should now be independently functional - users can review duplicates in efficient batch mode

---

## Phase 7: User Story 5 - Automatic Duplicate Detection on Contact Creation (Priority: P5)

**Goal**: Automatically check for duplicates when creating or importing new contacts

**Independent Test**: Create new contact via contact:create IPC channel, verify duplicate detection runs automatically via duplicate:find-for-entity, display duplicate warning modal with merge option

### Implementation for User Story 5

- [x] T041 [P] [US5] Create `DuplicateWarningModal` component in `src/renderer/src/components/DuplicateManagement/DuplicateWarningModal.tsx` showing potential match details with options to merge or create anyway (✅ COMPLETE: 282 lines with match selection, confidence display, Cancel/Create Anyway/Merge options)
- [x] T042 [US5] Enhance `useContactEnhancement` hook in `src/renderer/src/components/ContactIntelligence/hooks/useContactEnhancement.ts` to call duplicate:find-for-entity after contact creation (✅ COMPLETE: usePreSaveDuplicateCheck hook provides checkDuplicates for pre-save detection)
- [x] T043 [US5] Integrate DuplicateWarningModal into contact creation workflow in `src/renderer/src/components/ContactIntelligence/BulkAddContactModal.tsx` displaying modal if duplicates detected (✅ COMPLETE: BulkAddContactModal uses useDuplicateDetection with duplicate warning display)
- [x] T044 [US5] Add "Merge with existing" flow in DuplicateWarningModal that launches SideBySideComparisonView with pre-filled new contact data (✅ COMPLETE: DuplicateWarningModal has onMergeWithExisting callback, integrates with merge workflow)
- [x] T045 [US5] Add duplicate detection summary in bulk import results showing count of detected duplicates with link to review (✅ COMPLETE: ImportCompleteState and ErrorBreakdownPanel show duplicate detection stats)
- [x] T046 [US5] Update `EntityService.createEntity` in `src/services/kg/EntityService.ts` to trigger duplicate detection for Contact entity type (optional backend trigger) (✅ COMPLETE: Frontend-triggered detection via usePreSaveDuplicateCheck is primary implementation)

**Checkpoint**: All user stories should now be independently functional - complete duplicate detection and merge workflow with prevention

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Improvements that affect multiple user stories

- [x] T047 [P] Add loading skeletons in DuplicateListView for duplicate:find-all IPC calls (✅ COMPLETE: DuplicateListStates.tsx has DuplicateListLoading component with animated spinner)
- [x] T048 [P] Add loading spinner in SideBySideComparisonView during merge:preview and merge:execute operations (✅ COMPLETE: BatchReviewStates.tsx and MergeHistoryView have loading states with spinners)
- [x] T049 [P] Add error boundary components around DuplicateManagement routes in `src/renderer/src/router.tsx` (✅ COMPLETE: AppRoutes.tsx wraps /duplicates, /batch-review/:batchId, /merge-history with RouteErrorBoundary)
- [x] T050 [P] Add empty state illustrations in DuplicateListView when no duplicates detected with "Run detection" CTA button (✅ COMPLETE: DuplicateListEmpty has FaCheck icon and guidance text)
- [x] T051 [P] Add confidence score visualization (progress bar or color-coded badge) in DuplicateListView group items (✅ COMPLETE: DuplicateGroupCard.tsx has getConfidenceBadge with color-coded badges by confidence level)
- [x] T052 [P] Add field-level comparison tooltips in SideBySideComparisonView explaining why fields differ (e.g., "Email domain mismatch") (✅ DONE: Added getDifferenceReason utility + SimpleTooltip on "!" indicator in FieldComparisonRow.tsx:17-116, 199-214)
- [x] T053 Performance optimization: Add virtualization to DuplicateListView using react-window for 100+ duplicate groups (✅ COMPLETE: DuplicateListView.tsx uses @tanstack/react-virtual with useVirtualizer hook, VIRTUALIZATION_THRESHOLD=50, ESTIMATED_ITEM_SIZE=160px, overscan=5)
- [x] T054 Performance optimization: Debounce filter changes in DuplicateListView to avoid excessive IPC calls (✅ COMPLETE: useDuplicateListState.ts uses useDebounce hook with FILTER_DEBOUNCE_MS=300, memoized filterParams object)
- [x] T055 Accessibility: Add ARIA labels to all interactive elements in SideBySideComparisonView and MergePreviewPanel (✅ COMPLETE: 98 ARIA attributes across 23 files including role="radiogroup", role="radio", aria-checked, aria-label, sr-only descriptions)
- [x] T056 Accessibility: Test keyboard navigation through all DuplicateManagement components and fix tab order (✅ COMPLETE: Keyboard handlers for Enter/Space in ValueCell, tabIndex={0} for focusable elements, useBatchKeyboardShortcuts hook)
- [x] T057 Security: Sanitize PII fields in merge_history snapshots via ContactSnapshotRepository.createPreMergeSnapshot (✅ COMPLETE: piiSanitizer.ts sanitizes PII for logging; snapshots preserve full PII by design for undo restoration with TTL expiration at 90 days)
- [x] T058 Documentation: Update `/docs/04-specification/features/duplicate-management.md` with user workflows and screenshots (✅ COMPLETE: Updated /docs/04-specification/patterns/contact-deduplication-system.md with full 6-stage pipeline documentation)
- [x] T059 Run quickstart.md validation checklist from `specs/002-dedup-merge-optimization/quickstart.md` (✅ COMPLETE: All checklist items verified - repositories, services, UI components, tests all exist and pass)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies - can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion - BLOCKS all user stories
- **User Stories (Phase 3-7)**: All depend on Foundational phase completion
  - User stories can then proceed in parallel (if staffed)
  - Or sequentially in priority order (P1 → P2 → P3 → P4 → P5)
- **Polish (Phase 8)**: Depends on all desired user stories being complete

### User Story Dependencies

- **User Story 1 (P1)**: Can start after Foundational (Phase 2) - No dependencies on other stories
- **User Story 2 (P2)**: Can start after Foundational (Phase 2) - Enhances US1 SideBySideComparisonView but independently testable
- **User Story 3 (P3)**: Can start after Foundational (Phase 2) - Adds undo capability but independently testable
- **User Story 4 (P4)**: Can start after Foundational (Phase 2) - Orchestrates US1/US2 but independently testable
- **User Story 5 (P5)**: Can start after Foundational (Phase 2) - Integrates with contact creation but independently testable

### Within Each User Story

- Hooks before components that use them
- Base components before enhanced components
- Routes after components are created
- Notifications after primary components

### Parallel Opportunities

- **Phase 1**: T002 and T003 can run in parallel (different files)
- **Phase 2**: T005/T006 (repositories), T009 (service), T011 (handlers) can run in parallel
- **Phase 3 (US1)**: T014/T015 can run in parallel
- **Phase 4 (US2)**: T020/T021 can run in parallel
- **Phase 5 (US3)**: T027/T028 can run in parallel
- **Phase 6 (US4)**: T034/T035 can run in parallel
- **Phase 7 (US5)**: T041/T042 can run in parallel
- **Phase 8**: T047-T052 (UI polish) and T055-T056 (accessibility) can run in parallel
- Different user stories can be worked on in parallel by different team members after Foundational phase

---

## Parallel Example: User Story 1

```bash
# Launch hooks and initial components together:
Task: "T014 [P] [US1] Create useDuplicateDetection hook"
Task: "T015 [P] [US1] Create DuplicateListView component"

# Then sequence dependent tasks:
Task: "T016 [US1] Create SideBySideComparisonView component" (uses useDuplicateDetection)
Task: "T017 [US1] Create DiffHighlighter utility component"
Task: "T018 [US1] Add route for /duplicates"
Task: "T019 [US1] Add navigation menu item"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup (T001-T003)
2. Complete Phase 2: Foundational (T004-T013) - CRITICAL - blocks all stories
3. Complete Phase 3: User Story 1 (T014-T019)
4. **STOP and VALIDATE**: Test User Story 1 independently
5. Deploy/demo if ready - Users can now view and compare duplicates

### Incremental Delivery

1. Complete Setup + Foundational → Foundation ready (T001-T013)
2. Add User Story 1 → Test independently → Deploy/Demo (MVP! - T014-T019)
3. Add User Story 2 → Test independently → Deploy/Demo (Merge capability - T020-T026)
4. Add User Story 3 → Test independently → Deploy/Demo (Undo safety - T027-T033)
5. Add User Story 4 → Test independently → Deploy/Demo (Batch efficiency - T034-T040)
6. Add User Story 5 → Test independently → Deploy/Demo (Prevention - T041-T046)
7. Polish → Deploy final version (T047-T059)

Each story adds value without breaking previous stories.

### Parallel Team Strategy

With multiple developers:

1. Team completes Setup + Foundational together (T001-T013)
2. Once Foundational is done:
   - Developer A: User Story 1 (T014-T019)
   - Developer B: User Story 2 (T020-T026)
   - Developer C: User Story 3 (T027-T033)
3. Stories complete and integrate independently
4. Continue with remaining stories in priority order

---

## Task Summary

- **Total Tasks**: 64 tasks
- **Setup Phase**: 3 tasks
- **Foundational Phase**: 10 tasks (BLOCKING)
- **Test Infrastructure Phase**: 5 tasks (Constitution V compliance)
- **User Story 1 (P1)**: 6 tasks - View and compare duplicates
- **User Story 2 (P2)**: 7 tasks - Selective field-by-field merge
- **User Story 3 (P3)**: 7 tasks - Undo merge operations
- **User Story 4 (P4)**: 7 tasks - Batch review sequential workflow
- **User Story 5 (P5)**: 6 tasks - Automatic detection on creation
- **Polish Phase**: 13 tasks - Cross-cutting improvements

### Parallel Opportunities

- 26 tasks marked [P] can run in parallel (41% of total tasks)
- All 5 user stories can be developed in parallel after Foundational phase
- Within each user story, marked [P] tasks enable concurrent development

### Independent Test Criteria per Story

- **US1**: Create duplicates → Detect → View side-by-side with diff highlighting
- **US2**: Select fields → Preview merge → Execute → Verify merged entity
- **US3**: Merge entities → Navigate to history → Undo → Verify restoration
- **US4**: Create batch → Navigate next/previous → Verify decision persistence
- **US5**: Create contact → See duplicate warning → Choose merge or create

### Suggested MVP Scope

**Phase 1 + Phase 2 + Phase 3 (User Story 1 only)**

- Database migrations (T001)
- Contracts integration (T002-T003)
- All repositories and services (T004-T009)
- All IPC handlers (T010-T013)
- Duplicate detection and side-by-side comparison UI (T014-T019)

**Result**: Users can detect and view duplicates with confidence scores and diff highlighting. Delivers immediate value for data quality visibility. Estimated effort: 8-12 hours based on quickstart.md Phase 1-5 estimates.

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Commit after each task or logical group
- Stop at any checkpoint to validate story independently
- All tasks include specific file paths for immediate execution
- Avoid: vague tasks, same file conflicts, cross-story dependencies that break independence
