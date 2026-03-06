# Story 10.2: Export Contacts to CSV

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to export my contacts to CSV,
So that I can use my data in spreadsheets or other tools.

## Acceptance Criteria

1. **Given** I am in the export section **When** I select "Export to CSV" **Then** I see the export dialog (`ExportDialog`) with field selection **And** the dialog opens with all fields pre-selected by default

2. **Given** I am selecting fields for export **When** I view available fields **Then** I see all contact fields returned by `ExportService.getExportableFields()`: basic (first_name, last_name, bio), contact (email, phone, social_profile), employment (company, job_title), metadata (created_at, updated_at) **And** I can check/uncheck fields to include

3. **Given** I want to export all fields **When** I click "Select All" **Then** all fields are selected for export **And** a "Deselect All" toggle is also available

4. **Given** I have selected fields **When** I click "Export" **Then** Electron's native save dialog opens (already implemented in `exportHandlers.ts` inside `export:toCsv` handler — do NOT create separate `export:selectFile` channel) **And** the CSV is generated with selected fields as columns **And** the default filename is `personalflow-contacts-YYYY-MM-DD.csv` (NOTE: existing handler uses `contacts-YYYY-MM-DD.csv` — update `defaultPath` to add "personalflow-" prefix)

5. **Given** I want to export only some contacts **When** I am on the export screen **Then** I can choose: All Contacts, Current Filter, or Selected Contacts **And** the count of contacts to export is displayed for each option

6. **Given** contacts have multiple emails or phones **When** export generates **Then** multiple values are handled appropriately by `ExportService.exportToCsv()` **And** data is properly escaped using `escapeCsvValue()` from csvUtils (includes OWASP formula injection protection)

7. **Given** export completes **When** I open the CSV **Then** the file has proper headers matching field names **And** data is properly escaped (quotes, commas, newlines in values) **And** the file uses UTF-8 encoding with BOM for Excel compatibility **And** the first row contains column headers

## Tasks / Subtasks

- [ ] Task 1: Wire Export Dialog into App Navigation (AC: #1, #5)
  - [ ] 1.1: Add "Export CSV" button in Contacts page toolbar (`Toolbar.tsx`)
  - [ ] 1.2: Wire button to open existing `ExportDialog.tsx` from `src/renderer/src/components/export/`
  - [ ] 1.3: Pass current contact selection and filter state as props to ExportDialog
  - [ ] 1.4: Also add "Export" option in `BulkExportDialog.tsx` bulk actions (contact table multi-select)
  - [ ] 1.5: Verify i18n keys exist for all export UI strings in `en.json`/`fr.json`

- [ ] Task 2: Add Contact Scope Selection to Export Dialog (AC: #5)
  - [ ] 2.1: Add scope selector to `ExportDialog.tsx`: All Contacts, Current Filter, Selected Contacts
  - [ ] 2.2: Display contact count for each scope (query via `export:getFields` or entity count IPC)
  - [ ] 2.3: Wire "Current Filter" to receive active search/filter state from Contacts page
  - [ ] 2.4: Wire "Selected Contacts" to receive checked entity IDs from `VirtualizedContactTable`
  - [ ] 2.5: Pass scope + IDs to `export:toCsv` IPC channel

- [ ] Task 3: Enhance Multi-Value Field Handling (AC: #6)
  - [ ] 3.1: Audit `ExportService.exportToCsv()` for multi-value field handling (emails, phones, companies)
  - [ ] 3.2: If not already handled: implement primary column + numbered columns (email, email_2, email_3)
  - [ ] 3.3: Add "semicolon-separated" format option toggle in ExportDialog
  - [ ] 3.4: Ensure `is_primary` relation observation determines which value goes in main column
  - [ ] 3.5: Cap additional columns at 5 per multi-value field to avoid column explosion

- [ ] Task 4: Verify and Fix Export IPC Wiring (AC: #4, #7)
  - [ ] 4.1: Audit `exportHandlers.ts` — already has `export:getFields`, `export:toVCard`, `export:toCsv` channels
  - [ ] 4.2: Verify `export:toCsv` handler accepts `contact_ids` and `selected_fields` params (Zod schema: `exportToCsvSchema`)
  - [ ] 4.3: Verify save dialog opens with correct default filename pattern
  - [ ] 4.4: Verify `export:progress` event emission for large exports
  - [ ] 4.5: Add scope parameter to `export:toCsv` if not present (All/Filter/Selected + filter criteria)

- [ ] Task 5: Verify and Fix useExport Hook (AC: #1-#7)
  - [ ] 5.1: Audit existing `useExport` hook at `src/renderer/src/hooks/export/useExport.ts` (133 lines)
  - [ ] 5.2: Verify it calls correct IPC channels: `export:getFields`, `export:toCsv`
  - [ ] 5.3: Verify progress event listener: `export:progress`
  - [ ] 5.4: Add scope selection state management if not present
  - [ ] 5.5: Add field preview count fetching if not present

- [ ] Task 6: Ensure UTF-8 BOM and CSV Quality (AC: #7)
  - [ ] 6.1: Verify `ExportService.exportToCsv()` writes UTF-8 BOM (`\uFEFF`) for Excel compatibility
  - [ ] 6.2: Verify `escapeCsvValue()` from csvUtils handles all edge cases: quotes, commas, newlines, Unicode
  - [ ] 6.3: Verify formula injection protection: cells starting with `=`, `+`, `-`, `@` are prefixed
  - [ ] 6.4: If any of above missing, add to ExportService

- [ ] Task 7: Test Coverage
  - [ ] 7.1: Unit tests for ExportDialog scope selection — All/Filter/Selected, count display
  - [ ] 7.2: Unit tests for ExportDialog field selection — select all, deselect all, individual toggle
  - [ ] 7.3: Unit tests for useExport hook — state transitions, IPC calls, progress handling
  - [ ] 7.4: Unit tests for multi-value field export (multiple emails → multiple columns or semicolon)
  - [ ] 7.5: Unit tests for CSV escaping edge cases (quotes, commas, newlines, Unicode, formula injection)
  - [ ] 7.6: Unit tests for UTF-8 BOM output verification
  - [ ] 7.7: Integration test: full export flow → verify generated CSV file content
  - [ ] 7.8: Verify existing export tests pass: `tests/unit/handlers/exportHandlers.test.ts`

## Dev Notes

### CRITICAL: Extensive Infrastructure Already Exists

Like Story 10.1, the export infrastructure is largely built. This story is about **wiring existing components, adding scope selection, and ensuring multi-value field quality**.

**Backend Services (fully implemented):**
| Service | Location | Lines | Status |
| --- | --- | --- | --- |
| ExportService | `src/services/kg/export/ExportService.ts` | 409 | Complete — CSV and vCard export, batch processing (BATCH_SIZE=50), progress callbacks |
| csvUtils | `src/utils/csvUtils.ts` | — | Complete — escapeCsvValue with OWASP protection, validateCSVFile, detectDelimiter |

**IPC Handlers (already implemented):**
| Channel | Schema | Rate Limit | Status |
| --- | --- | --- | --- |
| `export:getFields` | `exportGetFieldsSchema` | 100/min | Complete — returns exportable fields with categories |
| `export:toCsv` | `exportToCsvSchema { contact_ids, selected_fields }` | 10/min | Complete — opens save dialog, generates CSV |
| `export:toVCard` | `exportToVCardSchema { contact_ids }` | 10/min | Complete — vCard 4.0 (RFC 6350) |
| `export:progress` | (event) | — | Complete — progress emission during export |

**Frontend Components (already exist):**
| Component | Location | Status |
| --- | --- | --- |
| ExportDialog | `src/renderer/src/components/export/ExportDialog.tsx` | Exists — format selection (vCard, CSV), field selection, progress |
| BulkExportDialog | `src/components/ContactTable/BulkExportDialog.tsx` | Exists — bulk export for selected contacts (csv, json, vcard) |
| GraphExportButton | `src/components/RelationshipGraph/GraphExportButton.tsx` | Exists — graph export (unrelated) |

**Frontend Hooks (already exist):**
| Hook | Location | Lines | Status |
| --- | --- | --- | --- |
| useExport | `src/renderer/src/hooks/export/useExport.ts` | 133 | Complete — format, fields, progress, exportContacts(), reset() |
| useBulkExportDownload | `src/components/ContactTable/hooks/useBulkExportDownload.ts` | — | Client-side download helper |

**Exportable Field Categories (from ExportService):**

- `basic`: first_name, last_name, bio
- `contact`: email, phone, social_profile
- `employment`: company, job_title
- `metadata`: created_at, updated_at

### CRITICAL KNOWN ISSUES (From Adversarial Review)

1. **Schema caps `contact_ids` at 10,000** (`exportToCsvSchema` has `.max(10000)`), but story targets 50K+. For "All Contacts" scope, passing 50K UUIDs (~1.8MB) through IPC is impractical. **Fix**: Add `scope` parameter to schema: `{ scope: 'all' | 'filtered' | 'selected', contact_ids?: string[], filter_params?: object }` so main process can query contacts directly.

2. **No UTF-8 BOM in existing ExportService**: `buildCsvContent()` and `exportToCsv()` do NOT include BOM. Must modify `buildCsvContent()` to prepend `\uFEFF` or add it in the handler before writing.

3. **Multi-column format requires significant work**: Existing `getFieldValue()` already uses semicolon-separated (`emails.map(e => e.value).join('; ')`). Implementing "multiple columns" format (email, email_2, email_3) requires: (a) pre-scanning contacts for max multi-value count, (b) changing `buildCsvContent()` for dynamic column expansion, (c) adding `multi_value_format` param to schema. This is NOT a simple toggle.

4. **No `is_primary` ordering**: `ExportService.assembleFromPrefetched()` does not check `is_primary` on relations. Values return in database order. Must add sorting logic for primary value first.

5. **Missing fields from `getExportableFields()`**: tags, linkedin_url, and address fields are NOT in the existing export service. Must either extend ExportService or scope down AC #2.

6. **Existing handler uses `contacts-YYYY-MM-DD.csv`** not `personalflow-contacts-YYYY-MM-DD.csv` — update defaultPath.

7. **No streaming for large exports**: `buildCsvContent()` buffers entire CSV as string. For 50K contacts this could be 50-200MB in heap. Either refactor to `fs.createWriteStream()` or document limitation.

### What's MISSING (The Actual Work)

1. **Scope Selection**: ExportDialog and `export:toCsv` currently take `contact_ids` but no scope concept (All/Filter/Selected). Need to add scope UI and wire filter criteria.

2. **Multi-Value Field Handling**: Need to verify ExportService handles multiple emails/phones per contact via relation traversal. May need enhancement for numbered columns or semicolon-separated format.

3. **Toolbar Entry Point**: "Export CSV" button not yet in Contacts page toolbar.

4. **Field Preview Counts**: ExportDialog shows fields but may not show per-field data counts.

5. **UTF-8 BOM**: Need to verify ExportService includes BOM for Excel compatibility.

### ExportService Architecture

```typescript
// Already implements:
class ExportService {
  getExportableFields(): ExportableField[]  // Returns fields with categories
  exportToCsv(contactIds: string[], selectedFields: string[], outputPath: string, onProgress?: callback): Promise<void>
  exportToVCard(contactIds: string[], outputPath: string, onProgress?: callback): Promise<void>
}

// ExportProgress type:
{ current: number, total: number, percentage: number, phase: 'fetching' | 'processing' | 'writing' }
```

### Export Handler Already Includes Save Dialog

```typescript
// exportHandlers.ts already implements:
// 1. Opens dialog.showSaveDialog() with default: contacts-YYYY-MM-DD.csv
// 2. Calls ExportService.exportToCsv()
// 3. Emits export:progress events
// 4. Returns { success, data: { file_path, count } }
// 5. Audit logging via AuditLogService
```

### Scope Implementation Approach

The `export:toCsv` handler currently accepts `{ contact_ids, selected_fields }`. For scope:

**Option A (preferred — minimal change):** Frontend resolves scope to contact_ids before calling IPC:

- All Contacts: call `kg:entity:getByType('Contact')` to get all IDs, pass to export
- Current Filter: use existing search/filter results from Contacts page state
- Selected: use checked IDs from contact table

**Option B:** Add scope param to `export:toCsv` and resolve in main process. This requires changing the Zod schema and handler.

Option A is simpler — the frontend already has the contact list and can pass IDs directly.

### Multi-Value Field Strategy

Contacts in KG have multi-value fields via relations:

- Contact → `has_email` → Email entities (may have multiple)
- Contact → `has_phone` → Phone entities (may have multiple)
- Contact → `works_at` → Company entities (may have multiple, with `is_current`)

ExportService batches at BATCH_SIZE=50. For each contact, it must traverse relations to collect all values. Audit whether ExportService already does this.

**Format options:**

- Multiple columns: `email`, `email_2`, `email_3` (max 5 additional)
- Semicolon-separated: `email` = `john@work.com;john@personal.com`

Primary value (from `is_primary` relation observation) goes in main column.

### Architecture Compliance

**Naming Conventions (CRITICAL):**

- Backend: `snake_case` (export_contacts, field_name, is_primary, selected_fields)
- Frontend: `camelCase` (exportContacts, fieldName, isPrimary, selectedFields)
- i18n keys: `dot.separated` (csvExport.title, csvExport.fields.selectAll)

**Accessibility Requirements:**

- ExportDialog must include `DialogDescription` (even if `sr-only`)
- Field checkboxes must have proper labels
- Scope radio buttons must use `role="radiogroup"` with `aria-label`
- Progress indicator must have `aria-live="polite"`
- Success/error toasts must be accessible

**React Key Requirements:**

- Use `field.key` for field checkboxes (from `ExportableField.key`)
- Use scope value string for radio buttons

**Security:**

- `escapeCsvValue()` in csvUtils already handles OWASP formula injection (prefixes `=`, `+`, `-`, `@`)
- File path from `dialog.showSaveDialog()` is trusted (Electron native dialog)
- Never construct file paths from renderer input
- All IPC channels already have Zod validation

### Files to Create

```
(None expected — infrastructure exists. May need minor new components for scope selector)
```

### Files to Modify

```
src/renderer/src/components/export/ExportDialog.tsx          # Add scope selector UI
src/renderer/src/hooks/export/useExport.ts                   # Add scope state management
src/renderer/src/components/Toolbar/Toolbar.tsx              # Add "Export CSV" button
src/services/kg/export/ExportService.ts                      # Add multi-value format option (if missing)
src/electron/handlers/migrated/exportHandlers.ts             # Add scope param if Option B chosen
src/renderer/src/i18n/locales/en.json                        # Add csvExport.* keys
src/renderer/src/i18n/locales/fr.json                        # Add csvExport.* keys
```

### Testing Standards

- All components: `@testing-library/react` with happy-dom
- Hook tests: `renderHook` with mock IPC
- Mock `window.kg.invoke` for all IPC calls
- CSV output tests: verify actual CSV string content (headers, escaping, BOM)
- Leverage existing test: `tests/unit/handlers/exportHandlers.test.ts`
- Test fixtures available: `tests/fixtures/csvTestData.ts`

### Pre-mortem Risk Analysis

| Risk                                         | Severity | Mitigation                                                          |
| -------------------------------------------- | -------- | ------------------------------------------------------------------- |
| Memory issues with 50K contact export        | Medium   | ExportService already batches at 50; file written in main process   |
| Excel opens CSV incorrectly (encoding)       | Medium   | Verify UTF-8 BOM prefix in ExportService                            |
| CSV injection via cell content               | Low      | csvUtils.escapeCsvValue already handles OWASP protection            |
| Multi-value fields create too many columns   | Low      | Cap at 5 additional columns                                         |
| Filter state not serializable for IPC        | Medium   | Use Option A (resolve IDs in frontend before IPC call)              |
| ExportDialog changes break vCard export path | Medium   | Scope selector only affects CSV flow; vCard uses separate code path |

### Dependency on Story 10.1

Both stories can be developed in parallel — they share no components. Coordinate on:

- Toolbar button placement (Import + Export buttons side by side)
- i18n key namespace pattern (`csvImport.*` vs `csvExport.*`)

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Epic-10] - Epic definition and ACs
- [Source: _bmad-output/planning-artifacts/architecture.md#FR39-FR46] - CSV Import/Export requirements
- [Source: _bmad-output/planning-artifacts/ux-design-specification.md] - Data portability UX patterns
- [Source: src/services/kg/export/ExportService.ts] - Export service (409 lines, batch processing)
- [Source: src/electron/handlers/migrated/exportHandlers.ts] - Export IPC handlers (160 lines, 3 channels + progress event)
- [Source: src/renderer/src/components/export/ExportDialog.tsx] - Existing export dialog
- [Source: src/renderer/src/hooks/export/useExport.ts] - Existing export hook (133 lines)
- [Source: src/utils/csvUtils.ts] - CSV utilities with OWASP protection
- [Source: src/components/ContactTable/BulkExportDialog.tsx] - Bulk export dialog
- [Source: tests/unit/handlers/exportHandlers.test.ts] - Existing export handler tests

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
