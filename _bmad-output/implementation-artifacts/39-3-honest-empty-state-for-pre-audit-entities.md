# Story 39.3: Honest Empty State for Pre-Audit Entities

Status: review

## Story

As a PersonalFLOW user looking at a contact that existed before provenance shipped,
I want the UI to clearly tell me "no provenance was recorded for this contact" instead of showing a missing badge or an empty pill,
so that I don't assume something is broken or that the contact has no history.

## Acceptance Criteria

1. [UX-DR2] A contact with no rows in entity_field_provenance for any field shows a "Imported before provenance log" pre-audit marker on every field with a muted/secondary visual treatment from existing tokens, instead of a per-field source badge.
2. [UX-DR3] A contact with provenance rows for some fields but not others: fields with provenance show their source badge, fields without show the pre-audit marker — never an empty or broken pill.
3. [UX-DR2] When a screen reader navigates to the pre-audit marker, the announced text matches "No source recorded — entity predates provenance log" via translation key.
4. [UX-DR3] Unit tests cover: all-fields-have-provenance, no-fields-have-provenance, and mixed case.

## Tasks / Subtasks

- [x] Task 1: Create `PreAuditMarker` component (AC: #1, #2, #3)
- [x] Task 2: Integrate `PreAuditMarker` into `MergeFieldComparison` (AC: #1, #2)
- [x] Task 3: Add i18n keys (AC: #3)
- [x] Task 4: Write unit tests (AC: #4)

## Dev Agent Record

### Agent Model Used

claude-opus-4-7

### Debug Log References

### Completion Notes List

### File List

### Completion Notes List

- `PreAuditMarker` component: dashed-border muted treatment (gray-400/300 light, gray-500/600 dark), `aria-label` via i18n, `data-testid="provenance-pre-audit-marker"`
- `MergeFieldComparison` updated: `showPreAuditMarker = provenance !== undefined && !fieldProvenance` — distinguishes "not yet loaded" (undefined) from "fetched, no entry" (defined + missing)
- i18n keys: `provenance.preAuditMarker.label` and `.ariaLabel` in en/fr + i18n-setup.ts
- 7 new tests (3 PreAuditMarker, 4 MergeFieldComparison integration covering all 4 cases)
- Full suite: 604 files, 12,223 tests, 0 failures

### File List

- `src/renderer/src/components/ContactIntelligence/components/PreAuditMarker.tsx` (new)
- `tests/unit/renderer/components/PreAuditMarker.test.tsx` (new)
- `tests/unit/renderer/components/MergeFieldComparisonProvenance.test.tsx` (new)
- `src/renderer/src/components/ContactIntelligence/components/MergeFieldComparison.tsx` (modified)
- `src/renderer/src/i18n/locales/en.json` (modified)
- `src/renderer/src/i18n/locales/fr.json` (modified)
- `tests/setup/i18n-setup.ts` (modified)

## Change Log

- 2026-05-16: Implemented Story 39.3 — PreAuditMarker component, MergeFieldComparison else-case integration, i18n keys, 7 unit tests.
