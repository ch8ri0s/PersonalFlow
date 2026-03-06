# Adversarial Review: Story 10.2 -- Export Contacts to CSV

**Reviewer**: Senior Architect (Adversarial Review)
**Date**: 2026-03-06
**Story file**: `_bmad-output/implementation-artifacts/10-2-export-contacts-to-csv.md`
**Verdict**: Several critical issues must be resolved before development begins.

---

## CRITICAL Issues (Must Fix Before Development)

### C1. Story assumes IPC channels that do not exist and misnames the ones that do

The story repeatedly references `export:contacts` and `export:selectFile` as "existing IPC channels" (Task 3.1, Dev Notes "Existing Export IPC Channels" section). **Neither of these channels exists.** The actual registered channels in `exportHandlers.ts` are:

- `export:getFields`
- `export:toVCard`
- `export:toCsv`

The story must be corrected to reference the real channel names. Additionally, there is no separate `export:selectFile` channel -- the save dialog is already embedded inside the `export:toCsv` handler, which calls `dialog.showSaveDialog()` internally. Creating a separate channel for file selection would split a single atomic operation into two IPC round-trips with race condition potential.

**Files**: `src/electron/handlers/migrated/exportHandlers.ts` (lines 88-122)

**Fix**: Replace all references to `export:contacts` / `export:selectFile` with `export:toCsv` and `export:getFields`. Remove Task 3.2 as a separate subtask -- the dialog is already handled server-side.

---

### C2. Schema caps `contact_ids` at 10,000 but story targets 50K+ contacts

The `exportToCsvSchema` in `schemas.ts` enforces `.max(10000)` on the `contact_ids` array:

```typescript
export const exportToCsvSchema = z.object({
  contact_ids: z.array(uuidSchema).min(1).max(10000),
  selected_fields: z.array(z.string().min(1).max(100)).min(1).max(50),
});
```

The story's performance section claims support for "50K+ contacts." This will fail schema validation at 10,001 contacts. More fundamentally, the current architecture requires the renderer to pass all contact IDs through IPC, which is itself problematic for large sets.

**Fix**: The story must address this mismatch. Options:

1. Raise the schema limit (risks large IPC payloads -- 50K UUIDs is roughly 1.8 MB).
2. Add a `scope` parameter to the schema (`{ scope: 'all' | 'filtered' | 'selected', contact_ids?: string[], filter_params?: object }`) so the main process can query contacts directly without receiving 50K IDs from the renderer.
3. At minimum, document this limitation and set the actual supported max.

---

### C3. "All Contacts" and "Current Filter" scopes have no backend implementation

The story defines three export scopes (AC #5): All Contacts, Current Filter, Selected Contacts. However, the existing `export:toCsv` handler **only accepts `contact_ids`** -- there is no `scope` parameter, no filter passthrough, and no "fetch all contacts" path.

For "All Contacts," the renderer would need to first query all contact IDs, then pass them to the export handler. This creates unnecessary memory pressure and a two-step flow. For "Current Filter," the filter parameters would need serialization and passthrough to the main process, which the current schema does not support at all.

**Fix**: Either:

- Extend the `exportToCsvSchema` and `ExportService.exportToCsv()` to accept a scope enum + optional filter params, allowing the main process to query contacts itself (preferred -- keeps data in main process).
- Or explicitly document that the renderer must pre-resolve IDs for all scopes, and accept the 10K/50K limitation from C2.

---

### C4. No UTF-8 BOM in existing ExportService

AC #7 requires "UTF-8 encoding with BOM for Excel compatibility." The story's Dev Notes show the correct pattern (`\uFEFF` prefix). However, the existing `ExportService.buildCsvContent()` and `exportToCsv()` method **do not include a BOM**:

```typescript
// ExportService.ts line 136
await fsPromises.writeFile(outputPath, csvContent, 'utf-8');
// buildCsvContent() line 345-355 -- no BOM prefix
```

The story mentions this in Task 3.6 but does not flag it as a gap in the existing code. A developer following the "reuse existing" guidance might skip this, assuming it is already handled.

**Fix**: Explicitly state in the story that `ExportService.buildCsvContent()` must be modified to prepend the BOM, or that the handler must prepend it before writing. This is a code change, not just wiring.

---

### C5. Multi-value field handling (AC #6) contradicts existing implementation

AC #6 specifies two formats: "multiple columns" (`email`, `email_2`, `email_3`) as default, and "semicolon-separated" as an alternative. The existing `ExportService.getFieldValue()` **already uses semicolon-separated as the only format** (line 369: `contact.emails.map((e) => e.value).join('; ')`).

The story asks for "multiple columns" as default, which would require:

1. A dynamic column count (scan all contacts to determine max emails/phones first).
2. Changes to `buildCsvContent()` to generate variable-width rows.
3. A new `multi_value_format` parameter in the schema.

None of this is surfaced as a schema change or service modification. The story treats it as a simple toggle, but it fundamentally changes the CSV structure generation.

**Fix**: Add explicit tasks for:

- Pre-scanning contacts to determine max multi-value count per field.
- Modifying `buildCsvContent()` to support dynamic column expansion.
- Adding `multi_value_format: 'columns' | 'semicolon'` to the `exportToCsvSchema`.
- Capping expanded columns (the pre-mortem mentions 5, but this is not in any AC or task).

---

## WARNINGS (Should Address)

### W1. No `is_primary` ordering for multi-value fields

AC #6 states "primary value goes in main column." The story's Dev Notes mention `is_primary` from "relation observation." However, the existing `ExportService.assembleFromPrefetched()` does **not** check `is_primary` on relations or related entities. It returns values in whatever order the database returns them. The `resolveEntities()` helper has no sorting logic.

**Fix**: Add a task to implement primary-value detection. Check `rel.properties?.is_primary` and sort primary values first. Document what happens when no value is marked primary (fall back to first created, per the story's own note).

---

### W2. Missing fields from AC #2 vs. existing ExportService

AC #2 lists exportable fields including: "tags, LinkedIn URL, address fields." The existing `ExportService.getExportableFields()` does **not** include:

- `tags` (would require traversing `has_tag` relations to Tag entities)
- `linkedin_url` (stored in SocialProfile entities, but only generically as `social_profile`)
- `address` fields (no address handling exists at all in ExportService)

The story's tasks do not include adding these fields to `getExportableFields()` or implementing their extraction in `getFieldValue()`.

**Fix**: Either scope down AC #2 to match what actually exists, or add tasks for implementing tags, LinkedIn URL, and address field extraction from the KG.

---

### W3. CSV injection mitigation is incomplete

The story correctly identifies CSV injection risk and prescribes prefixing dangerous cells with a tab or single quote. The existing `escapeCsvValue()` in `csvUtils.ts` already prefixes with a single quote:

```typescript
if (value.length > 0 && /^[=+\-@\t\r]/.test(value)) {
  value = `'${value}`;
}
```

However, this approach has a subtle interaction with the quoting that follows: if the value also contains a comma, the result is `"'=SUM(A1)"` -- the quote prefix is inside the CSV quotes, which Excel will display literally. This is actually the desired behavior (it neutralizes the formula), but the story should explicitly validate this works in Excel, Numbers, and LibreOffice Calc.

Additionally, the existing function does not handle values starting with `0x09` (tab character in hex) or `0x0D` (carriage return), though the regex does cover `\t` and `\r`.

**Fix**: Add a test case in Task 7.6 specifically validating that formula injection is neutralized across spreadsheet applications. Document the expected display behavior (user sees the leading quote).

---

### W4. No streaming for large exports -- story says "stream" but ExportService buffers

The Performance Requirements section states: "For large exports (>1000 contacts), stream to file instead of building full string in memory." However, `ExportService.buildCsvContent()` builds the entire CSV as a single string in memory (line 345-355), and `exportToCsv()` writes it in one `fsPromises.writeFile()` call.

For 50K contacts with multiple fields, this could be 50-200 MB of string data in the Node.js heap.

**Fix**: Either:

- Add a task to refactor `exportToCsv()` to use `fs.createWriteStream()` with row-by-row writes (true streaming).
- Or lower the performance target to something the current buffered approach can handle (likely 10-20K contacts depending on field count) and document the limitation.

---

### W5. `export:toCsv` handler hardcodes `defaultPath` without "personalflow" prefix

The existing handler uses:

```typescript
const defaultPath = `${exportDir}/contacts-${new Date().toISOString().slice(0, 10)}.csv`;
```

AC #4 requires the default filename to be `personalflow-contacts-YYYY-MM-DD.csv`. This is a minor but explicit AC mismatch.

**Fix**: Update the `defaultPath` in the handler to match the AC, or note this as a required code change.

---

### W6. Progress events use `webContents.send()` but story does not mention listening setup

The existing `exportHandlers.ts` emits `export:progress` events via `win.webContents.send()`. The story's Task 4 creates a progress UI but does not include a subtask for setting up the `ipcRenderer.on('export:progress', ...)` listener in the renderer. The preload already allows `export:progress` as a valid receive channel, so this is wiring work, not a security issue -- but it could be missed.

**Fix**: Add a subtask under Task 5 (the hook) for subscribing to `export:progress` events and cleaning up the listener on unmount.

---

### W7. `contact_ids` requires `.min(1)` -- exporting zero contacts will fail validation

If a user has no contacts (empty database) or applies a filter that matches zero contacts, the schema requires at least 1 ID. The UI should disable the export button, but this is not mentioned in any AC or task.

**Fix**: Add a subtask to disable the Export button when the resolved contact count is 0, and show an appropriate empty-state message.

---

## SUGGESTIONS (Nice to Have)

### S1. Round-trip compatibility with import

The story does not address whether the exported CSV can be re-imported via Story 10.1's import flow. Field names in the export headers (`First Name`, `Last Name`) use display labels, while the import likely expects column names matching `first_name`, `last_name`. This will require manual column mapping on re-import.

Consider offering an option to export with machine-readable headers (`first_name` instead of `First Name`) for round-trip compatibility. At minimum, document this gap.

---

### S2. Preview count per field (AC #2) requires a new query

AC #2 says each field should "show a preview count of how many contacts have data for that field." This requires counting non-empty values per field across all contacts in the selected scope. No such query exists in `ExportService` or `EntityServiceFacade`. For 50K contacts, this could be expensive.

The story's Task 1.4 mentions this but does not address the backend query needed. Consider whether this is worth the performance cost, or whether it should be computed lazily / approximated.

---

### S3. Cancellation support

Task 5.4 mentions "cancel functionality" but the existing `ExportService.exportToCsv()` has no cancellation mechanism (no AbortController, no check between batches). For a 50K export that takes several seconds, users may want to cancel. This would require passing an AbortSignal through the service layer.

---

### S4. Locale-aware CSV delimiter

The story defaults to comma-separated CSV. In many European locales (including French, which PersonalFLOW supports), Excel expects semicolons as delimiters because commas are decimal separators. Consider detecting locale or offering a delimiter option.

---

### S5. Test for `dialog.showSaveDialog` cancellation

Task 7 does not include a test for the user cancelling the save dialog. The existing handler returns `{ success: false, error: 'Export cancelled by user' }` in this case. The hook should handle this gracefully (not show an error toast).

---

## Architectural Compliance Summary

| Criterion                               | Status | Notes                                                      |
| --------------------------------------- | ------ | ---------------------------------------------------------- |
| KG entity/relation pattern              | PASS   | ExportService correctly traverses entities and relations   |
| snake_case backend / camelCase frontend | PASS   | Story explicitly addresses this                            |
| 7 service facade pattern                | PASS   | Uses ExportService under existing handlers, no new facades |
| IPC factory pattern                     | PASS   | Uses existing `IPCHandlerFactory.register()`               |
| Local-first / no external APIs          | PASS   | All processing local                                       |
| File writes in main process only        | PASS   | Story explicitly states this                               |
| Accessibility                           | PASS   | Story includes DialogDescription, aria requirements        |
| i18n                                    | PASS   | Story includes en.json / fr.json tasks                     |
| React key stability                     | PASS   | Story specifies field name strings as keys                 |

---

## Summary of Required Actions

**Before development can start:**

1. **C1**: Fix IPC channel names (`export:toCsv`, `export:getFields` -- not `export:contacts` / `export:selectFile`)
2. **C2**: Resolve 10K schema limit vs 50K performance target
3. **C3**: Design scope parameter for "All Contacts" and "Current Filter" (schema + service changes)
4. **C4**: Add explicit task to add UTF-8 BOM to `ExportService`
5. **C5**: Add tasks for multi-column format implementation (pre-scan, dynamic headers, schema param)

**Should address during development:**

6. **W1**: Implement `is_primary` sorting for multi-value fields
7. **W2**: Reconcile AC #2 field list with actual ExportService fields (tags, LinkedIn, address)
8. **W3**: Add Excel/Numbers formula injection test cases
9. **W4**: Either implement streaming writes or lower the performance target
10. **W5**: Fix default filename to include "personalflow" prefix
11. **W6**: Add `export:progress` listener setup task
12. **W7**: Handle zero-contact edge case in UI
