# Story 7.6: Monitor Import Progress

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to see progress when importing data,
so that I know how long the import will take and if it's working.

## Acceptance Criteria

**AC1: Progress Display During Import**
- **Given** a data import is in progress (Gmail, CSV, Mac Contacts)
- **When** I view the import status
- **Then** I see a progress bar or percentage
- **And** I see counts (e.g., "Processing 127 of 500 contacts")

**AC2: Persistent Progress Indicator**
- **Given** an import is running
- **When** I navigate away from the import screen
- **Then** I see a persistent progress indicator in the UI (sidebar or header)
- **And** I can return to the import detail view by clicking it

**AC3: Completion Summary**
- **Given** an import completes
- **When** it finishes
- **Then** I see a summary (e.g., "Imported 247 contacts, 12 duplicates found")
- **And** I see a notification if I'm not on the import screen

**AC4: Error Handling During Import**
- **Given** an import encounters errors
- **When** errors occur
- **Then** the import continues with valid items
- **And** errors are logged and shown in a summary
- **And** I can retry failed items

## Tasks / Subtasks

- [ ] Task 1: Create import progress state management (AC: #1, #2)
  - [ ] 1.1: Create `useImportProgress` hook in `src/renderer/src/hooks/app/`
  - [ ] 1.2: Define ImportProgress type: `{ status, total, processed, succeeded, failed, errors[], importType }`
  - [ ] 1.3: Listen to IPC events from main process for progress updates
  - [ ] 1.4: Support multiple concurrent imports (keyed by importType)

- [ ] Task 2: Backend - Import progress event emission (AC: #1)
  - [ ] 2.1: Define IPC event channels: `import:progress`, `import:complete`, `import:error`
  - [ ] 2.2: Add progress emission to BulkImportService or relevant workflow services
  - [ ] 2.3: Emit progress at regular intervals (every N items or every 1 second)
  - [ ] 2.4: Include total count, processed count, and current item info

- [ ] Task 3: Frontend - ImportProgress component (AC: #1, #3, #4)
  - [ ] 3.1: Create `ImportProgress.tsx` component (referenced in UX spec)
  - [ ] 3.2: Display progress bar with percentage
  - [ ] 3.3: Show "Processing X of Y contacts" text
  - [ ] 3.4: Show completion summary with success/failure counts
  - [ ] 3.5: Show error list with retry option for failed items
  - [ ] 3.6: Add i18n keys for all progress text

- [ ] Task 4: Persistent progress indicator (AC: #2)
  - [ ] 4.1: Create `ImportProgressBadge.tsx` - minimal indicator for sidebar/header
  - [ ] 4.2: Show animated progress icon + percentage when import is active
  - [ ] 4.3: Click navigates to full import detail view
  - [ ] 4.4: Auto-hide when no imports are running

- [ ] Task 5: Toast notifications (AC: #3)
  - [ ] 5.1: Show toast on import completion: "Imported X contacts, Y duplicates found"
  - [ ] 5.2: Show toast on import failure with brief error description
  - [ ] 5.3: Toast includes action to view full summary

- [ ] Task 6: Testing (AC: All)
  - [ ] 6.1: Unit test `useImportProgress` hook handles progress events
  - [ ] 6.2: Component test ImportProgress renders progress bar and counts
  - [ ] 6.3: Component test completion summary renders correctly
  - [ ] 6.4: Component test error display and retry button
  - [ ] 6.5: Add i18n keys to `tests/setup/vitest.setup.ts`

## Dev Notes

### Architecture Notes

- Import progress uses Electron IPC events (main -> renderer push)
- Pattern: main process emits `import:progress` events, renderer listens via `window.electron.ipcRenderer.on()`
- BulkImportService at `src/services/kg/workflows/BulkImportService.ts` handles imports
- Backend: `snake_case` events (`import_progress`), Frontend: `camelCase` state (`importProgress`)
- Multiple import types: Gmail (Epic 5), CSV (Epic 10), Mac Contacts (Epic 9)

### UX Requirements (from UX Spec)

- Progress bar with counts: "247 contacts, 12 duplicates found"
- ImportProgress component referenced in UX component inventory
- Import should feel like drag-and-drop or one-click, not database administration
- Progress is visible, errors are recoverable, user maintains control

### Dependencies

- This story creates the progress infrastructure
- Actual import triggers come from: Epic 5 (Gmail), Epic 9 (Mac Contacts), Epic 10 (CSV)
- Can be tested with mock import events

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story 7.6]
- [Source: _bmad-output/planning-artifacts/ux-design-specification.md#ImportProgress]
- [FR72: Import progress monitoring]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Completion Notes List

- Creates import progress infrastructure for all import types
- Uses IPC event pattern (push from main to renderer)
- Persistent indicator for background awareness

### File List

_To be filled during implementation_
