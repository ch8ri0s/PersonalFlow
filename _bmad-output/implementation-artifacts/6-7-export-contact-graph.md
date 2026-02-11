# Story 6.7: Export Contact Graph

Status: ready-for-dev

## Story

As a user,
I want to export my contacts in standard formats,
So that I can use my data elsewhere or create backups.

## Acceptance Criteria

1. **Given** I am in the export section **When** I choose to export **Then** I can select format: vCard (.vcf) or CSV

2. **Given** I export to vCard format **When** the export completes **Then** all contacts are exported with standard vCard fields **And** the file can be imported into Apple Contacts, Outlook, etc.

3. **Given** I export to CSV format **When** the export completes **Then** I see a field selection dialog **And** I can choose which fields to include **And** the CSV includes proper headers

4. **Given** I have many contacts **When** I export **Then** I see a progress indicator **And** the export file is written to a location I choose

5. **Given** I want to export only some contacts **When** I am on the export screen **Then** I can filter or select specific contacts to export

## Tasks / Subtasks

- [ ] Task 1: Create ExportService backend (AC: #1, #2, #3)
  - [ ] 1.1: Create `src/services/kg/export/ExportService.ts`
  - [ ] 1.2: Implement `exportToVCard(contactIds, outputPath)` generating RFC 6350 compliant vCard 4.0
  - [ ] 1.3: Map KG entity observations to vCard fields (first_name→FN, email→EMAIL, phone→TEL, etc.)
  - [ ] 1.4: Implement `exportToCsv(contactIds, selectedFields, outputPath)` using csvUtils
  - [ ] 1.5: Implement `getExportableFields()` returning available fields for CSV field selection
  - [ ] 1.6: Support batch processing with progress callbacks for large exports

- [ ] Task 2: Create export IPC handlers (AC: #1, #4)
  - [ ] 2.1: Add `export:toVCard` handler in a new exportHandlers.ts or extend workflowHandlers.ts
  - [ ] 2.2: Add `export:toCsv` handler with field selection parameter
  - [ ] 2.3: Add `export:getExportableFields` handler
  - [ ] 2.4: Use Electron `dialog.showSaveDialog()` for file location selection
  - [ ] 2.5: Add Zod validation schemas
  - [ ] 2.6: Emit progress events via IPC for large exports

- [ ] Task 3: Create ExportDialog UI component (AC: #1, #3, #4, #5)
  - [ ] 3.1: Create `src/renderer/src/components/export/ExportDialog.tsx`
  - [ ] 3.2: Add format selection: vCard (.vcf) or CSV radio buttons
  - [ ] 3.3: Add CSV field selection checklist (shown only for CSV format)
  - [ ] 3.4: Add contact filter/selection UI (search, select all, select none)
  - [ ] 3.5: Show progress bar during export with cancel option
  - [ ] 3.6: Show success confirmation with exported file path and count
  - [ ] 3.7: Add i18n keys for all labels and messages

- [ ] Task 4: Create useExport hook (AC: #1, #4)
  - [ ] 4.1: Create `src/renderer/src/hooks/export/useExport.ts`
  - [ ] 4.2: Manage export state: format, selectedFields, selectedContacts, progress
  - [ ] 4.3: Handle IPC calls and progress event listening
  - [ ] 4.4: Expose loading/error/progress states

- [ ] Task 5: Add audit log integration (AC: #4)
  - [ ] 5.1: Log export events to AuditLogService (from Story 6.6)
  - [ ] 5.2: Record: format, contact count, timestamp, destination path

- [ ] Task 6: Test coverage (AC: All)
  - [ ] 6.1: Unit tests for ExportService.exportToVCard (validate vCard output format)
  - [ ] 6.2: Unit tests for ExportService.exportToCsv (validate CSV headers and content)
  - [ ] 6.3: Unit tests for KG entity to vCard field mapping
  - [ ] 6.4: Unit tests for IPC handlers
  - [ ] 6.5: Component tests for ExportDialog rendering and format switching
  - [ ] 6.6: Integration test for full export flow with in-memory database

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What | Location | Use Instead Of |
|------|----------|----------------|
| CSV utilities | `src/utils/csvUtils.ts` | New CSV generation logic |
| EntityService | `src/services/kg/EntityServiceFacade.ts` | Custom entity queries |
| SearchService | `src/services/kg/SearchService.ts` | Custom contact filtering |
| Handler factory | `src/electron/handlers/IpcHandlerFactory.ts` | Custom handler registration |
| Settings page tabs | `src/renderer/src/pages/settings/SettingsTabs.tsx` | New settings navigation |
| BulkImportService pattern | `src/services/kg/workflows/BulkImportService.ts` | Batch processing pattern reference |

### Architecture Compliance

- vCard export must produce RFC 6350 compliant output (vCard 4.0)
- Use existing `csvUtils.ts` for CSV generation - extend if needed, do not replace
- Contact data fetched via EntityService - traverse relationships for emails, phones, companies
- Use Electron `dialog.showSaveDialog()` for native file picker
- Progress reporting via IPC event emission (not polling)
- Backend uses `snake_case` for field names; CSV headers should use human-readable names
- Frontend field selection UI uses `camelCase` internally
- Large exports (>1000 contacts) must not block the main process - use chunked processing
- Export file location defaults to user's Documents folder

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#DataSovereignty] - User data portability
- [Source: _bmad-output/planning-artifacts/epics.md#Story-6.7] - Acceptance criteria
- [RFC 6350] - vCard Format Specification

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
