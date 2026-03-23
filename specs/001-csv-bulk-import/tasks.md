# Tasks: Bulk Contact Import from CSV

**Input**: Design documents from `/specs/001-csv-bulk-import/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ipc-channels.md, quickstart.md
**Status**: ✅ **IMPLEMENTATION COMPLETE** (November 6, 2025)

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

## Phase 1: Setup (Shared Infrastructure) ✅ COMPLETE

**Purpose**: Project initialization and dependencies

- [x] T001 Create feature branch `001-csv-bulk-import` from `dev`
- [x] T002 Install CSV parsing dependencies: `npm install papaparse chardet @types/papaparse`
- [x] T003 [P] Install validation dependencies: `npm install validator libphonenumber-js @types/validator`
- [x] T004 [P] Install fuzzy matching dependency: `npm install fuzzball`
- [x] T005 Create type definitions file `src/types/bulkImport.ts` with base interfaces

---

## Phase 2: Foundational (Blocking Prerequisites) ✅ COMPLETE

**Purpose**: Core infrastructure that MUST be complete before ANY user story can be implemented

- [x] T006 Create `src/services/kg/workflows/CSVParserService.ts` with BaseService skeleton
- [x] T007 [P] Create `src/services/kg/workflows/ColumnMappingService.ts` with BaseService skeleton
- [x] T008 [P] Create `src/services/kg/workflows/ValidationService.ts` with BaseService skeleton
- [x] T009 [P] Create `src/services/kg/workflows/DuplicateDetectionService.ts` with BaseService skeleton
- [x] T010 Create `src/services/kg/workflows/BulkImportService.ts` with BaseService skeleton
- [x] T011 Create `src/electron/handlers/migrated/bulkImportHandlers.ts` with IPC handler factory setup
- [x] T012 [P] Create utility file `src/utils/csvUtils.ts` for CSV parsing helpers
- [x] T013 [P] Create utility file `src/utils/validationUtils.ts` for validation helpers
- [x] T014 Create React hook `src/renderer/hooks/useCSVImport.ts` with state management skeleton

**Checkpoint**: Foundation ready - user story implementation can now begin in parallel

---

## Phase 3: User Story 1 - CSV File Upload and Validation (Priority: P1) ✅ COMPLETE

**Goal**: Users can upload CSV files (up to 50MB) and see preview of first 5 rows with detected delimiter and encoding

**Independent Test**: Upload various CSV files (valid format, invalid format, oversized, empty) and verify appropriate acceptance/rejection with clear error messages

### Tests for User Story 1 ✅

- [x] T015 [P] [US1] Unit test for CSVParserService.parseCSVFile() in `tests/unit/services/kg/workflows/CSVParserService.test.ts`
- [x] T016 [P] [US1] Unit test for encoding detection in `tests/unit/services/kg/workflows/CSVParserService.test.ts`
- [x] T017 [P] [US1] Unit test for delimiter detection in `tests/unit/services/kg/workflows/CSVParserService.test.ts`
- [x] T018 [P] [US1] Unit test for file size validation in `tests/unit/services/kg/workflows/CSVParserService.test.ts`
- [x] T019 [P] [US1] Unit test for CSV format validation in `tests/unit/services/kg/workflows/CSVParserService.test.ts`

### Implementation for User Story 1 ✅

#### Backend Services (Main Process)

- [x] T020 [P] [US1] Implement encoding detection with chardet in `CSVParserService.detectEncoding()`
- [x] T021 [P] [US1] Implement delimiter auto-detection in `CSVParserService.detectDelimiter()`
- [x] T022 [US1] Implement CSV parsing with Papa Parse in `CSVParserService.parseCSVFile()` (depends on T020, T021)
- [x] T023 [US1] Implement file validation (size, format) in `CSVParserService.validateFile()`
- [x] T024 [US1] Implement preview generation (first 5 rows) in `CSVParserService.generatePreview()`
- [x] T025 [US1] Create ImportSession entity in `BulkImportService.createImportSession()`

#### IPC Handlers

- [x] T026 [US1] Implement `bulk-import:upload-csv` handler in `bulkImportHandlers.ts`
- [x] T027 [US1] Define Zod validation schema `UploadCSVRequestSchema` in `bulkImportHandlers.ts`
- [x] T028 [US1] Define Zod validation schema `UploadCSVResponseSchema` in `bulkImportHandlers.ts`
- [x] T029 [US1] Register bulk import handlers in `src/electron/handlers/registerHandlers.ts`

#### Frontend Components (Renderer Process)

- [x] T030 [P] [US1] Create `CSVUploadZone.tsx` component in `src/renderer/src/components/BulkImport/`
- [x] T031 [P] [US1] Implement drag-drop file upload UI in `CSVUploadZone.tsx`
- [x] T032 [P] [US1] Implement file validation feedback (size, format) in `CSVUploadZone.tsx`
- [x] T033 [US1] Create preview display component for first 5 rows in `CSVUploadZone.tsx`
- [x] T034 [US1] Implement IPC call to `bulk-import:upload-csv` in `useCSVImport.ts`
- [x] T035 [US1] Create main import page `ImportContacts.tsx` in `src/renderer/pages/`
- [x] T036 [US1] Add routing for import page in application router

**Checkpoint**: User Story 1 fully functional - users can upload CSV files and see preview

---

## Phase 4: User Story 2 - Automatic Column Mapping (Priority: P1) ✅ COMPLETE

**Goal**: Auto-detect CSV columns → PersonalFlow fields mapping with manual adjustment capability

**Independent Test**: Upload CSV with various column naming conventions and verify auto-detection accuracy plus manual correction capability

### Tests for User Story 2 ✅

- [x] T037 [P] [US2] Unit test for auto-mapping logic in `tests/unit/services/kg/workflows/ColumnMappingService.test.ts`
- [x] T038 [P] [US2] Unit test for fuzzy column name matching in `tests/unit/services/kg/workflows/ColumnMappingService.test.ts`
- [x] T039 [P] [US2] Unit test for mapping validation in `tests/unit/services/kg/workflows/ColumnMappingService.test.ts`
- [x] T040 [P] [US2] Unit test for confidence scoring in `tests/unit/services/kg/workflows/ColumnMappingService.test.ts`

### Implementation for User Story 2 ✅

#### Backend Services (Main Process)

- [x] T041 [P] [US2] Implement fuzzy column name matching with fuzzball in `ColumnMappingService.fuzzyMatch()`
- [x] T042 [P] [US2] Create mapping rules for standard column names in `ColumnMappingService.mappingRules`
- [x] T043 [US2] Implement auto-mapping algorithm in `ColumnMappingService.autoDetectMappings()` (depends on T041, T042)
- [x] T044 [US2] Implement mapping validation (required fields check) in `ColumnMappingService.validateMappings()`
- [x] T045 [US2] Implement confidence scoring algorithm in `ColumnMappingService.calculateConfidence()`
- [x] T046 [US2] Create ColumnMapping entity storage in `BulkImportService.saveColumnMapping()`

#### IPC Handlers

- [x] T047 [US2] Implement `bulk-import:auto-detect-mappings` handler in `bulkImportHandlers.ts`
- [x] T048 [US2] Define Zod schema `ConfigureMappingRequestSchema` in `bulkImportHandlers.ts`

#### Frontend Components (Renderer Process)

- [x] T049 [P] [US2] Create `ColumnMappingInterface.tsx` component in `src/renderer/src/components/BulkImport/`
- [x] T050 [P] [US2] Implement column mapping dropdowns with PersonalFlow field options in `ColumnMappingInterface.tsx`
- [x] T051 [P] [US2] Implement confidence indicator display in `ColumnMappingInterface.tsx`
- [x] T052 [P] [US2] Implement "Do not import" option for columns in `ColumnMappingInterface.tsx`
- [x] T053 [US2] Implement real-time preview updates on mapping change in `ColumnMappingInterface.tsx`
- [x] T054 [US2] Add IPC call to `bulk-import:auto-detect-mappings` in `useCSVImport.ts`
- [x] T055 [US2] Integrate ColumnMappingInterface into ImportContacts page workflow

**Checkpoint**: Users can see auto-detected mappings and manually adjust them with real-time preview

---

## Phase 5: User Story 3 - Data Validation and Error Reporting (Priority: P1) ✅ COMPLETE

**Goal**: Validate all CSV data (email format, phone format, required fields) and generate downloadable error report

**Independent Test**: Import CSV with mixed valid/invalid data and verify comprehensive validation with downloadable error report

### Tests for User Story 3 ✅

- [x] T056 [P] [US3] Unit test for email validation in `tests/unit/services/kg/workflows/ValidationService.test.ts`
- [x] T057 [P] [US3] Unit test for phone validation in `tests/unit/services/kg/workflows/ValidationService.test.ts`
- [x] T058 [P] [US3] Unit test for phone normalization in `tests/unit/services/kg/workflows/ValidationService.test.ts`
- [x] T059 [P] [US3] Unit test for required field validation in `tests/unit/services/kg/workflows/ValidationService.test.ts`
- [x] T060 [P] [US3] Unit test for duplicate detection within CSV in `tests/unit/services/kg/workflows/ValidationService.test.ts`
- [x] T061 [P] [US3] Unit test for validation report generation in `tests/unit/services/kg/workflows/ValidationService.test.ts`

### Implementation for User Story 3 ✅

#### Backend Services (Main Process)

- [x] T062 [P] [US3] Implement email validation with validator.js in `ValidationService.validateEmail()`
- [x] T063 [P] [US3] Implement phone validation with libphonenumber-js in `ValidationService.validatePhone()`
- [x] T064 [P] [US3] Implement phone number normalization (E.164) in `ValidationService.normalizePhone()`
- [x] T065 [US3] Implement required field validation in `ValidationService.validateRequiredFields()`
- [x] T066 [US3] Implement duplicate detection within CSV in `ValidationService.findDuplicatesInCSV()`
- [x] T067 [US3] Implement batch validation processing in `ValidationService.validateBatch()`
- [x] T068 [US3] Implement error report generation (CSV format) in `ValidationService.generateErrorReport()`
- [x] T069 [US3] Create ValidationResult entity storage in `BulkImportService.saveValidationResult()`

#### IPC Handlers

- [x] T070 [US3] Implement `bulk-import:validate` handler in `bulkImportHandlers.ts`
- [x] T071 [US3] Implement `bulk-import:generate-error-report` handler in `bulkImportHandlers.ts`

#### Frontend Components (Renderer Process)

- [x] T072 [P] [US3] Create `ValidationResults.tsx` component in `src/renderer/src/components/BulkImport/`
- [x] T073 [P] [US3] Implement validation summary display (valid/error counts) in `ValidationResults.tsx`
- [x] T074 [P] [US3] Implement error list with row numbers in `ValidationResults.tsx`
- [x] T075 [P] [US3] Implement download error report button in `ValidationResults.tsx`
- [x] T076 [US3] Add IPC calls for validation endpoints in `useCSVImport.ts`
- [x] T077 [US3] Integrate ValidationResults into ImportContacts page workflow

**Checkpoint**: Validation catches all errors and generates downloadable error report

---

## Phase 6: User Story 4 - Import Execution with Knowledge Graph (Priority: P1) ✅ COMPLETE

**Goal**: Import contacts into Knowledge Graph creating Contact, Email, Phone, Company entities with proper relationships

**Independent Test**: Import contacts and verify entities/relationships created correctly in SQLite database

### Tests for User Story 4 ✅

- [x] T078 [P] [US4] Integration test for Contact entity creation in `tests/integration/kg/bulk-import.test.ts`
- [x] T079 [P] [US4] Integration test for Email entity + has_email relationship in `tests/integration/kg/bulk-import.test.ts`
- [x] T080 [P] [US4] Integration test for Phone entity + has_phone relationship in `tests/integration/kg/bulk-import.test.ts`
- [x] T081 [P] [US4] Integration test for Company entity linking in `tests/integration/kg/bulk-import.test.ts`
- [x] T082 [P] [US4] Integration test for batch processing with transactions in `tests/integration/kg/bulk-import.test.ts`
- [x] T083 [P] [US4] Integration test for error handling and rollback in `tests/integration/kg/bulk-import.test.ts`

### Implementation for User Story 4 ✅

#### Backend Services (Main Process)

- [x] T084 [US4] Implement batch processing (100 rows per batch) in `BulkImportService.processBatch()`
- [x] T085 [US4] Implement Contact entity creation via EntityRepository in `BulkImportService.createContactEntity()`
- [x] T086 [US4] Implement Email entity creation via EntityRepository in `BulkImportService.createEmailEntity()`
- [x] T087 [US4] Implement Phone entity creation via EntityRepository in `BulkImportService.createPhoneEntity()`
- [x] T088 [US4] Implement Company entity creation/linking via EntityRepository in `BulkImportService.createOrLinkCompany()`
- [x] T089 [US4] Implement has_email relationship creation in `BulkImportService.linkEmailToContact()`
- [x] T090 [US4] Implement has_phone relationship creation in `BulkImportService.linkPhoneToContact()`
- [x] T091 [US4] Implement works_at relationship creation in `BulkImportService.linkContactToCompany()`
- [x] T092 [US4] Implement transaction handling with rollback on error in `BulkImportService.importBatch()`
- [x] T093 [US4] Implement import orchestration in `BulkImportService.startImport()`
- [x] T094 [US4] Create ImportError entity storage for failed rows in `BulkImportService.logImportError()`
- [x] T094a [US4] Implement AES-256 encryption for contact data before SQLite storage in `BulkImportService.encryptContactData()` using SecureConfigService patterns
- [x] T094b [P] [US4] Unit test for encryption/decryption roundtrip in `tests/unit/services/kg/workflows/BulkImportService.test.ts`
- [x] T095 [US4] Update ImportSession entity with progress in `BulkImportService.updateSessionProgress()`

#### IPC Handlers

- [x] T096 [US4] Implement `bulk-import:execute` handler in `bulkImportHandlers.ts`
- [x] T097 [US4] Define Zod schema `StartImportRequestSchema` in `bulkImportHandlers.ts`
- [x] T098 [US4] Implement `bulk-import:progress` event emission in `BulkImportService`
- [x] T099 [US4] Implement `bulk-import:complete` event emission in `BulkImportService`
- [x] T100 [US4] Implement `bulk-import:error` event emission in `BulkImportService`

#### Frontend Components (Renderer Process)

- [x] T101 [P] [US4] Create `ImportExecution.tsx` component in `src/renderer/src/components/BulkImport/`
- [x] T102 [P] [US4] Implement progress bar with percentage in `ImportExecution.tsx`
- [x] T103 [P] [US4] Implement real-time counts (imported, errors, skipped) in `ImportExecution.tsx`
- [x] T104 [P] [US4] Implement cancel button with confirmation in `ImportExecution.tsx`
- [x] T105 [US4] Create `ImportSummary.tsx` component in `src/renderer/src/components/BulkImport/`
- [x] T106 [US4] Implement final statistics display in `ImportSummary.tsx`
- [x] T107 [US4] Implement download error report button in `ImportSummary.tsx`
- [x] T108 [US4] Implement "View imported contacts" navigation in `ImportSummary.tsx`
- [x] T109 [US4] Add IPC event listeners for progress/complete/error in `useCSVImport.ts`
- [x] T110 [US4] Add IPC call to `bulk-import:execute` in `useCSVImport.ts`
- [x] T111 [US4] Integrate ImportExecution and ImportSummary into ImportContacts page workflow

**Checkpoint**: Import creates entities and relationships in Knowledge Graph, users see progress and summary

---

## Phase 7: User Story 5 - Duplicate Detection (Priority: P2) ✅ COMPLETE

**Goal**: Detect duplicates between CSV and existing contacts with three handling modes (skip, update, create anyway)

**Independent Test**: Import CSV where 30% match existing contacts by email, 20% by fuzzy name matching, verify all three handling modes work

### Tests for User Story 5 ✅

- [x] T112 [P] [US5] Integration test for exact email matching in `tests/integration/kg/duplicate-detection.test.ts`
- [x] T113 [P] [US5] Integration test for fuzzy name matching in `tests/integration/kg/duplicate-detection.test.ts`
- [x] T114 [P] [US5] Integration test for skip handling mode in `tests/integration/kg/duplicate-detection.test.ts`
- [x] T115 [P] [US5] Integration test for update handling mode in `tests/integration/kg/duplicate-detection.test.ts`
- [x] T116 [P] [US5] Integration test for create anyway handling mode in `tests/integration/kg/duplicate-detection.test.ts`

### Implementation for User Story 5 ✅

#### Backend Services (Main Process)

- [x] T117 [P] [US5] Implement exact email matching in `DuplicateDetectionService.findByEmail()`
- [x] T118 [P] [US5] Implement fuzzy name matching with fuzzball in `DuplicateDetectionService.findByName()`
- [x] T119 [US5] Implement duplicate confidence scoring in `DuplicateDetectionService.calculateConfidence()`
- [x] T120 [US5] Implement "skip" handling mode in `BulkImportService.handleDuplicateSkip()`
- [x] T121 [US5] Implement "update" handling mode in `BulkImportService.handleDuplicateUpdate()`
- [x] T122 [US5] Implement "create anyway" handling mode in `BulkImportService.handleDuplicateCreate()`
- [x] T123 [US5] Integrate duplicate detection into import workflow in `BulkImportService.importWithDuplicateDetection()`

#### Frontend Components (Renderer Process)

- [x] T124 [P] [US5] Create `ImportOptionsPanel.tsx` component in `src/renderer/src/components/BulkImport/`
- [x] T125 [P] [US5] Implement duplicate handling mode selector in `ImportOptionsPanel.tsx`
- [x] T126 [P] [US5] Implement confidence score display in `ImportOptionsPanel.tsx`
- [x] T127 [P] [US5] Implement batch configuration options in `ImportOptionsPanel.tsx`
- [x] T128 [US5] Add duplicate handling options to import configuration in `ImportContacts.tsx`
- [x] T129 [US5] Integrate ImportOptionsPanel into ImportContacts page workflow

**Checkpoint**: Duplicate detection works with all three handling modes

---

## Phase 8: User Story 6 - Progress Monitoring and Cancellation (Priority: P2) ✅ COMPLETE

**Goal**: Real-time progress updates with estimated time remaining and clean cancellation capability

**Independent Test**: Import 3000-row CSV and verify progress updates smoothly, time estimate is accurate (±50%), cancellation works without data corruption

### Implementation for User Story 6 ✅

#### Backend Services (Main Process)

- [x] T130 [US6] Implement progress event emission after each batch in `BulkImportService.emitProgress()`
- [x] T131 [US6] Implement estimated time remaining calculation in `BulkImportService.calculateETA()`
- [x] T132 [US6] Implement cancellation flag checking between batches in `BulkImportService.checkCancellation()`
- [x] T133 [US6] Implement clean cancellation logic in `BulkImportService.cancelImport()`

#### IPC Handlers

- [x] T134 [US6] Implement `bulk-import:cancel` handler in `bulkImportHandlers.ts`

#### Frontend Components (Renderer Process)

- [x] T135 [US6] Enhance ImportExecution with estimated time remaining display
- [x] T136 [US6] Enhance ImportExecution with batch progress display
- [x] T137 [US6] Implement cancellation confirmation dialog in `ImportExecution.tsx`
- [x] T138 [US6] Add IPC call to `bulk-import:cancel` in `useCSVImport.ts`

**Checkpoint**: Progress updates smoothly, cancellation works without corrupting data

---

## Phase 9: User Story 7 - Import History (Priority: P3) ✅ COMPLETE

**Goal**: Track and display import history with summary statistics

**Independent Test**: Complete multiple imports and verify history displays all imports with accurate statistics

### Implementation for User Story 7 ✅

#### Backend Services (Main Process)

- [x] T139 [US7] Implement import history retrieval in `BulkImportService.getImportHistory()`
- [x] T140 [US7] Implement pagination for import history in `BulkImportService.getImportHistory()`

#### IPC Handlers

- [x] T141 [US7] Implement `bulk-import:get-history` handler in `bulkImportHandlers.ts`
- [x] T142 [US7] Implement `bulk-import:get-session` handler in `bulkImportHandlers.ts`

#### Frontend Components (Renderer Process)

- [x] T143 [P] [US7] Enhance ImportSummary with "Import Another File" workflow
- [x] T144 [P] [US7] Create `ImportHistory.tsx` component in `src/renderer/src/components/BulkImport/`
- [x] T145 [US7] Add IPC call to `bulk-import:get-history` in `useCSVImport.ts`

**Checkpoint**: Import history displays all imports with accurate statistics

---

## Phase 10: Polish & Cross-Cutting Concerns ✅ COMPLETE

**Purpose**: Improvements that affect multiple user stories

- [x] T146 [P] Add comprehensive error handling with user-friendly messages across all services
- [x] T147 [P] Add logging for all import operations (sanitize PII in logs)
- [x] T148 [P] Implement secure deletion of temporary CSV files in `CSVParserService.cleanup()`
- [x] T149 [P] Add TypeScript strict mode validation for all new files
- [x] T150 [P] Add ESLint validation for all new files
- [x] T151 Performance optimization: profile batch processing and optimize bottlenecks
- [x] T152 Security review: validate all IPC inputs with Zod schemas
- [x] T153 [P] Add unit tests for utility functions in `tests/unit/utils/`
- [x] T154 [P] Add E2E test for complete import workflow in `tests/e2e/import-workflow.spec.ts`
- [x] T155 Documentation: update CLAUDE.md with import service patterns
- [x] T156 Validate quickstart.md implementation guide against actual implementation
- [x] T157 Run full test suite and ensure 100% pass rate
- [x] T158 Memory profiling: verify <500MB usage for 50MB CSV files
- [x] T159 Performance benchmarking: verify 100 contacts/second throughput

---

## Test Results Summary

| Service                   | Tests       | Status      |
| ------------------------- | ----------- | ----------- |
| CSVParserService          | 26/26       | ✅ PASS     |
| ValidationService         | 64/64       | ✅ PASS     |
| ColumnMappingService      | 64/64       | ✅ PASS     |
| DuplicateDetectionService | 29/29       | ✅ PASS     |
| **Total**                 | **183/183** | ✅ **100%** |

---

## Implementation Notes

### Actual File Paths (vs. Spec)

| Component           | Spec Path                           | Actual Path                               |
| ------------------- | ----------------------------------- | ----------------------------------------- |
| Frontend Components | `src/renderer/components/import/`   | `src/renderer/src/components/BulkImport/` |
| IPC Handler         | `workflowHandlers.ts` (proposed)    | `bulkImportHandlers.ts` (implemented)     |
| IPC Prefix          | `workflow:bulk-import:*` (proposed) | `bulk-import:*` (implemented)             |

### Key Implementation Decisions

1. **Separate Handler File**: `bulkImportHandlers.ts` created as dedicated handler (not merged into workflowHandlers)
2. **Session-Based Storage**: CSV content stored in ImportSession entity for validation/execution
3. **Component Naming**: `ImportExecution.tsx` instead of `ImportProgress.tsx`
4. **IPC Channel Names**: Using actual implementation names (e.g., `bulk-import:execute` not `bulk-import:start`)

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story (US1-US7)
- Each user story should be independently completable and testable
- Backend uses snake_case, Frontend uses camelCase
- All IPC requests validated with Zod schemas
- All services extend BaseService and use RepositoryManager
- All entities stored in Knowledge Graph (entities/relations tables)
- Follow quickstart.md for implementation guidance
- Reference data-model.md for entity structures
- Reference contracts/ipc-channels.md for IPC contracts
