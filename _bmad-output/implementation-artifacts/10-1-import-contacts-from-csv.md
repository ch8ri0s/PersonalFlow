# Story 10.1: Import Contacts from CSV

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to import contacts from a CSV file,
So that I can migrate from other CRMs or spreadsheets.

## Acceptance Criteria

1. **Given** I am in the import section **When** I select "Import from CSV" **Then** I can drag-and-drop or browse to select a CSV file **And** accepted format is `.csv` (NOTE: `isCSVFile()` in csvUtils only accepts `.csv`, not `.tsv` — extend if TSV support needed) **And** max file size enforced by `validateCSVFile()` (50MB limit in csvUtils — add a tighter UI-level limit if desired, but do NOT modify the shared utility)

2. **Given** I select a CSV file **When** the file is parsed **Then** I see the field mapping interface (`ColumnMappingInterface`) **And** columns are auto-matched to PersonalFLOW fields via `ColumnMappingService.autoDetectMappings()` **And** I can manually adjust mappings via dropdown selectors

3. **Given** I am mapping CSV columns **When** I view the mapping interface **Then** I see a preview of the first rows with my mappings applied **And** I can see which fields will be imported **And** unmapped columns are visually distinct

4. **Given** I confirm the field mapping **When** I click "Import" **Then** contacts are created from the CSV data via `BulkImportService` **And** I see progress ("Importing 247 of 500 contacts...") via `ImportExecution` component **And** company relationships are created where company column exists **And** the import runs in batches (BATCH_SIZE=50 in BulkImportService)

5. **Given** the CSV contains duplicate emails **When** import processes **Then** duplicates are handled per `ImportOptionsPanel` setting (skip, update, or create anyway) **And** duplicate detection uses `BulkImportDuplication` helper **And** cross-KG detection uses `DuplicateDetectionService.findByEmail()` (NOT `findDuplicatesByEmail` — that method does not exist) **And** intra-file duplicates detected by `ValidationService.findDuplicatesInCSV()` **And** duplicate resolution happens BEFORE import execution (during validation step), not during or after

6. **Given** import completes **When** I see the summary **Then** I see counts: imported, skipped, duplicates found, errors **And** any errors are listed with row numbers **And** I can download an error report CSV via `bulkImportGenerateErrorReportSchema` IPC channel

7. **Given** a CSV row has invalid data (missing email, malformed data) **When** that row is processed **Then** the row is skipped with an error logged (row number + reason) **And** other valid rows continue to import **And** `ValidationService.validateRequiredFields()` or `validateBatchContacts()` is used (NOT `validateContactData()` — that method does not exist on the backend service)

## Tasks / Subtasks

- [ ] Task 1: Wire Import Page into App Navigation (AC: #1)
  - [ ] 1.1: Add "Import CSV" entry point in Contacts page toolbar (`Toolbar.tsx`) or settings
  - [ ] 1.2: Add route for `ImportContacts` page in `AppRoutes.tsx` (or wire as modal trigger)
  - [ ] 1.3: Verify `ImportContacts.tsx` (424 lines, step-based workflow) renders correctly at route
  - [ ] 1.4: Ensure i18n keys exist for all import UI strings (check `en.json`/`fr.json`)

- [ ] Task 2: Verify and Fix Bulk Import IPC Wiring (AC: #1-#7)
  - [ ] 2.1: Audit `importWorkflowHandlers.ts` — currently only has `kg:workflow:import` and `kg:workflow:deduplicateAll` channels
  - [ ] 2.2: Add missing IPC handlers for the full import flow using existing Zod schemas from `schemas.ts` (lines 1791-1870): `bulkImport:uploadCsv`, `bulkImport:getPreview`, `bulkImport:autoDetectMappings`, `bulkImport:configureMapping`, `bulkImport:validate`, `bulkImport:execute`, `bulkImport:getProgress`, `bulkImport:cancel`, `bulkImport:generateErrorReport`, `bulkImport:getHistory`, `bulkImport:getSession`, `bulkImport:detectDuplicates`
  - [ ] 2.3: Wire each handler to the appropriate service: `CSVParserService`, `ColumnMappingService`, `ValidationService`, `BulkImportService`
  - [ ] 2.4: Add Zod validation on all new channels using existing schemas
  - [ ] 2.5: Add channels to `securityConfig.ts` whitelist and audit config
  - [ ] 2.6: Add rate limiting (5/min for import execution, 100/min for reads)

- [ ] Task 3: Wire Frontend Components to IPC (AC: #1-#7)
  - [ ] 3.1: Verify `CSVUploadZone` component uses correct IPC channel for file upload/parse
  - [ ] 3.2: Verify `ColumnMappingInterface` correctly calls auto-detect and configure mapping IPCs
  - [ ] 3.3: Verify `ValidationResults` displays validation output from IPC
  - [ ] 3.4: Verify `ImportOptionsPanel` passes options (duplicate handling, company creation) to execute IPC
  - [ ] 3.5: Verify `ImportExecution` receives progress events and displays correctly
  - [ ] 3.6: Verify import completion state shows summary counts
  - [ ] 3.7: Wire error report download to `bulkImport:generateErrorReport` IPC channel
  - [ ] 3.8: Fix any broken IPC calls — the frontend components exist but may reference placeholder channels

- [ ] Task 4: Verify and Fix Import Hooks (AC: #1-#7)
  - [ ] 4.1: Audit existing hooks in `src/renderer/src/components/BulkImport/hooks/`: `useImportProgress.ts`, `useImportHistory.ts`, `useImportExecution.ts`
  - [ ] 4.2: Ensure hooks call correct IPC channels matching the handlers from Task 2
  - [ ] 4.3: Verify progress event listener setup (`window.kg.on('bulkImport:progress', ...)`)
  - [ ] 4.4: Fix any type mismatches between frontend types and IPC response shapes

- [ ] Task 5: Add Preload Bridge Entries (AC: #1-#7)
  - [ ] 5.1: Add `bulkImport:*` channels to preload bridge if not already present
  - [ ] 5.2: Add TypeScript types for bulk import IPC calls in `window.d.ts`
  - [ ] 5.3: Verify `contextBridge.exposeInMainWorld` includes all needed channels

- [ ] Task 6: Test Coverage
  - [ ] 6.1: Unit tests for new IPC handlers (bulkImport channels) — handler factory pattern
  - [ ] 6.2: Unit tests for `ImportContacts.tsx` page — step transitions, component rendering
  - [ ] 6.3: Unit tests for existing BulkImport components — verify they render with mock IPC data
  - [ ] 6.4: Unit tests for import hooks — IPC call verification, progress event handling
  - [ ] 6.5: Integration test: full import flow file → parse → map → validate → import → summary
  - [ ] 6.6: Leverage existing test fixtures: `tests/fixtures/csvTestData.ts` (297 lines) and `tests/fixtures/csv/*.csv`
  - [ ] 6.7: Verify existing E2E tests still pass: `tests/e2e/csvImportComplete.e2e.test.ts`, `tests/e2e/csv-bulk-import.electron.test.ts`

## Dev Notes

### CRITICAL: Extensive Infrastructure Already Exists

This story is primarily about **wiring existing components to IPC handlers**, NOT building from scratch. The codebase already contains:

**Backend Services (fully implemented):**
| Service | Location | Lines | Status |
| --- | --- | --- | --- |
| CSVParserService | `src/services/kg/workflows/CSVParserService.ts` | 347 | Complete — parse, detect encoding/delimiter, preview |
| ColumnMappingService | `src/services/kg/workflows/ColumnMappingService.ts` | 367 | Complete — auto-detect with fuzzy matching (fuzzball, 50% threshold) |
| ValidationService | `src/services/kg/workflows/ValidationService.ts` | 100+ | Complete — email/phone validation, required fields |
| BulkImportService | `src/services/kg/workflows/BulkImportService.ts` | 592 | Complete — batch import, dedup, progress callbacks |
| BulkImportCSV helper | `src/services/kg/workflows/helpers/BulkImportCSV.ts` | 100+ | Complete — import session management (T025/T095) |
| BulkImportDuplication | `src/services/kg/workflows/helpers/BulkImportDuplication.ts` | — | Complete — duplicate detection during import |

**Frontend Components (fully implemented):**
| Component | Location | Purpose |
| --- | --- | --- |
| ImportContacts page | `src/pages/ImportContacts.tsx` (424 lines) | Step-based workflow: upload → mapping → validation → options → execution → complete |
| CSVUploadZone | `src/renderer/src/components/BulkImport/CSVUploadZone.tsx` | File drag-and-drop + browse |
| ColumnMappingInterface | `src/renderer/src/components/BulkImport/ColumnMappingInterface.tsx` | Interactive column mapping UI |
| ValidationResults | `src/renderer/src/components/BulkImport/ValidationResults.tsx` | Display validation errors |
| ImportExecution | `src/renderer/src/components/BulkImport/ImportExecution.tsx` | Progress & execution display |
| ImportOptionsPanel | `src/renderer/src/components/BulkImport/ImportOptionsPanel.tsx` | Duplicate handling, company creation options |
| ImportHistory | `src/renderer/src/components/BulkImport/ImportHistory.tsx` | Past import sessions |
| Sub-components | `src/renderer/src/components/BulkImport/components/` | ImportProgressState, ImportCompleteState, ImportErrorState, ErrorTable, MappingTableRow, MappingHeader, etc. |

**Frontend Hooks (already exist):**
| Hook | Location | Purpose |
| --- | --- | --- |
| useImportProgress | `src/renderer/src/components/BulkImport/hooks/useImportProgress.ts` | Progress tracking |
| useImportHistory | `src/renderer/src/components/BulkImport/hooks/useImportHistory.ts` | History management |
| useImportExecution | `src/renderer/src/components/BulkImport/hooks/useImportExecution.ts` | Execution orchestration |

**Types (complete):**

- `src/types/bulkImport.ts` (368 lines) — ImportSession, CSVParseResult, ColumnMapping, ValidationResult, DuplicateHandlingMode, ImportProgress, ImportSummary, ImportErrorRecord, ContactImportData, all IPC request/response types

**Zod Schemas (already defined):**

- `src/electron/validation/schemas.ts` lines 1791-1870 — 11 schemas: uploadCsv, getPreview, autoDetectMappings, configureMapping, validate, generateErrorReport, execute, getProgress, getHistory, getSession, detectDuplicates

**Test Infrastructure (already exists):**

- `tests/fixtures/csvTestData.ts` (297 lines) — Outlook formats, real-world scenarios, security test cases
- `tests/fixtures/csv/` — valid-contacts.csv, large-dataset.csv, missing-required.csv, unicode-data.csv, invalid-emails.csv
- `tests/e2e/csvImportComplete.e2e.test.ts`, `tests/e2e/csv-bulk-import.electron.test.ts`, `tests/e2e/bulk-import-enhanced-scenarios.electron.test.ts`

### CRITICAL KNOWN ISSUES (From Adversarial Review)

1. **`BulkImportService.createEntityRelations()` is a STUB** (lines 400-411): It counts properties but NEVER creates Email entities, Company entities, `has_email` relations, or `works_at` relations. Task 2.2 handlers must either (a) inject `ContactRelationService` into `BulkImportService` and replace the stub, or (b) call `ContactRelationService` independently after entity creation. Without this fix, imported contacts will have NO graph relationships.

2. **No cancellation mechanism**: `BulkImportService.bulkImport()` has no AbortController/cancellation token. The batch loop runs to completion once started. Either implement cancellation between batches or remove cancel from scope.

3. **Progress wiring requires explicit IPC event setup**: `BulkImportService` uses callback pattern (`onProgress()`), but there is no IPC event channel for import progress. Must: (a) register progress callback on service, (b) forward via `webContents.send('bulkImport:progress', ...)`, (c) expose listener in `preload.ts`, (d) consume in hook. Add subtasks for this wiring.

4. **`BulkImportCSV.importFromCSV()` reads entire file into memory** via `fs.readFileSync()`. Acceptable for current file sizes but document as constraint.

5. **`ColumnMappingService` does NOT support**: linkedin_url, twitter_url, address, city, state, country, zip. These fields are manual-mapping-only. Auto-detection covers only: firstName, lastName, email, phone, company, jobTitle, notes, tags.

### What's MISSING (The Actual Work)

1. **IPC Handler Wiring**: `importWorkflowHandlers.ts` currently only has 2 channels (`kg:workflow:import`, `kg:workflow:deduplicateAll`). Need to add ~10 more handlers using the existing Zod schemas to connect frontend to backend services.

2. **App Navigation**: The `ImportContacts.tsx` page exists but may not be wired into `AppRoutes.tsx` or accessible from the main UI.

3. **Preload Bridge**: `bulkImport:*` channels may not be exposed in the preload bridge yet.

4. **Frontend-IPC Integration**: The frontend components and hooks exist but may call placeholder IPC channels that don't match the actual handler names. Need to audit and fix.

### Two Distinct CSV Import Paths

1. **`BulkImportService` (THIS STORY)** — Direct import into KG entities. Uses `source: 'bulk_import'`. Creates entities IMMEDIATELY. Best for CRM migration.

2. **`CsvScanAdapter` (Story 5.11)** — Routes through adapter → orchestrator → suggestion pipeline. Uses `source_context: 'csv_import'`. Creates SUGGESTIONS for review. Best for ongoing contact discovery.

This story wires Path 1 into the app UI.

### ColumnMappingService Built-in Mappings

Already handles common CSV headers from major CRMs:

- **Names**: first_name, firstname, fname, given_name, forename, surname, family_name
- **Emails**: email, email_address, e_mail, mail, primary_email, work_email, personal_email
- **Phones**: phone, phone_number, telephone, tel, mobile, cell, work_phone, home_phone
- **Company**: company, company_name, organization, organisation, employer, business
- **Job**: title, job_title, jobtitle, position, role, designation
- **Notes**: notes, note, comments, comment, description, memo
- **Tags**: tags, tag, categories, category, labels, label

Fuzzy matching via `fuzzball` library with 50% confidence threshold.

### Performance Requirements

- **NFR**: < 2 seconds per 1,000 contacts (from architecture doc)
- BulkImportService uses BATCH_SIZE=50
- Max file size: enforced by `validateCSVFile()` in csvUtils.ts (50MB limit in code)
- Progress updates: emit every batch

### Architecture Compliance

**Naming Conventions (CRITICAL):**

- Backend services/IPC: `snake_case` (first_name, last_name, session_id, total_rows)
- Frontend components/hooks: `camelCase` (firstName, sessionId, totalRows)
- Types in `bulkImport.ts` use `snake_case` (backend types)

**Accessibility Requirements:**

- Modal/page must include `DialogDescription` (even if `sr-only`)
- Drag-and-drop zone must have keyboard alternative (browse button) — `CSVUploadZone` should already handle this
- Progress bar must have `aria-valuenow`, `aria-valuemin`, `aria-valuemax`
- Error list items must be screen-reader accessible

**Security:**

- `csvUtils.ts` already includes `escapeCsvValue()` with OWASP formula injection protection (prefixes `=`, `+`, `-`, `@` cells)
- File validation via `validateCSVFile()` checks existence, extension, and size
- All IPC channels must have Zod validation (schemas already defined)

### IPC Handler Pattern to Follow

```typescript
// In importWorkflowHandlers.ts — add handlers using factory pattern
factory.handle(
  'bulkImport:uploadCsv',
  schemas.bulkImport.uploadCsv,
  async (_event, params) => {
    const parseResult = await csvParserService.parseCSVFile(params);
    return ServiceResult.success(parseResult);
  }
);

factory.handle(
  'bulkImport:autoDetectMappings',
  schemas.bulkImport.autoDetectMappings,
  async (_event, params) => {
    const mappings = await columnMappingService.autoDetectMappings(
      params.csv_columns
    );
    return ServiceResult.success(mappings);
  }
);
// ... etc for all 10+ channels
```

### Files to Create

```
(None — all components, services, types, and tests already exist)
```

### Files to Modify

```
src/electron/handlers/migrated/importWorkflowHandlers.ts   # Add ~10 IPC handlers
src/electron/handlers/securityConfig.ts                     # Add bulkImport:* to whitelist
src/main/preload.ts                                         # Add bulkImport:* to exposed channels (if needed)
src/renderer/src/types/window.d.ts                          # Add bulkImport IPC types (if needed)
src/renderer/src/layout/AppRoutes.tsx                       # Add route for ImportContacts page
src/renderer/src/components/Toolbar/Toolbar.tsx             # Add "Import CSV" button
src/renderer/src/i18n/locales/en.json                       # Verify/add csvImport.* keys
src/renderer/src/i18n/locales/fr.json                       # Verify/add csvImport.* keys
```

### Pre-mortem Risk Analysis

| Risk                                              | Severity | Mitigation                                                    |
| ------------------------------------------------- | -------- | ------------------------------------------------------------- |
| Frontend components call wrong IPC channel names  | High     | Audit all IPC calls in components/hooks against handler names |
| Preload bridge doesn't expose bulkImport channels | High     | Add to preload bridge before testing frontend                 |
| Type mismatch between frontend and IPC responses  | Medium   | Verify response shapes match `bulkImport.ts` types            |
| Large CSV files blocking main process             | Medium   | BulkImportService already batches at 50/batch                 |
| Existing E2E tests break from routing changes     | Low      | Run E2E tests after wiring changes                            |

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Epic-10] - Epic definition and ACs
- [Source: _bmad-output/implementation-artifacts/5-10-generic-ipc-and-frontend.md] - DataSource generic patterns
- [Source: _bmad-output/implementation-artifacts/5-11-validate-with-csv-adapter.md] - CsvScanAdapter (distinct path)
- [Source: _bmad-output/planning-artifacts/architecture.md#FR39-FR46] - CSV Import/Export requirements
- [Source: _bmad-output/planning-artifacts/ux-design-specification.md#ImportProgress] - Import progress UX pattern
- [Source: src/services/kg/workflows/BulkImportService.ts] - Core import orchestration (592 lines)
- [Source: src/services/kg/workflows/CSVParserService.ts] - CSV parsing (347 lines)
- [Source: src/services/kg/workflows/ColumnMappingService.ts] - Auto-detection (367 lines)
- [Source: src/types/bulkImport.ts] - Complete type system (368 lines)
- [Source: src/electron/validation/schemas.ts#L1791-1870] - Zod schemas for all import channels
- [Source: src/pages/ImportContacts.tsx] - Import page (424 lines)
- [Source: src/renderer/src/components/BulkImport/] - 15+ frontend components
- [Source: tests/fixtures/csvTestData.ts] - Test fixtures (297 lines)
- [Source: src/electron/handlers/migrated/importWorkflowHandlers.ts] - Current IPC handlers (only 2 channels)

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
