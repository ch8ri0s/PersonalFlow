# Story 41.4: Manual-Resolve UI for Conflicting Fields

Status: ready-for-dev

## Story

As a PersonalFLOW user merging two contacts where `bio` or `notes` differ in ways the system can't auto-resolve,
I want to see both candidate values side-by-side and pick one (or edit a combined value),
so that no free-form text content is ever silently discarded during a merge.

## Acceptance Criteria

1. **[FR6/UX-DR1]** When `MergeResult.unresolvedFields` is non-empty, `MergeFieldComparison` renders each unresolved field with a side-by-side panel showing both candidate values, radio buttons to select which to keep, and an "Edit combined" affordance opening a `<textarea>` seeded with both values joined by `\n---\n`.

2. **[FR6]** When the user selects a candidate or submits an edited combined value and confirms the merge, the chosen value is written to the entity and a provenance row is upserted to `entity_field_provenance` with `source = 'manual'` and `set_at = Date.now()` (consistent with Story 39.1's `FieldProvenanceRepository`).

3. **[FR6]** The confirm button is disabled until all `unresolvedFields` are resolved; an inline message (via translation key) lists which fields still need resolution.

4. **[FR6]** When an observation is emitted for the merge (per Epic 40), each manually-resolved field's observation carries `source = 'manual'`.

5. **[FR6/UX-DR1]** Keyboard-accessible: Tab moves through unresolved fields, Space selects radio, screen reader announces selected radio.

6. **[FR6]** All user-facing strings use `useTranslation()` keys — no hardcoded literals.

7. **[NFR4]** Tests cover: rendering with 1 unresolved field, rendering with multiple, confirm disabled until all resolved, selecting candidate writes correct provenance row, editing combined writes `source = 'manual'`, keyboard navigation (aria attributes).

## Tasks / Subtasks

- [ ] Task 1: Extend `MergeFieldComparison` props and render the manual-resolve panel (AC: #1)
  - [ ] Add `unresolvedFields?: Array<{ field: string; candidates: FieldCandidate[] }>` to props
  - [ ] When a field is in `unresolvedFields`: render side-by-side panel with radio buttons and "Edit combined" button
  - [ ] "Edit combined" button opens a `<textarea>` seeded with `candidateA + '\n---\n' + candidateB`

- [ ] Task 2: Wire confirm-button gating (AC: #3)
  - [ ] Track resolution state per unresolved field in local state
  - [ ] `confirmButton.disabled = unresolvedFields.some(f => !resolvedMap[f.field])`
  - [ ] Show inline list of unresolved field names (via `t('merge.unresolvedFields.remaining', { fields: '...' })`)

- [ ] Task 3: Persist resolution via provenance (AC: #2, #4)
  - [ ] On confirm: for each resolved field, call `window.kg.provenance.upsert({ entityId, field, source: 'manual', setAt: Date.now() })` (if this IPC channel doesn't yet exist, stub it and note it for a follow-up)
  - [ ] If using the entity update path: include `source: 'manual'` so Epic 40's observation emitter can pick it up

- [ ] Task 4: Accessibility (AC: #5)
  - [ ] Radio inputs have `id`/`htmlFor` pairs
  - [ ] `aria-describedby` on the fieldset pointing to the field label
  - [ ] Focus order follows document order

- [ ] Task 5: i18n keys (AC: #6)
  - [ ] Add to `en.json` / `fr.json`:
    - `merge.manualResolve.selectCandidate`
    - `merge.manualResolve.editCombined`
    - `merge.manualResolve.confirmDisabled`
    - `merge.unresolvedFields.remaining`
  - [ ] Add to `tests/setup/i18n-setup.ts`

- [ ] Task 6: Unit tests (AC: #7)
  - [ ] Create `tests/unit/renderer/components/MergeFieldComparisonManualResolve.test.tsx`
  - [ ] Test all 6 scenarios from AC #7

## Dev Notes

### Architecture Constraints

- **Depends on Stories 39.1 and 41.2**: The `unresolvedFields` prop comes from `MergeResult` (Story 41.2). The provenance upsert uses `FieldProvenanceRepository` (Story 39.1). If either is not yet merged, stub the integration and mark a TODO.
- **`window.kg.provenance.getByEntity` exists (Story 39.2)** but there may not be a `upsert` IPC channel. Check `src/electron/handlers/migrated/provenanceHandlers.ts`. If absent, add it or note in the story as a blocker.
- **No new design tokens**: Use existing `--color-*` CSS vars.
- **MergeFieldComparison is in** `src/renderer/src/components/ContactIntelligence/components/MergeFieldComparison.tsx`.
- **`useTranslation()`** internally — do NOT thread `t` as a prop (unlike `SourceProvenanceBadge` and `PreAuditMarker` which used prop-threading for testability).

### i18n Key Additions

```json
"merge": {
  "manualResolve": {
    "selectCandidate": "Select which value to keep",
    "editCombined": "Edit combined value",
    "confirmDisabled": "Resolve all fields before confirming"
  },
  "unresolvedFields": {
    "remaining": "Still needs resolution: {{fields}}"
  }
}
```

### References

- Epic spec: `_bmad-output/planning-artifacts/epics/epic-41-field-strategy-registry.md`
- `MergeFieldComparison.tsx`: `src/renderer/src/components/ContactIntelligence/components/MergeFieldComparison.tsx`
- `FieldProvenanceRepository`: `src/repositories/FieldProvenanceRepository.ts` (Story 39.1)
- `provenanceHandlers.ts`: `src/electron/handlers/migrated/provenanceHandlers.ts` (Story 39.2)
- Story 41.2 (`unresolvedFields` in `MergeResult`): must be merged first
- Story 39.1 (provenance persistence): must be merged first

## Dev Agent Record

### Agent Model Used

claude-opus-4-7

### Debug Log References

### Completion Notes List

### File List
