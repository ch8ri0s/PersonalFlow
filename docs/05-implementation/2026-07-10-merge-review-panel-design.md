# Merge-Review Panel — Reasons & Star-Picks — Design (Story 52.6)

**Status:** Proposed (design gate). Frontend + thin pin IPC. Reuses existing DuplicateManagement + the 52.2/52.5 backends.

## Grounding-driven scope (most backend already exists)
- `duplicate:get-group` → `getGroupDetails` already returns `members[].field_scores` (the 52.3 per-field breakdown) + both entities hydrated; `comparisonUtils.buildFieldComparisons` already reads it. → **No new read channel.**
- Confirm→`keep_together` already fires via `merge:execute` (52.2 `tapMergeEntities`); dismiss→`keep_separate` via `duplicate:dismiss` (52.2 `recordKeepSeparateForGroup`). `ManualMergeDialog` already wires both. → **No new rule-writing.**
- **Only new backend:** a pin IPC surface over 52.5's `FieldPinRepository` (repo exists, no service/handler/IPC yet).

## Channel contract (fixed — both phases build to this)
- `duplicate:pin-field` — payload `{ entity_id: string; field: string; value: <json> }` → pins a field. Returns `{ success }`.
- `duplicate:unpin-field` — payload `{ entity_id: string; field: string }` → unpins. Returns `{ success }`.
Both snake_case payloads (preload transforms). Added to `duplicateHandlers.ts` + `src/main/preload/duplicate.ts` (`duplicateAPI`) + `duplicateOperations.ts`/`DuplicateDirectOperations` + `clients.ts`.

## Backend phase (personalflow-backend)
1. A pin service method (extend `DuplicateReviewService` or a small `FieldPinService`) wrapping `FieldPinRepository.pin(entityId, field, value)` / `unpin(entityId, field)`; wire the repo in the composition roots + handler `services`.
2. Register `duplicate:pin-field` + `duplicate:unpin-field` in `duplicateHandlers.ts` (thin, `factory.register`).
3. Preload `duplicate.ts`: `pinField: ({entityId, field, value}) => invoke('duplicate:pin-field', { entity_id: entityId, field, value })`, `unpinField` likewise.
4. Contract tests: `duplicateHandlers.test.ts` — bump `toHaveBeenCalledTimes(9)` → 11 and add 2 per-channel `it()` blocks (mirror existing). `ipc-channels.contract.test.ts` auto-passes (channel present in both preload + handler). Pin service unit test.

## Frontend phase (personalflow-frontend)
Build an **embeddable** `MergeReviewPanel` (props `{ group, onConfirm, onDismiss }`) under `components/DuplicateManagement/`, composing/extending `SideBySideComparisonView` pieces (reuse `EntityCardsSection`, `ComparisonTable`/`FieldComparisonRow`, `ComparisonActions`):
1. **"Why flagged" breakdown (AC1/AC2):** a section rendering, per compared field: both records' values (from the two members / source-record hydration) + agreement conveyed by **icon + text** (e.g. ✓ "matches" / ✗ "differs" / "—" missing) derived from `field_scores[field]` (≥0.5 agree, else differs/missing) + the field's match strength (the `field_scores` number) + the pair total/band from the group's `confidence_score`/`match_type`. **Never color alone** (pair every color with icon+text). Reuse `DiffHighlighter`/`DiffBadge` for the indicator.
2. **Star-pick (AC3):** on multi-value fields (emails, phones, tags), an icon-only star button per value to pick the primary (`aria-label` i18n key, keyboard-operable, `aria-pressed`). Stable-id React keys (record id / field / value id — never index).
3. **Confirm (AC4):** on confirm → `onMerge`/`mergeDirectClient.execute(...)` (writes keep_together) THEN for each starred field `duplicateDirectClient.pinField({ entityId: survivorId, field, value })`. Check `result.success`.
4. **Dismiss (AC5):** `duplicateDirectClient.dismiss(group.id)` (writes keep_separate).
5. **a11y (AC6):** `DialogDescription` (sr-only ok) on any modal; focus trap; Escape close; visible focus; semantic lists; `aria-current`/`aria-expanded` where relevant.
6. **i18n (AC6):** ALL strings via `useTranslation()` (`duplicates.*` namespace). Add keys to `src/renderer/src/i18n/locales/en.json` + `fr.json` AND `tests/setup/i18n-setup.ts` (test fixture).
7. **Tests (AC5.1-5.3):** happy-dom component tests (mirror `SideBySideComparisonView.test.tsx`): breakdown renders both values + agreement icon+text; star toggles (`fireEvent.change`/`click`, NOT `userEvent.type`); confirm calls merge + pinField; dismiss calls dismiss; star button has `aria-label`; keyboard path.

## Decisions (Open Qs)
- Star-pick → **52.5 field pin** (durable always-wins), not `isPrimary` display order.
- **Pairwise only** (matches 52.2 pairwise model); N-way (`NWayMergeView`) out of scope.
- No unified Review Inbox exists → panel is standalone/embeddable (drops into `DuplicateListView`/`BatchReviewQueue`/`ManualMergeDialog` or a future inbox).

## Out of scope
- ❌ No re-scoring / survivorship / rule-storage (consumes 52.2/52.3/52.5). ❌ No Review Inbox shell. ❌ No persisted rich log-odds breakdown (uses `field_scores` 0-1 + both values; persisting 52.3's full signed-weight `fieldBreakdown` is a follow-up).
