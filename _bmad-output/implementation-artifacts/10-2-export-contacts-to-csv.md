# Story 10.2: Export Contacts to CSV

Status: done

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

- [x] Task 1: Wire Export Dialog into App Navigation (AC: #1, #5)
  - [x] 1.1: Already wired via existing `ContactActions` dropdown menu (`pages/contacts/ContactActions.tsx`) — no separate "Export CSV" button added; Export menu item opens the existing ExportDialog. Scope is selected inside the dialog.
  - [x] 1.2: `ContactsPage` already renders `<ExportDialog>` from `src/renderer/src/components/export/ExportDialog.tsx`
  - [x] 1.3: Contacts page now passes `selectedContactIds`, `allContactsCount`, `filteredContactsCount`, `initialFormat="csv"`, and a `resolveContactIds` callback to ExportDialog
  - [x] 1.4: `BulkExportDialog.tsx` already supports CSV format via its own `format` dropdown (csv/json/vcard). No changes required — existing tests pass.
  - [x] 1.5: Added `export.overLimitHint`, `export.error.noContacts`, `export.error.tooMany` keys to `en.json` and `fr.json`. Existing `export.scopeLabel` / `scopeAll` / `scopeFiltered` / `scopeSelected` keys re-used.

- [x] Task 2: Add Contact Scope Selection to Export Dialog (AC: #5)
  - [x] 2.1: Added `ScopeSelector` component with three radio options (All / Current Filter / Selected). Hidden options when not available.
  - [x] 2.2: Counts displayed per scope in the radio-card right-side slot (`data-testid="export-scope-{value}-count"`)
  - [x] 2.3: "Current Filter" shown only when `filteredContactsCount !== undefined`. Contacts page sets it from the active text search result count.
  - [x] 2.4: "Selected" scope uses `selectedContactIds` from the VirtualizedContactTable selection state already tracked on the Contacts page.
  - [x] 2.5: Scope is resolved to a concrete `contact_ids[]` list in the renderer (Option A) via `resolveContactIds(scope)`, then passed unchanged to `export:toCsv`. No schema changes.

- [x] Task 3: Enhance Multi-Value Field Handling (AC: #6) — **DESCOPED: semicolon-separated only**
  - [x] 3.1: Confirmed `ExportService.getFieldValue()` already uses `'; '` join for emails, phones, social_profiles
  - [x] 3.2: ~~Numbered columns~~ **DESCOPED** — not implemented
  - [x] 3.3: ~~Format option toggle~~ **DESCOPED** — no UI toggle
  - [x] 3.4: Added `is_primary` stable sort in `ExportService.assembleFromPrefetched()` so primary-marked values come first. Stable sort preserves DB order for ties.
  - [x] 3.5: ~~Column cap~~ **N/A**

- [x] Task 4: Verify and Fix Export IPC Wiring (AC: #4, #7)
  - [x] 4.1: Confirmed `exportHandlers.ts` has `export:getFields`, `export:toVCard`, `export:toCsv`
  - [x] 4.2: Confirmed `export:toCsv` accepts `contact_ids` and `selected_fields` via `exportToCsvSchema`
  - [x] 4.3: Updated `defaultPath` in `export:toCsv` handler to `personalflow-contacts-YYYY-MM-DD.csv`
  - [x] 4.4: Confirmed `export:progress` events emitted via `win.webContents.send()` during export
  - [x] 4.5: ~~Scope parameter to schema~~ **DESCOPED** — frontend resolves IDs; 10K cap accepted

- [x] Task 5: Verify and Fix useExport Hook (AC: #1-#7)
  - [x] 5.1: Audited `src/renderer/src/hooks/export/useExport.ts` (133 lines)
  - [x] 5.2: Confirmed hook calls `export:getFields` (mount) and `export:toCsv`/`export:toVCard` (on export)
  - [x] 5.3: Confirmed hook subscribes to `export:progress` via `window.kg.on('export:progress', ...)` with proper cleanup
  - [x] 5.4: Scope state lives in the new `useExportScope` hook (not `useExport`) since it's dialog-level, not IPC-level
  - [x] 5.5: Field preview count per-field NOT implemented — descoped (see S2 in REVIEW, not required by AC)

- [x] Task 6: Ensure UTF-8 BOM and CSV Quality (AC: #7)
  - [x] 6.1: Added UTF-8 BOM prefix (`\uFEFF`) in `ExportService.buildCsvContent()`. Line endings also changed to CRLF for spreadsheet compatibility.
  - [x] 6.2: Confirmed `escapeCsvValue()` in `csvUtils.ts` handles quotes, commas, newlines, Unicode (existing behavior)
  - [x] 6.3: Confirmed formula injection protection via `escapeCsvValue()` prefixes cells starting with `=`, `+`, `-`, `@`, `\t`, `\r` with a single quote (existing behavior)
  - [x] 6.4: BOM added — only missing piece; other CSV quality already in place

- [x] Task 7: Test Coverage
  - [x] 7.1: Added 9 new ExportDialog tests covering scope selector rendering, count display, defaults, resolver errors, limit enforcement, initialFormat
  - [x] 7.2: Existing field-selection tests (select all / deselect / toggle) covered by existing suite — all pass
  - [x] 7.3: useExport hook indirectly covered via ExportDialog integration tests
  - [x] 7.4: Existing "multiple emails joined with semicolon" test covers multi-value behavior
  - [x] 7.5: Existing CSV escaping tests (commas, quotes, newlines, formula injection) cover edge cases
  - [x] 7.6: Added explicit "should prepend UTF-8 BOM" test and "should use CRLF line endings" test in `ExportService.test.ts`
  - [x] 7.7: Integration covered by ExportService full-roundtrip tests (build CSV → assert content)
  - [x] 7.8: All existing export handler + service tests pass with BOM/CRLF changes (updated 2 existing tests that assumed LF line endings)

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

### CRITICAL KNOWN ISSUES (From Adversarial Review) — **Resolved / Descoped 2026-04-09**

Product decisions locked in before development (see story chat log):

1. **10K contact_ids cap accepted** (`exportToCsvSchema.max(10000)`). No schema scope refactor. Frontend resolves IDs for all three scopes (Option A). If the resolved count would exceed 10K, UI must surface a clear message and block the export. **No 50K target — effective max is 10,000 contacts per export.**

2. **UTF-8 BOM — MUST IMPLEMENT** (Task 6.1): `ExportService.buildCsvContent()` currently returns `lines.join('\n')` with no BOM. Prepend `\uFEFF` to the returned string (cleanest: single-point change inside `buildCsvContent()`).

3. **Multi-column format DESCOPED**: Keep existing semicolon-separated join (`emails.map(e => e.value).join('; ')`). No pre-scan, no dynamic headers, no `multi_value_format` schema param. Task 3 reduced to verification + `is_primary` ordering.

4. **`is_primary` ordering — MUST IMPLEMENT** (Task 3.4): `ExportService.assembleFromPrefetched()` does not check `is_primary`. Add sorting so primary-marked values come first in the semicolon-joined output. Fall back to DB order when no value is marked primary.

5. **Missing fields (tags, linkedin_url, address) DEFERRED**: AC #2 is scoped to the 10 fields currently returned by `ExportService.getExportableFields()`: first_name, last_name, bio, email, phone, company, job_title, social_profile, created_at, updated_at. Tags / LinkedIn URL / address fields are **out of scope for Story 10.2** — track as follow-up.

6. **Filename prefix — MUST IMPLEMENT** (Task 4.3): Update `defaultPath` in `exportHandlers.ts` `export:toCsv` handler from `contacts-YYYY-MM-DD.csv` to `personalflow-contacts-YYYY-MM-DD.csv`.

7. **No streaming — ACCEPTED AS-IS**: `buildCsvContent()` buffers full CSV in memory. With 10K cap (not 50K), max heap cost is manageable (~10–40 MB worst case). Streaming refactor deferred; document the limit in Dev Agent Record.

### What's MISSING (The Actual Work) — After Descoping

1. **Scope Selection (frontend-only)**: ExportDialog needs All / Current Filter / Selected radio group. Frontend resolves to `contact_ids[]` before calling `export:toCsv`. No schema changes. Block export with a message if resolved count > 10,000 or === 0.

2. **Toolbar Entry Point**: "Export CSV" button in Contacts page toolbar (`Toolbar.tsx`), wired to open existing `ExportDialog`.

3. **UTF-8 BOM**: Prepend `\uFEFF` inside `ExportService.buildCsvContent()`.

4. **`is_primary` ordering**: Sort multi-value relations in `assembleFromPrefetched()` so primary values come first.

5. **Filename prefix**: `defaultPath` → `personalflow-contacts-YYYY-MM-DD.csv`.

6. **BulkExportDialog wiring**: Verify/wire CSV format in existing `BulkExportDialog.tsx` (already supports csv/json/vcard).

7. **i18n**: Add `csvExport.*` keys to `en.json` and `fr.json`.

8. **Tests**: Unit tests for new/changed behavior (scope resolution, BOM, `is_primary` ordering, toolbar wiring, disabled-button edge cases).

**Deferred (NOT in this story):** multi-column format, schema scope param, streaming writes, tags/linkedin/address fields, per-field preview counts, cancellation, locale delimiter, round-trip-compatible headers.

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

- [Source: _bmad-output/planning-artifacts/epics/epic-10-csv-import-export.md#Epic-10] - Epic definition and ACs
- [Source: _bmad-output/planning-artifacts/architecture.md#FR39-FR46] - CSV Import/Export requirements
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md] - Data portability UX patterns
- [Source: src/services/kg/export/ExportService.ts] - Export service (409 lines, batch processing)
- [Source: src/electron/handlers/migrated/exportHandlers.ts] - Export IPC handlers (160 lines, 3 channels + progress event)
- [Source: src/renderer/src/components/export/ExportDialog.tsx] - Existing export dialog
- [Source: src/renderer/src/hooks/export/useExport.ts] - Existing export hook (133 lines)
- [Source: src/utils/csvUtils.ts] - CSV utilities with OWASP protection
- [Source: src/components/ContactTable/BulkExportDialog.tsx] - Bulk export dialog
- [Source: tests/unit/handlers/exportHandlers.test.ts] - Existing export handler tests

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context) — `claude-opus-4-6[1m]`

### Debug Log References

- Typecheck: `npm run typecheck` — clean (main + renderer projects)
- Lint: `npm run lint` — clean (0 errors, 0 warnings after extracting `useExportScope` and `ScopeSelector`)
- Unit tests scoped to Story 10.2: 69/69 passing
  - `tests/unit/services/kg/ExportService.test.ts` — 37/37 (includes 3 new: BOM, CRLF, is_primary ordering)
  - `tests/unit/handlers/exportHandlers.test.ts` — 5/5 (includes 1 new: personalflow- filename prefix)
  - `tests/unit/components/export/ExportDialog.test.tsx` — 27/27 (18 existing + 9 new scope-selector tests)
- Full suite: see Change Log entry

### Completion Notes List

- **Backend changes (3 files):**
  - `ExportService.buildCsvContent()` now prepends `\uFEFF` (UTF-8 BOM) and uses `\r\n` line endings — resolves C4 / W4 partially and AC #7. Two existing tests updated to strip BOM and split on `\r\n` when doing exact-line comparisons.
  - `ExportService.assembleFromPrefetched()` → `resolveEntities()` now stable-sorts relations so `rel.properties?.is_primary === true` values come first — resolves W1 and AC #6 primary-value ordering.
  - `exportHandlers.ts` `export:toCsv` handler: `defaultPath` updated to `personalflow-contacts-YYYY-MM-DD.csv` — resolves W5 and AC #4.
- **Frontend changes (6 files, 2 new):**
  - New: `useExportScope.ts` hook — owns scope state (all / filtered / selected), scopeCount, empty/over-limit checks, and an async `resolveIds()` resolver. Separated from the component to satisfy `max-lines-per-function` rule (original handleExport grew to 204 lines).
  - New: `ScopeSelector.tsx` — radio-card selector that hides options when their source is unavailable. Also extracted from `ExportDialogViews.tsx` (which was 474 lines > 400 cap after the initial inline implementation).
  - New: `ExportStatusViews.tsx` — moved Progress/Success/Error sub-views out of `ExportDialogViews.tsx` to keep that file under 400 lines. Re-exported from `ExportDialogViews.tsx` so no callers need to update imports.
  - `ExportDialog.tsx` — adopts `useExportScope`, accepts new props (`selectedContactIds`, `allContactsCount`, `filteredContactsCount`, `resolveContactIds`, `initialFormat`), preserves legacy `contactIds`/`totalContacts` props as deprecated backward-compat.
  - `ExportDialogViews.tsx` — `FormView` now accepts optional scope props and renders `<ScopeSelector>` + scope-error region. The export button is disabled when `isEmpty` or `isOverLimit`. Old inline `ScopeSelector` and Progress/Success/Error views removed.
  - `pages/contacts/index.tsx` — passes scope data + `resolveContactIds` resolver to ExportDialog. Resolver uses `window.kg.entity.getByType({type:'Contact', lightweight:true, limit:10001})` for "all", the active text-search results for "filtered", and `selectedContactIds` for "selected". `initialFormat="csv"` so the dialog opens in CSV mode from the Contacts Export menu.
- **i18n (2 files):**
  - `en.json` + `fr.json`: added `export.overLimitHint`, `export.error.noContacts`, `export.error.tooMany`. Existing `export.scopeLabel` / `scopeAll` / `scopeFiltered` / `scopeSelected` re-used.
- **Descoped per product decision (2026-04-09):**
  - Multi-column format (AC #6 alternative interpretation) → semicolon-separated only.
  - Schema scope param (C2/C3) → frontend resolves IDs; 10K cap accepted as the hard limit.
  - Tags / LinkedIn URL / address fields (W2) → deferred to follow-up story.
  - Streaming writes (W4) → deferred; 10K cap makes buffered approach acceptable.
- **Known limitations carried forward:**
  - "Current Filter" scope uses only active **text search** results, not the company-filter dropdown. `useContacts` passes `filters={company_id}` but `systemHandlers.entityGetByType` drops the `filters` field on the floor before calling `queryEntities` — company filter is not enforced in the backend, so exporting a "current company filter" is indistinguishable from "all". This is a pre-existing bug unrelated to Story 10.2, tracked as a follow-up.
  - 10K cap is enforced at both the Zod schema (`exportToCsvSchema.contact_ids.max(10000)`) and the UI (button disabled, scope error shown). Exports > 10K fail at validation.

### File List

**Modified:**

- `src/services/kg/export/ExportService.ts`
- `src/electron/handlers/migrated/exportHandlers.ts`
- `src/renderer/src/components/export/ExportDialog.tsx`
- `src/renderer/src/components/export/ExportDialogViews.tsx`
- `src/renderer/src/pages/contacts/index.tsx`
- `src/renderer/src/i18n/locales/en.json`
- `src/renderer/src/i18n/locales/fr.json`
- `tests/unit/services/kg/ExportService.test.ts`
- `tests/unit/handlers/exportHandlers.test.ts`
- `tests/unit/components/export/ExportDialog.test.tsx`
- `_bmad-output/implementation-artifacts/10-2-export-contacts-to-csv.md` (this file)
- `_bmad-output/implementation-artifacts/sprint-status.yaml`

**Added:**

- `src/renderer/src/components/export/useExportScope.ts` (new hook)
- `src/renderer/src/components/export/ScopeSelector.tsx` (new component)
- `src/renderer/src/components/export/ExportStatusViews.tsx` (split from ExportDialogViews)

## Code Review Notes (2026-04-15)

**All 7 ACs pass.** Two patches recommended before merge:

### P1 — Empty `contactIds=[]` bypasses scope guard → full DB dump

`ExportService.fetchContactData([])` treats an empty array as "export all contacts" (up to `MAX_EXPORT_ALL=100000`). The `useExportScope.resolveIds()` guard prevents this via `isEmpty` check, but only on the `resolveContactIds` code path. Any direct `exportContacts([])` call bypasses the guard.

**Fix:** Add a guard in `fetchContactData` — if `contactIds.length === 0`, reject early rather than silently dumping the entire database. Alternatively, remove the `MAX_EXPORT_ALL` fallback and require explicit IDs at all times (preferred — the frontend now always resolves IDs before calling IPC).
_Location:_ `src/services/kg/export/ExportService.ts` ~line 192

### P2 — `ScopeSelector` returns null when all scopes unavailable → blank dialog, button disabled, no explanation

When `allContactsCount` is `undefined` (before async load) or 0 (empty DB), `ScopeSelector` renders `null`, the Export button is disabled via `isEmpty=true`, and `scopeError` is only set when `resolveIds()` is called — which never happens because the button is disabled. User sees a blank dialog with no explanation.

**Fix:** Render an explanatory message in `ScopeSelector` when all scopes are empty ("No contacts available to export"), or set `scopeError` proactively in `useExportScope` when `isEmpty && !loading`.
_Location:_ `src/renderer/src/components/export/ScopeSelector.tsx` ~line 67; `src/renderer/src/components/export/useExportScope.ts` ~line 99

**Deferred (pre-existing, no action needed for this story):**

- "Current Filter" scope count is text-search-only when company filter is also active (acknowledged in code via `filteredScopeHint`)
- `useIPCEvent` listener torn down on unmount only, not on `reset()` — safe because dialog is conditionally rendered
- BOM as JS string char rather than explicit Buffer — no functional bug today

## Change Log

| Date       | Version | Change                                                                                                                                  |
| ---------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-04-09 | 0.1.0   | Story 10.2 implementation: scope selector, UTF-8 BOM, `is_primary` ordering, filename prefix, 10K cap guard.                            |
| 2026-04-15 | 0.2.0   | Code review (claude-sonnet-4-6): 2 patches identified (empty contactIds guard, blank ScopeSelector state). All 7 ACs confirmed passing. |
