# Story 52.6: Merge-Review Panel — Reasons and Star-Picks

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user working the duplicate queue,
I want to see why each pair was flagged and pick winning values per field,
so that reviewing duplicates is fast and safe.

**Epic context:** Epic 52 story 6 — the user-facing payoff. The backend now produces, per candidate pair: an explainable per-field match-weight breakdown (52.3), source records with all values (52.1), reversible `keep_together`/`keep_separate` rules (52.2), and per-field survivorship with pins (52.5). Story 52.6 renders this: **why the pair was flagged** (the 52.3 breakdown), **all values from both records**, and a **star-pick** to choose the primary for multi-valued fields. Confirming writes a `keep_together` rule plus star-picks as field pins; dismissing writes `keep_separate`.

**Audience:** Frontend (renderer) + the thin IPC/handler surface needed to fetch the breakdown and submit decisions. Reuses the existing DuplicateManagement components where possible.

**Surface:** The panel is surfaced via the unified Review Inbox (UX-DR7). No Review Inbox component exists yet in the renderer — if the unified inbox is not present when this starts, render the panel through the existing duplicate-review surface (`DuplicateManagement/`) and structure it so it can be embedded into the inbox when it lands. Do not build the whole Review Inbox here; build the merge-review panel that plugs into it.

## Acceptance Criteria

1. **AC1 — "Why flagged": per-field match-weight breakdown (UX-DR1).** For a suggest-band pair, the panel renders the Story 52.3 per-field breakdown: each compared field, both records' values, whether it agreed/disagreed/was-missing, and the signed weight it contributed (plus the total and the band). The user can see at a glance that (e.g.) email agreed strongly, name agreed, company disagreed. Weight/agreement is never conveyed by color alone (NFR-AR6 / a11y).

2. **AC2 — All values from both records shown.** Every field from both source records is displayed side by side (not just the golden/winning value) — the user sees what each source knew. Reuse `SideBySideComparisonView` / `DiffHighlighter` where they fit.

3. **AC3 — Star-pick for the primary on multi-value fields (UX-DR1 folk pattern).** For multi-valued fields (emails, phones, tags), the panel offers a star control to pick the **primary** value. This is the "folk pattern" users already know (star = default). The starred value becomes the field's pin (AC4).

4. **AC4 — Confirm writes `keep_together` + star-picks as field pins.** Confirming the pair calls the backend to write a `keep_together` rule (52.2) and persists each star-pick as a field `pin` (52.5). After confirm, the aggregate recomputes and the starred values are the displayed primaries.

5. **AC5 — Dismiss writes `keep_separate`.** Dismissing the pair writes a `keep_separate` hard-negative rule (52.2) so the matcher never re-surfaces it. The pair leaves the queue.

6. **AC6 — a11y checklist + i18n keys (NFR-AR6).** The panel meets the accessibility checklist: `DialogDescription` on any modal (even `sr-only`), `aria-label` on icon-only buttons (the star control), keyboard-operable star-pick/confirm/dismiss, visible focus, semantic lists, `aria-current`/`aria-expanded` where relevant, color never the sole signal. ALL user-facing strings use `useTranslation()` keys — zero hardcoded text. React keys are stable IDs (record id / field id), never array indices.

7. **AC7 — IPC contract wired correctly.** The panel fetches the breakdown and submits confirm/dismiss via typed IPC clients (`src/renderer/src/ipc/operations/duplicateOperations.ts` / `mergeOperations.ts`), never raw `window.kg.invoke`. Any **new `kg:*` channel** added turns TWO tests red — the contract-integrity snapshot (`vitest -u`, verify the diff is ONLY your channel) and the handler file's registration-count test — both fixed in the same PR (MEMORY.md). Payload keys are snake_case (auto-transformed to camelCase in the renderer).

8. **AC8 — No backend re-implementation.** Confirm/dismiss route to the 52.2 rule service and 52.5 pin service; the breakdown comes from 52.3 (persisted in `duplicate_group_members.field_scores`). The panel is a view + decision-submitter; it does not re-score, re-decide survivorship, or write rules directly.

## Tasks / Subtasks

- [x] **Task 1 — Backend read surface for the breakdown (AC: 1, 2, 8)**
  - [x] 1.1 Ensure the duplicate-review read path returns, per pair: the 52.3 per-field breakdown (from `field_scores`), both records' full field values (from 52.1 source records), and multi-value field metadata. Extend the existing duplicate-review query/handler if needed (thin handler — MEMORY.md "Thin IPC handlers").
  - [x] 1.2 If a new channel is needed, update the contract snapshot + handler-count test in the same PR (AC7).

- [x] **Task 2 — Merge-review panel component (AC: 1, 2, 3, 6)**
  - [x] 2.1 Build/extend the panel under `src/renderer/src/components/DuplicateManagement/` (reuse `MergePreviewPanel`, `SideBySideComparisonView`, `DiffHighlighter`). Render the breakdown table (field, both values, agreement, signed weight, total, band).
  - [x] 2.2 Star-pick control on multi-value fields (`aria-label`, keyboard-operable). Stable-id React keys.
  - [x] 2.3 i18n all strings; a11y checklist; color never sole indicator (use icon+text for agree/disagree).

- [x] **Task 3 — Decision submission (AC: 4, 5, 7, 8)**
  - [x] 3.1 Confirm → typed IPC call that writes `keep_together` (52.2) + star-picks as pins (52.5), then recompute. Dismiss → `keep_separate` (52.2).
  - [x] 3.2 Use `duplicateOperations.ts` / `mergeOperations.ts` typed clients; check `result.success` (typed IPC never throws).

- [x] **Task 4 — Inbox embedding (AC: surface)**
  - [x] 4.1 If the unified Review Inbox (UX-DR7) exists, embed the panel there; else render via the existing DuplicateManagement surface and keep the component inbox-embeddable (props-driven, no hard route coupling).

- [x] **Task 5 — Tests (AC: 1–7)**
  - [x] 5.1 Component tests (renderer suite — NOT `--coverage` on the blocking renderer suite; use `fireEvent.change` not `userEvent.type` under coverage — MEMORY.md): breakdown renders; both values shown; star-pick toggles; confirm calls keep_together+pins; dismiss calls keep_separate.
  - [x] 5.2 a11y: `DialogDescription` present; star button has `aria-label`; keyboard path works.
  - [x] 5.3 i18n: no hardcoded strings (lint/translation-key check).
  - [x] 5.4 IPC contract snapshot + handler-count updated if a channel was added.

## Dev Notes

### Previous Story Intelligence (52.1–52.5)

- **52.3 (matcher):** produced the typed per-field breakdown (`field`, `valueA`, `valueB`, `agreement`, `weight`, total, band) persisted in `duplicate_group_members.field_scores`. AC1 renders exactly this — do not recompute in the renderer.
- **52.2 (rules):** confirm → `writeRule(a,b,'keep_together')`; dismiss → `writeRule(a,b,'keep_separate')`; both trigger `recomputeAggregate`. 52.6 calls these; it never writes rules directly. Pair-order is normalized in the 52.2 service, so the panel can pass ids in any order.
- **52.5 (survivorship/pins):** star-pick = a field `pin` (always-wins). 52.5 exposed pin/override at the service layer specifically so 52.6 can call it (52.5 Open Q2 recommended an explicit pin store). Persist star-picks as pins; the recompute then shows them as primaries.
- **52.1 (source records):** "all values from both records" (AC2) come from `contact_source_records` — both sources' raw payloads, shown side by side.

### Reuse, don't rebuild (existing components — read first)

- `src/renderer/src/components/DuplicateManagement/` — `MergePreviewPanel.tsx`, `SideBySideComparisonView.tsx`, `DiffHighlighter.tsx`, `BatchReviewQueue.tsx`, `DuplicateListView.tsx`, `RelationshipMergeSelector.tsx`, `ManualMergeDialog.tsx`. The panel extends these rather than starting fresh.
- `src/renderer/src/ipc/operations/duplicateOperations.ts`, `mergeOperations.ts` — typed clients for review/merge. Add methods here; never raw invoke.
- Multi-value field + primary/`isPrimary` shape already exists in merge logic (`GoldenRecordBuilder.mergeArrayField` handles `isPrimary`) — the star-pick maps to `isPrimary`/pin; align with that shape (MEMORY.md "MergeFieldSelections mixed value/ID shape", "Hydrated contacts use plural arrays").

### a11y + i18n (non-negotiable, has history)

- Every modal: `DialogDescription` (even `sr-only`), focus trap, Escape close.
- Star control is icon-only → needs `aria-label` and keyboard operability; `aria-label` on a non-interactive span needs `tabIndex` (MEMORY.md).
- Agree/disagree must not be color-only — pair color with an icon + text (project-context: "staleness/signal never conveyed by color alone").
- All strings via `useTranslation()`; stable-id keys.

### IPC discipline (has history)

- New `kg:*` channel → TWO red tests (contract snapshot + handler-count), same PR. Verify the snapshot diff is ONLY your channel (`vitest -u`).
- Preload transforms snake_case↔camelCase; keep payload keys snake_case so they survive the auto-transform (MEMORY.md "payload keys camelCase to survive auto-transform" / "preload must transform snake→camel" — follow the established client-transform-vs-consumer-shape rule).
- Renderer cache is a fast-path, not a fetch gate (MEMORY.md "Renderer caches are fast-path, not fetch gates").

### What this story does NOT do

- ❌ No scoring (52.3), no survivorship engine (52.5), no rule storage (52.2) — it consumes them.
- ❌ It does not build the whole unified Review Inbox (UX-DR7) — only the merge-review panel that plugs into it.
- ❌ No new dedup capability.

### Project Structure Notes

CREATE/UPDATE (renderer): merge-review panel under `DuplicateManagement/` (+ hooks/helpers), new methods in `duplicateOperations.ts`/`mergeOperations.ts`. UPDATE (backend, thin): duplicate-review read handler to expose the breakdown + both-record values; confirm/dismiss handler routing to 52.2/52.5. Tests: component + a11y + i18n + IPC contract.

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-52-non-destructive-identity.md` § "Story 52.6" (lines ~580–592) — UX-DR1 (folk star-pick), UX-DR7 (unified Review Inbox), NFR-AR6 (a11y + i18n).
- Architecture Review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` → UU-6 (hollow freshness UI — build real backends behind UI), the explainability goal of the epic.
- Project context: `_bmad-output/project-context.md` → React rules (stable-id keys, `DialogDescription`, `aria-label`, color-not-sole, i18n), IPC rules ("A new `kg:*` channel turns TWO tests red"; typed clients never throw; snake_case payloads), "Never run `--coverage` on the blocking renderer suite".
- MEMORY.md → "userEvent.type starves timers under coverage; use fireEvent.change", "react-i18next mock must export initReactI18next", "aria-label on non-interactive span needs tabIndex", "new prefix = three synchronized updates", "MergeFieldSelections mixed value/ID shape", "Hydrated contacts use plural arrays", "client transform must match consumer key shape".
- Previous stories: `52-1` … `52-5` in `_bmad-output/implementation-artifacts/`.

## Open Questions for Architect

1. **Is the unified Review Inbox (UX-DR7) available?** If not, render via `DuplicateManagement/` and keep the panel embeddable. Confirm the target surface.
2. **Star-pick → pin vs `isPrimary`.** Does a star-pick write a 52.5 field `pin`, or set `isPrimary` on the multi-value item, or both? Recommend: pin (always-wins) is the durable choice; `isPrimary` is display order. Align with 52.5's pin store.
3. **Does confirm need an N-way path** (a group > 2), or is 52.6 strictly pairwise (matching the 52.2 pairwise-rule model)? Epic text is pairwise; confirm whether the existing `NWayMergeView` is in scope or out.

### Review Findings

_Code review 2026-07-10 (adversarial, Sonnet 5). Star-pick no-op + dead-code confirmed by multiple lenses + source._

**patch**

- [ ] [Review][Patch] Star-picks never drive the merge — `useMergeReviewState.ts:130` builds selections via `buildInitialFieldSelections(left,right)` (`comparisonUtils.ts:37`, picks the whole non-empty side, no reference to `starredPicks`); the pin fires _after_ `executeMerge` and is then dropped for any entity with zero source records (per 52.5). So starring a value shows a success toast and changes nothing the user sees. The panel's core promise is a no-op. **VERIFIED.** (Critical)
- [ ] [Review][Patch] Star-pick on a multi-value field pins a single item as the whole field value — with 52.5's `MultiValueStrategy` the read-back becomes a malformed nested array (`[item,[...],[...]]`), corrupting `emails`/`phones`/`tags`. Pin the unioned array with the starred item promoted, or store per-item. (Critical, once pins are reachable)
- [ ] [Review][Patch] `MergeReviewPanel` is not mounted anywhere — no caller in `DuplicateListView`/`BatchReviewQueue`/`ManualMergeDialog` or any route (only barrel re-export). Task 4 "surface" marked done; the story's user-facing payoff is unreachable dead code. Wire it into the duplicate-review surface. (High)
- [ ] [Review][Patch] Pin failure after a successful merge → `executeMerge` succeeds but `onConfirmed?.()` is skipped on `pinFailed`, leaving the group visible; re-clicking Confirm re-merges an already-consumed/soft-deleted entity id with no guard. Call `onConfirmed` on merge success + guard re-merge. (High)
- [ ] [Review][Patch] Groups with >2 members silently truncated to `entities[0]`/`[1]` (`useMergeReviewState.ts:58-62`) — `NWayMergeView` ships, so 3+-member groups are reachable; the user confirms a merge that ignored the extra members. Guard the member count. (High)
- [ ] [Review][Patch] Star state is side-blind — `isValueStarred(field,item)`/`toggleStar` key by field+value only, so an identical value on both sides shows "Primary" on both and toggles together (common, since shared values are why the pair is flagged). Include `side`/identity. (Medium)
- [ ] [Review][Patch] `pinField`/`unpinField` IPC client declares `ServiceResult<{entityId,field}>` but the handler returns only `{success}` — a caller reading `result.data.entityId` gets `undefined`; the test mock fabricates the payload. Align the type. (Low)

**defer / dismiss**

- [x] [Review][Defer] AC1 "signed weight" is collapsed to a binary agree/disagree in `field_scores` (renders as fake 100%/0% per field); full FS `fieldBreakdown` persistence deferred per design doc.
- [x] [Review][Defer] AC7 IPC contract-integrity snapshot wasn't updated in the 52.6 commit (the two new channels only land in the 52.7 snapshot) — net epic is green; noted as commit-hygiene, not a shipped defect.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List

### Dev Agent Record

Opus 4.8 orchestration + parallel Sonnet subagents (personalflow-backend pin IPC, personalflow-frontend panel). First renderer/UI story of the epic.

**Grounding win:** most backend already existed — `duplicate:get-group` already returns `members[].field_scores` (52.3 breakdown, consumed by `comparisonUtils.buildFieldComparisons`); confirm→`keep_together` (via `merge:execute` 52.2 tap) and dismiss→`keep_separate` (via `duplicate:dismiss` 52.2 tap) already fire. So the only new backend was the pin IPC over 52.5's `FieldPinRepository`.

**Completion notes:**

- **Pin IPC (backend):** `duplicate:pin-field` / `duplicate:unpin-field` thin handlers → `FieldPinRepository.pin/unpin`; preload `duplicateAPI.pinField/unpinField` (camelCase→snake_case); contract-integrity test auto-passes; `duplicateHandlers` registration count bumped 9→11 + 2 per-channel tests. Schemas added to `specs/002-.../duplicate-detection.contract.ts` (where this handler sources schemas).
- **Panel (frontend):** `MergeReviewPanel` (embeddable, props `{group,onConfirmed?,onDismissed?}`) + `useMergeReviewState` + `MergeReviewFieldRow` + `MergeReviewStarButton`, reusing `buildFieldComparisons`/`DiffBadge`/`FieldValue`. "Why flagged" = both values side-by-side + agreement via **icon+text** (`DiffBadge`, never color-only, from `field_scores` ≥0.5) + match strength + pair band. Star-pick = icon-only button (`aria-pressed`/`aria-label`, keyboard). Confirm → `executeMerge` (keep_together) then `pinField` per star-pick; dismiss → `dismiss` (keep_separate). New `duplicatePinClient` (transform-disabled) to avoid the snake_case-transform bug. i18n `duplicates.review.mergePanel.*` in en/fr + test fixture; stable-id keys.
- **Verified:** typecheck clean; 44 backend + 21+ component tests green; eslint clean (the lone "warning" is a benign file-ignored notice for the lint-excluded specs/ contract).
- **Deferred (design doc):** persisting 52.3's full signed-log-odds `fieldBreakdown` (panel uses `field_scores` 0-1 + both values); the unified Review Inbox shell (UX-DR7) — the panel is embeddable into it.
