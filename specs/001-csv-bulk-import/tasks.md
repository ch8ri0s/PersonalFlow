# Tasks: Bulk Contact Import from CSV

**Input**: Design documents from `/specs/001-csv-bulk-import/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ipc-channels.md, quickstart.md

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- **Electron Application**: Main process (`src/services/`, `src/electron/handlers/`), Renderer process (`src/renderer/`)
- **Tests**: `tests/unit/`, `tests/integration/`, `tests/e2e/`
- Backend uses snake_case, Frontend uses camelCase

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization and dependencies

- [ ] T001 Create feature branch `001-csv-bulk-import` from `dev`
- [ ] T002 Install CSV parsing dependencies: `npm install papaparse chardet @types/papaparse`
- [ ] T003 [P] Install validation dependencies: `npm install validator libphonenumber-js @types/validator`
- [ ] T004 [P] Install fuzzy matching dependency: `npm install fuzzball`
- [ ] T005 Create type definitions file `src/types/bulkImport.ts` with base interfaces

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core infrastructure that MUST be complete before ANY user story can be implemented

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [ ] T006 Create `src/services/kg/workflows/CSVParserService.ts` with BaseService skeleton
- [ ] T007 [P] Create `src/services/kg/workflows/ColumnMappingService.ts` with BaseService skeleton
- [ ] T008 [P] Create `src/services/kg/workflows/ValidationService.ts` with BaseService skeleton
- [ ] T009 [P] Create `src/services/kg/workflows/DuplicateDetectionService.ts` with BaseService skeleton
- [ ] T010 Create `src/services/kg/workflows/BulkImportService.ts` with BaseService skeleton
- [ ] T011 Create `src/electron/handlers/migrated/bulkImportHandlers.ts` with IPC handler factory setup
- [ ] T012 [P] Create utility file `src/utils/csvUtils.ts` for CSV parsing helpers
- [ ] T013 [P] Create utility file `src/utils/validationUtils.ts` for validation helpers
- [ ] T014 Create React hook `src/renderer/hooks/useCSVImport.ts` with state management skeleton

**Checkpoint**: Foundation ready - user story implementation can now begin in parallel

---

## Phase 3: User Story 1 - CSV File Upload and Validation (Priority: P1) 🎯 MVP

**Goal**: Users can upload CSV files (up to 50MB) and see preview of first 5 rows with detected delimiter and encoding

**Independent Test**: Upload various CSV files (valid format, invalid format, oversized, empty) and verify appropriate acceptance/rejection with clear error messages

### Tests for User Story 1

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [ ] T015 [P] [US1] Unit test for CSVParserService.parseCSVFile() in `tests/unit/services/kg/workflows/CSVParserService.test.ts`
- [ ] T016 [P] [US1] Unit test for encoding detection in `tests/unit/services/kg/workflows/CSVParserService.test.ts`
- [ ] T017 [P] [US1] Unit test for delimiter detection in `tests/unit/services/kg/workflows/CSVParserService.test.ts`
- [ ] T018 [P] [US1] Unit test for file size validation in `tests/unit/services/kg/workflows/CSVParserService.test.ts`
- [ ] T019 [P] [US1] Unit test for CSV format validation in `tests/unit/services/kg/workflows/CSVParserService.test.ts`

### Implementation for User Story 1

#### Backend Services (Main Process)

- [ ] T020 [P] [US1] Implement encoding detection with chardet in `CSVParserService.detectEncoding()`
- [ ] T021 [P] [US1] Implement delimiter auto-detection in `CSVParserService.detectDelimiter()`
- [ ] T022 [US1] Implement CSV parsing with Papa Parse in `CSVParserService.parseCSVFile()` (depends on T020, T021)
- [ ] T023 [US1] Implement file validation (size, format) in `CSVParserService.validateFile()`
- [ ] T024 [US1] Implement preview generation (first 5 rows) in `CSVParserService.generatePreview()`
- [ ] T025 [US1] Create ImportSession entity in `BulkImportService.createImportSession()`

#### IPC Handlers

- [ ] T026 [US1] Implement `bulk-import:upload-csv` handler in `bulkImportHandlers.ts`
- [ ] T027 [US1] Define Zod validation schema `UploadCSVRequestSchema` in `bulkImportHandlers.ts`
- [ ] T028 [US1] Define Zod validation schema `UploadCSVResponseSchema` in `bulkImportHandlers.ts`
- [ ] T029 [US1] Register IPC handler in `src/electron/handlers/registerHandlers.ts`

#### Frontend Components (Renderer Process)

- [ ] T030 [P] [US1] Create `CSVUploadZone.tsx` component in `src/renderer/components/import/`
- [ ] T031 [P] [US1] Implement drag-drop file upload UI in `CSVUploadZone.tsx`
- [ ] T032 [P] [US1] Implement file validation feedback (size, format) in `CSVUploadZone.tsx`
- [ ] T033 [US1] Create preview display component for first 5 rows in `CSVUploadZone.tsx`
- [ ] T034 [US1] Implement IPC call to `bulk-import:upload-csv` in `useCSVImport.ts`
- [ ] T035 [US1] Create main import page `ImportContacts.tsx` in `src/renderer/pages/`
- [ ] T036 [US1] Add routing for import page in application router

**Checkpoint**: At this point, User Story 1 should be fully functional - users can upload CSV files and see preview

---

## Phase 4: User Story 2 - Automatic Column Mapping (Priority: P1)

**Goal**: Auto-detect CSV columns → PersonalFlow fields mapping with manual adjustment capability

**Independent Test**: Upload CSV with various column naming conventions and verify auto-detection accuracy plus manual correction capability

### Tests for User Story 2

- [ ] T037 [P] [US2] Unit test for auto-mapping logic in `tests/unit/services/kg/workflows/ColumnMappingService.test.ts`
- [ ] T038 [P] [US2] Unit test for fuzzy column name matching in `tests/unit/services/kg/workflows/ColumnMappingService.test.ts`
- [ ] T039 [P] [US2] Unit test for mapping validation in `tests/unit/services/kg/workflows/ColumnMappingService.test.ts`
- [ ] T040 [P] [US2] Unit test for confidence scoring in `tests/unit/services/kg/workflows/ColumnMappingService.test.ts`

### Implementation for User Story 2

#### Backend Services (Main Process)

- [ ] T041 [P] [US2] Implement fuzzy column name matching with fuzzball in `ColumnMappingService.fuzzyMatch()`
- [ ] T042 [P] [US2] Create mapping rules for standard column names in `ColumnMappingService.mappingRules`
- [ ] T043 [US2] Implement auto-mapping algorithm in `ColumnMappingService.autoDetectMappings()` (depends on T041, T042)
- [ ] T044 [US2] Implement mapping validation (required fields check) in `ColumnMappingService.validateMappings()`
- [ ] T045 [US2] Implement confidence scoring algorithm in `ColumnMappingService.calculateConfidence()`
- [ ] T046 [US2] Create ColumnMapping entity storage in `BulkImportService.saveColumnMapping()`

#### IPC Handlers

- [ ] T047 [US2] Implement `bulk-import:configure-mapping` handler in `bulkImportHandlers.ts`
- [ ] T048 [US2] Define Zod schema `ConfigureMappingRequestSchema` in `bulkImportHandlers.ts`

#### Frontend Components (Renderer Process)

- [ ] T049 [P] [US2] Create `ColumnMappingInterface.tsx` component in `src/renderer/components/import/`
- [ ] T050 [P] [US2] Implement column mapping dropdowns with PersonalFlow field options in `ColumnMappingInterface.tsx`
- [ ] T051 [P] [US2] Implement confidence indicator display in `ColumnMappingInterface.tsx`
- [ ] T052 [P] [US2] Implement "Do not import" option for columns in `ColumnMappingInterface.tsx`
- [ ] T053 [US2] Implement real-time preview updates on mapping change in `ColumnMappingInterface.tsx`
- [ ] T054 [US2] Add IPC call to `bulk-import:configure-mapping` in `useCSVImport.ts`
- [ ] T055 [US2] Integrate ColumnMappingInterface into ImportContacts page workflow

**Checkpoint**: Users can see auto-detected mappings and manually adjust them with real-time preview

---

## Phase 5: User Story 3 - Data Validation and Error Reporting (Priority: P1)

**Goal**: Validate all CSV data (email format, phone format, required fields) and generate downloadable error report

**Independent Test**: Import CSV with mixed valid/invalid data and verify comprehensive validation with downloadable error report

### Tests for User Story 3

- [ ] T056 [P] [US3] Unit test for email validation in `tests/unit/services/kg/workflows/ValidationService.test.ts`
- [ ] T057 [P] [US3] Unit test for phone validation in `tests/unit/services/kg/workflows/ValidationService.test.ts`
- [ ] T058 [P] [US3] Unit test for phone normalization in `tests/unit/services/kg/workflows/ValidationService.test.ts`
- [ ] T059 [P] [US3] Unit test for required field validation in `tests/unit/services/kg/workflows/ValidationService.test.ts`
- [ ] T060 [P] [US3] Unit test for duplicate detection within CSV in `tests/unit/services/kg/workflows/ValidationService.test.ts`
- [ ] T061 [P] [US3] Unit test for validation report generation in `tests/unit/services/kg/workflows/ValidationService.test.ts`

### Implementation for User Story 3

#### Backend Services (Main Process)

- [ ] T062 [P] [US3] Implement email validation with validator.js in `ValidationService.validateEmail()`
- [ ] T063 [P] [US3] Implement phone validation with libphonenumber-js in `ValidationService.validatePhone()`
- [ ] T064 [P] [US3] Implement phone number normalization (E.164) in `ValidationService.normalizePhone()`
- [ ] T065 [US3] Implement required field validation in `ValidationService.validateRequiredFields()`
- [ ] T066 [US3] Implement duplicate detection within CSV in `ValidationService.findDuplicatesInCSV()`
- [ ] T067 [US3] Implement batch validation processing in `ValidationService.validateBatch()`
- [ ] T068 [US3] Implement error report generation (CSV format) in `ValidationService.generateErrorReport()`
- [ ] T069 [US3] Create ValidationResult entity storage in `BulkImportService.saveValidationResult()`

#### IPC Handlers

- [ ] T070 [US3] Implement `bulk-import:validate` handler in `bulkImportHandlers.ts`
- [ ] T071 [US3] Implement `bulk-import:download-error-report` handler in `bulkImportHandlers.ts`

#### Frontend Components (Renderer Process)

- [ ] T072 [P] [US3] Create `ValidationResults.tsx` component in `src/renderer/components/import/`
- [ ] T073 [P] [US3] Implement validation summary display (valid/error counts) in `ValidationResults.tsx`
- [ ] T074 [P] [US3] Implement error list with row numbers in `ValidationResults.tsx`
- [ ] T075 [P] [US3] Implement download error report button in `ValidationResults.tsx`
- [ ] T076 [US3] Add IPC calls for validation endpoints in `useCSVImport.ts`
- [ ] T077 [US3] Integrate ValidationResults into ImportContacts page workflow

**Checkpoint**: Validation catches all errors and generates downloadable error report

---

## Phase 6: User Story 4 - Import Execution with Knowledge Graph (Priority: P1)

**Goal**: Import contacts into Knowledge Graph creating Contact, Email, Phone, Company entities with proper relationships

**Independent Test**: Import contacts and verify entities/relationships created correctly in SQLite database

### Tests for User Story 4

- [ ] T078 [P] [US4] Integration test for Contact entity creation in `tests/integration/kg/bulk-import.test.ts`
- [ ] T079 [P] [US4] Integration test for Email entity + has_email relationship in `tests/integration/kg/bulk-import.test.ts`
- [ ] T080 [P] [US4] Integration test for Phone entity + has_phone relationship in `tests/integration/kg/bulk-import.test.ts`
- [ ] T081 [P] [US4] Integration test for Company entity linking in `tests/integration/kg/bulk-import.test.ts`
- [ ] T082 [P] [US4] Integration test for batch processing with transactions in `tests/integration/kg/bulk-import.test.ts`
- [ ] T083 [P] [US4] Integration test for error handling and rollback in `tests/integration/kg/bulk-import.test.ts`

### Implementation for User Story 4

#### Backend Services (Main Process)

- [ ] T084 [US4] Implement batch processing (100 rows per batch) in `BulkImportService.processBatch()`
- [ ] T085 [US4] Implement Contact entity creation via EntityRepository in `BulkImportService.createContactEntity()`
- [ ] T086 [US4] Implement Email entity creation via EntityRepository in `BulkImportService.createEmailEntity()`
- [ ] T087 [US4] Implement Phone entity creation via EntityRepository in `BulkImportService.createPhoneEntity()`
- [ ] T088 [US4] Implement Company entity creation/linking via EntityRepository in `BulkImportService.createOrLinkCompany()`
- [ ] T089 [US4] Implement has_email relationship creation in `BulkImportService.linkEmailToContact()`
- [ ] T090 [US4] Implement has_phone relationship creation in `BulkImportService.linkPhoneToContact()`
- [ ] T091 [US4] Implement works_at relationship creation in `BulkImportService.linkContactToCompany()`
- [ ] T092 [US4] Implement transaction handling with rollback on error in `BulkImportService.importBatch()`
- [ ] T093 [US4] Implement import orchestration in `BulkImportService.startImport()`
- [ ] T094 [US4] Create ImportError entity storage for failed rows in `BulkImportService.logImportError()`
- [ ] T095 [US4] Update ImportSession entity with progress in `BulkImportService.updateSessionProgress()`

#### IPC Handlers

- [ ] T096 [US4] Implement `bulk-import:start` handler in `bulkImportHandlers.ts`
- [ ] T097 [US4] Define Zod schema `StartImportRequestSchema` in `bulkImportHandlers.ts`
- [ ] T098 [US4] Implement `bulk-import:progress` event emission in `BulkImportService`
- [ ] T099 [US4] Implement `bulk-import:complete` event emission in `BulkImportService`
- [ ] T100 [US4] Implement `bulk-import:error` event emission in `BulkImportService`

#### Frontend Components (Renderer Process)

- [ ] T101 [P] [US4] Create `ImportProgress.tsx` component in `src/renderer/components/import/`
- [ ] T102 [P] [US4] Implement progress bar with percentage in `ImportProgress.tsx`
- [ ] T103 [P] [US4] Implement real-time counts (imported, errors, skipped) in `ImportProgress.tsx`
- [ ] T104 [P] [US4] Implement cancel button with confirmation in `ImportProgress.tsx`
- [ ] T105 [US4] Create `ImportSummary.tsx` component in `src/renderer/components/import/`
- [ ] T106 [US4] Implement final statistics display in `ImportSummary.tsx`
- [ ] T107 [US4] Implement download error report button in `ImportSummary.tsx`
- [ ] T108 [US4] Implement "View imported contacts" navigation in `ImportSummary.tsx`
- [ ] T109 [US4] Add IPC event listeners for progress/complete/error in `useCSVImport.ts`
- [ ] T110 [US4] Add IPC call to `bulk-import:start` in `useCSVImport.ts`
- [ ] T111 [US4] Integrate ImportProgress and ImportSummary into ImportContacts page workflow

**Checkpoint**: Import creates entities and relationships in Knowledge Graph, users see progress and summary

---

## Phase 7: User Story 5 - Duplicate Detection (Priority: P2)

**Goal**: Detect duplicates between CSV and existing contacts with three handling modes (skip, update, create anyway)

**Independent Test**: Import CSV where 30% match existing contacts by email, 20% by fuzzy name matching, verify all three handling modes work

### Tests for User Story 5

- [ ] T112 [P] [US5] Integration test for exact email matching in `tests/integration/kg/duplicate-detection.test.ts`
- [ ] T113 [P] [US5] Integration test for fuzzy name matching in `tests/integration/kg/duplicate-detection.test.ts`
- [ ] T114 [P] [US5] Integration test for skip handling mode in `tests/integration/kg/duplicate-detection.test.ts`
- [ ] T115 [P] [US5] Integration test for update handling mode in `tests/integration/kg/duplicate-detection.test.ts`
- [ ] T116 [P] [US5] Integration test for create anyway handling mode in `tests/integration/kg/duplicate-detection.test.ts`

### Implementation for User Story 5

#### Backend Services (Main Process)

- [ ] T117 [P] [US5] Implement exact email matching in `DuplicateDetectionService.findByEmail()`
- [ ] T118 [P] [US5] Implement fuzzy name matching with fuzzball in `DuplicateDetectionService.findByName()`
- [ ] T119 [US5] Implement duplicate confidence scoring in `DuplicateDetectionService.calculateConfidence()`
- [ ] T120 [US5] Implement "skip" handling mode in `BulkImportService.handleDuplicateSkip()`
- [ ] T121 [US5] Implement "update" handling mode in `BulkImportService.handleDuplicateUpdate()`
- [ ] T122 [US5] Implement "create anyway" handling mode in `BulkImportService.handleDuplicateCreate()`
- [ ] T123 [US5] Integrate duplicate detection into import workflow in `BulkImportService.importWithDuplicateDetection()`

#### Frontend Components (Renderer Process)

- [ ] T124 [P] [US5] Create `DuplicateReview.tsx` component in `src/renderer/components/import/`
- [ ] T125 [P] [US5] Implement side-by-side comparison UI in `DuplicateReview.tsx`
- [ ] T126 [P] [US5] Implement confidence score display in `DuplicateReview.tsx`
- [ ] T127 [P] [US5] Implement merge decision interface in `DuplicateReview.tsx`
- [ ] T128 [US5] Add duplicate handling options to import configuration in `ImportContacts.tsx`
- [ ] T129 [US5] Integrate DuplicateReview into ImportContacts page workflow

**Checkpoint**: Duplicate detection works with all three handling modes

---

## Phase 8: User Story 6 - Progress Monitoring and Cancellation (Priority: P2)

**Goal**: Real-time progress updates with estimated time remaining and clean cancellation capability

**Independent Test**: Import 3000-row CSV and verify progress updates smoothly, time estimate is accurate (±50%), cancellation works without data corruption

### Implementation for User Story 6

#### Backend Services (Main Process)

- [ ] T130 [US6] Implement progress event emission after each batch in `BulkImportService.emitProgress()`
- [ ] T131 [US6] Implement estimated time remaining calculation in `BulkImportService.calculateETA()`
- [ ] T132 [US6] Implement cancellation flag checking between batches in `BulkImportService.checkCancellation()`
- [ ] T133 [US6] Implement clean cancellation logic in `BulkImportService.cancelImport()`

#### IPC Handlers

- [ ] T134 [US6] Implement `bulk-import:cancel` handler in `bulkImportHandlers.ts`

#### Frontend Components (Renderer Process)

- [ ] T135 [US6] Enhance ImportProgress with estimated time remaining display
- [ ] T136 [US6] Enhance ImportProgress with batch progress display
- [ ] T137 [US6] Implement cancellation confirmation dialog in `ImportProgress.tsx`
- [ ] T138 [US6] Add IPC call to `bulk-import:cancel` in `useCSVImport.ts`

**Checkpoint**: Progress updates smoothly, cancellation works without corrupting data

---

## Phase 9: User Story 7 - Import History (Priority: P3)

**Goal**: Track and display import history with summary statistics

**Independent Test**: Complete multiple imports and verify history displays all imports with accurate statistics

### Implementation for User Story 7

#### Backend Services (Main Process)

- [ ] T139 [US7] Implement import history retrieval in `BulkImportService.getImportHistory()`
- [ ] T140 [US7] Implement pagination for import history in `BulkImportService.getImportHistory()`

#### IPC Handlers

- [ ] T141 [US7] Implement `bulk-import:get-history` handler in `bulkImportHandlers.ts`
- [ ] T142 [US7] Implement `bulk-import:get-status` handler in `bulkImportHandlers.ts`

#### Frontend Components (Renderer Process)

- [ ] T143 [P] [US7] Enhance ImportSummary with "Import Another File" workflow
- [ ] T144 [P] [US7] Create import history page/component (if needed)
- [ ] T145 [US7] Add IPC call to `bulk-import:get-history` in `useCSVImport.ts`

**Checkpoint**: Import history displays all imports with accurate statistics

---

## Phase 10: Polish & Cross-Cutting Concerns

**Purpose**: Improvements that affect multiple user stories

- [ ] T146 [P] Add comprehensive error handling with user-friendly messages across all services
- [ ] T147 [P] Add logging for all import operations (sanitize PII in logs)
- [ ] T148 [P] Implement secure deletion of temporary CSV files in `CSVParserService.cleanup()`
- [ ] T149 [P] Add TypeScript strict mode validation for all new files
- [ ] T150 [P] Add ESLint validation for all new files
- [ ] T151 Performance optimization: profile batch processing and optimize bottlenecks
- [ ] T152 Security review: validate all IPC inputs with Zod schemas
- [ ] T153 [P] Add unit tests for utility functions in `tests/unit/utils/`
- [ ] T154 [P] Add E2E test for complete import workflow in `tests/e2e/import-workflow.spec.ts`
- [ ] T155 Documentation: update CLAUDE.md with import service patterns
- [ ] T156 Validate quickstart.md implementation guide against actual implementation
- [ ] T157 Run full test suite and ensure 100% pass rate
- [ ] T158 Memory profiling: verify <500MB usage for 50MB CSV files
- [ ] T159 Performance benchmarking: verify 100 contacts/second throughput

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies - can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion - BLOCKS all user stories
- **User Stories (Phase 3-9)**: All depend on Foundational phase completion
  - US1 (P1): Can start after Foundational - No dependencies on other stories
  - US2 (P1): Can start after Foundational - No dependencies on other stories
  - US3 (P1): Can start after Foundational - No dependencies on other stories
  - US4 (P1): Can start after Foundational - Requires US1-US3 for complete workflow
  - US5 (P2): Can start after Foundational - Integrates with US4 but independently testable
  - US6 (P2): Can start after US4 - Enhances progress monitoring
  - US7 (P3): Can start after US4 - Adds history tracking
- **Polish (Phase 10)**: Depends on all user stories being complete

### User Story Dependencies

- **US1 (P1)**: Foundation only - independently testable
- **US2 (P1)**: Foundation only - independently testable
- **US3 (P1)**: Foundation only - independently testable
- **US4 (P1)**: Foundation only - integrates with US1-US3 for full workflow
- **US5 (P2)**: Foundation + US4 - enhances import with duplicate detection
- **US6 (P2)**: Foundation + US4 - enhances progress monitoring
- **US7 (P3)**: Foundation + US4 - adds history tracking

### Within Each User Story

- Tests (where included) MUST be written and FAIL before implementation
- Backend services before IPC handlers
- IPC handlers before frontend components
- Core implementation before integration
- Story complete before moving to next priority

### Parallel Opportunities

- All Setup tasks marked [P] can run in parallel (T002-T005)
- All Foundational tasks marked [P] can run in parallel (T007-T009, T012-T013)
- US1, US2, US3 can be worked on in parallel after Foundational phase
- Within each user story, tasks marked [P] can run in parallel
- Test writing can happen in parallel for different user stories

---

## Parallel Example: User Story 1

```bash
# Write all US1 tests in parallel:
Task T015: "Unit test for CSVParserService.parseCSVFile()"
Task T016: "Unit test for encoding detection"
Task T017: "Unit test for delimiter detection"
Task T018: "Unit test for file size validation"
Task T019: "Unit test for CSV format validation"

# Implement backend components in parallel:
Task T020: "Implement encoding detection"
Task T021: "Implement delimiter auto-detection"

# Implement frontend components in parallel:
Task T030: "Create CSVUploadZone.tsx component"
Task T031: "Implement drag-drop file upload UI"
Task T032: "Implement file validation feedback"
```

---

## Implementation Strategy

### MVP First (User Stories 1-4 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL - blocks all stories)
3. Complete Phase 3: User Story 1 (CSV Upload)
4. Complete Phase 4: User Story 2 (Column Mapping)
5. Complete Phase 5: User Story 3 (Validation)
6. Complete Phase 6: User Story 4 (Import Execution)
7. **STOP and VALIDATE**: Test complete import workflow end-to-end
8. Deploy/demo if ready (MVP complete!)

### Incremental Delivery

1. Complete Setup + Foundational → Foundation ready
2. Add US1 → Test independently → Upload works
3. Add US2 → Test independently → Mapping works
4. Add US3 → Test independently → Validation works
5. Add US4 → Test independently → Import works (MVP!)
6. Add US5 → Test independently → Duplicate detection works
7. Add US6 → Test independently → Progress monitoring works
8. Add US7 → Test independently → History tracking works
9. Each story adds value without breaking previous stories

### Parallel Team Strategy

With multiple developers:

1. Team completes Setup + Foundational together
2. Once Foundational is done:
   - Developer A: User Story 1 (CSV Upload)
   - Developer B: User Story 2 (Column Mapping)
   - Developer C: User Story 3 (Validation)
3. After US1-3 complete:
   - Developer A: User Story 4 (Import Execution)
   - Developer B: User Story 5 (Duplicate Detection)
   - Developer C: User Story 6 (Progress Monitoring)
4. Stories complete and integrate independently

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story (US1-US7)
- Each user story should be independently completable and testable
- Backend uses snake_case, Frontend uses camelCase
- All IPC requests validated with Zod schemas
- All services extend BaseService and use RepositoryManager
- All entities stored in Knowledge Graph (entities/relations tables)
- Verify tests fail before implementing (TDD approach)
- Commit after each task or logical group
- Stop at any checkpoint to validate story independently
- Follow quickstart.md for implementation guidance
- Reference data-model.md for entity structures
- Reference contracts/ipc-channels.md for IPC contracts
