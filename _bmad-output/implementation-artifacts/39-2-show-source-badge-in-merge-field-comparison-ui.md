# Story 39.2: Show Source Badge in Merge Field Comparison UI

Status: review

## Story

As a PersonalFLOW user reviewing a merged contact,
I want to see, for every field, which source the value came from and when it was set,
so that I can answer "why does this title say X?" without re-running the merge or guessing.

## Acceptance Criteria

1. [FR-OS2] When a merged contact with entity_field_provenance rows is opened in MergeFieldComparison.tsx, each field with provenance shows a small source badge displaying the source name and a tooltip on hover with the set_at timestamp formatted via formatDate.
2. [FR-OS2] The badge uses existing color and typography tokens from tailwind.css / globals.css — no new design tokens.
3. [FR-OS2] Provenance data is retrieved through a new IPC channel kg:provenance:getByEntity following existing factory-pattern handler convention.
4. [UX-DR1] The badge is keyboard-focusable and screen-reader accessible. aria-label matches "Source: {source_name}, set on {timestamp}".
5. [FR-OS2] All user-facing strings use useTranslation() keys — no hardcoded literals.
6. [NFR4] Unit tests for the IPC handler: registers channel, SERVICE_UNAVAILABLE guard, delegates to service.

## Tasks / Subtasks

- [x] Task 1: Create provenance-services.types.ts (AC: #3)
- [x] Task 2: Create provenanceHandlers.ts IPC handler (AC: #3, #6)
- [x] Task 3: Register handler and wire preload (AC: #3)
- [x] Task 4: Create SourceProvenanceBadge component (AC: #1, #2, #4, #5)
- [x] Task 5: Integrate badge into MergeFieldComparison (AC: #1)
- [x] Task 6: Add i18n keys (AC: #5)
- [x] Task 7: Write unit tests (AC: #6)
- [x] Task 8: Update IPC contract integrity snapshot (AC: #3)

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

### Completion Notes List

### File List

### Completion Notes List

- IPC handler `kg:provenance:getByEntity` registered via factory pattern with 60 req/min rate limit and SERVICE_UNAVAILABLE guard
- Preload uses split-module pattern (`src/main/preload/provenance.ts`); `window.kg.provenance.getByEntity` exposed
- `SourceProvenanceBadge` uses `SimpleTooltip`, `aria-label`, `tabIndex=0`, `data-testid="provenance-source-badge"`
- `MergeFieldComparison` accepts optional `provenance?: FieldProvenanceRow[]`; badge renders after conflict badge
- i18n keys in en.json, fr.json, i18n-setup.ts; no new design tokens
- 8 new tests (3 handler, 5 component); IPC snapshot updated; 602 files, 12,216 passing, 0 failures

### File List

- `src/electron/handlers/migrated/provenance-services.types.ts` (new)
- `src/electron/handlers/migrated/provenanceHandlers.ts` (new)
- `src/main/preload/provenance.ts` (new)
- `src/renderer/src/components/ContactIntelligence/components/SourceProvenanceBadge.tsx` (new)
- `tests/unit/electron/handlers/provenanceHandlers.test.ts` (new)
- `tests/unit/renderer/components/SourceProvenanceBadge.test.tsx` (new)
- `src/electron/handlers/registerHandlers.ts` (modified)
- `src/main/preload.ts` (modified)
- `src/renderer/src/components/ContactIntelligence/components/MergeFieldComparison.tsx` (modified)
- `src/renderer/src/types/window.d.ts` (modified)
- `src/renderer/src/i18n/locales/en.json` (modified)
- `src/renderer/src/i18n/locales/fr.json` (modified)
- `tests/setup/i18n-setup.ts` (modified)
- `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` (modified)

## Change Log

- 2026-05-15: Implemented Story 39.2 in clean worktree — IPC handler, preload, SourceProvenanceBadge, MergeFieldComparison integration, i18n, 8 tests, IPC snapshot update.
