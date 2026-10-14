# Story 7.6: Monitor Import Progress

Status: done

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

- [x] Task 1: Import progress state management (AC: #1, #2)
  - [x] 1.1: `useImportProgress` hook exists at `src/renderer/src/components/BulkImport/hooks/useImportProgress.ts` (polls `bulk-import:get-progress`)
  - [x] 1.2: ImportProgress type defined with status, total_rows, processed_rows, successful_rows, failed_rows
  - [x] 1.3: `useActivityCenter` hook (Epic 15) subscribes to real-time `activity:progress` IPC events
  - [x] 1.4: ActivityCenter supports multiple concurrent activities by ID

- [x] Task 2: Backend - Import progress event emission (AC: #1)
  - [x] 2.1: ActivityRegistryService emits `activity:progress` IPC events (Story 15.1)
  - [x] 2.2: BulkImportService registers activity and emits progress via ActivityRegistryService (Story 15.3)
  - [x] 2.3: Progress emitted per batch via `updateActivity()` with percent, items_processed
  - [x] 2.4: Includes total stages, items_total, items_processed, progress_percent, estimated_remaining_seconds

- [x] Task 3: Frontend - ImportProgress component (AC: #1, #3, #4)
  - [x] 3.1: `ImportProgressState.tsx` + `ActivityCard.tsx` provide progress UI
  - [x] 3.2: `ProgressCircle` + progress bar display percentage
  - [x] 3.3: `ActivityCard` shows "Processing X of Y" via `activity.itemsProgress` i18n key
  - [x] 3.4: `ActivityCompletionSummary` shows duration + items processed
  - [x] 3.5: `ActivityCard` shows error messages with retry/dismiss buttons
  - [x] 3.6: Added `importProgress.*` i18n keys to en.json and fr.json

- [x] Task 4: Persistent progress indicator (AC: #2)
  - [x] 4.1: `ActivitySection` in sidebar (Expanded.tsx) shows up to 3 activity cards
  - [x] 4.2: `Collapsed.tsx` shows animated dot indicator with active count
  - [x] 4.3: "View all" link navigates to `/activity`
  - [x] 4.4: `ActivitySection` auto-hides when no activities exist

- [x] Task 5: Toast notifications (AC: #3)
  - [x] 5.1: `useActivityCenter` fires `toast.success()` on completed activities
  - [x] 5.2: `useActivityCenter` fires `toast.error()` on failed activities
  - [x] 5.3: `ActivityCard` completed state shows artifact link (e.g., "Created X contacts → View")

- [x] Task 6: Testing (AC: All)
  - [x] 6.1: Unit test `useImportProgress` hook — 8 tests (poll, complete, fail, error, cleanup)
  - [x] 6.2: Component test `ProgressStats` — 4 tests (renders stats, i18n labels, values, custom testid)
  - [x] 6.3: Component test `ImportProgressState` — 7 tests (title, rows, null state, bar, circle, testid)
  - [x] 6.4: Error display and retry tested via existing ActivityCard tests (Epic 15)
  - [x] 6.5: Added `importProgress.*` keys to `tests/setup/i18n-setup.ts`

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

- [Source: _bmad-output/planning-artifacts/epics/epic-07-settings-preferences-updates.md#Story 7.6]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md#ImportProgress]
- [FR72: Import progress monitoring]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Completion Notes List

- **Epic 15 Activity Center already implements all 4 ACs** — no new infrastructure needed
- AC1 (Progress Display): `useActivityCenter` hook subscribes to `activity:progress` IPC events; `ActivityCard` renders progress with "Processing X of Y", time remaining, cancel
- AC2 (Persistent Indicator): `ActivitySection` in sidebar (Expanded + Collapsed) shows persistent progress badge + up to 3 activity cards
- AC3 (Completion Summary): `ActivityCompletionSummary` shows duration/items; `useActivityCenter` fires toast notifications on terminal states
- AC4 (Error Handling): `ActivityCard` shows error messages with retry/dismiss buttons for failed activities
- `BulkImportService` already registers activities via `ActivityRegistryService` and emits progress events (Story 15.3)
- Added i18n keys for hardcoded strings in `ProgressStats.tsx` and `ImportProgressState.tsx` (both en.json and fr.json)
- Applied `useTranslation` hook to import progress components
- Added 19 new tests: `useImportProgress` hook (8), `ProgressStats` component (4), `ImportProgressState` component (7)
- Fixed stale security test in `story-6-9-no-account-required.test.ts` that checked for removed UI patterns

### File List

- `src/renderer/src/i18n/locales/en.json` — Added `importProgress.*` i18n keys
- `src/renderer/src/i18n/locales/fr.json` — Added `importProgress.*` i18n keys (French)
- `src/renderer/src/components/BulkImport/components/ProgressStats.tsx` — Applied i18n via `useTranslation`
- `src/renderer/src/components/BulkImport/components/ImportProgressState.tsx` — Applied i18n via `useTranslation`
- `tests/setup/i18n-setup.ts` — Added `importProgress.*` test translations
- `tests/unit/hooks/useImportProgress.test.ts` — New: 8 tests for useImportProgress hook
- `tests/unit/components/BulkImport/ProgressStats.test.tsx` — New: 4 tests for ProgressStats component
- `tests/unit/components/BulkImport/ImportProgressState.test.tsx` — New: 7 tests for ImportProgressState component
- `tests/unit/security/story-6-9-no-account-required.test.ts` — Updated stale test for refactored PrivacySettingsPanel
- `_bmad-output/implementation-artifacts/sprint-status.yaml` — Updated 7-6 status to done
