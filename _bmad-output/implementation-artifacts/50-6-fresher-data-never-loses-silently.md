# Story 50.6: Fresher Data Never Loses Silently

Status: ready-for-dev

## Story

As a user whose LinkedIn data is newer than my stored record,
I want conflicts resolved explicitly instead of old data silently winning,
so that the product's freshness promise actually holds.

**Epic context:** Story 50.5 built the field-level reconciliation path — matched extension captures now flow through `computeProfileDiff` → `applyProfileDiff` with fill/conflict classification and provenance. Story 50.6 removes the **competing** stale-wins path that still lives in the generic dedup pipeline: `ContactCreationWorkflow.applyAutoMerge` does `updateEntity({ data: { ...ctx.contactData, ...bestMatchProperties } })` — existing properties spread **last**, so for any field the stored record already has, the incoming (fresher) value is silently discarded. For a freshness product, the merge default is literally inverted. This is arch-review UU-3 (and O-5, "one conflict-resolution contract"), the last stale-wins joint in the capture→reconcile loop. FR-AR8.

**Audience:** Backend / KG service layer. This is a **surgical, single-method** story — the opposite of 50.5's breadth. It touches `applyAutoMerge` (and its two callers `tryHashBasedDedup` / `trySimilarityDedup`) in `ContactCreationWorkflow.ts`, plus the contact-workflow test suite. No plugin change, no extension change, no new IPC channel.

**The keystone idea:** the spread order `{ ...incoming, ...existing }` is not a merge policy — it is an accident that makes old data win. Replace it with explicit per-field logic: an empty stored field takes the incoming value (a fill); a populated stored field that _conflicts_ with a populated incoming value is NEVER silently overwritten **and** NEVER silently kept — it is surfaced for review, exactly as a genuine conflict should be. "Fresher data never loses silently" = no field change is ever dropped without either being applied (fill) or made visible (conflict → review).

## Acceptance Criteria

1. **AC1 — The stale-wins spread is gone.** `applyAutoMerge` no longer computes the merge payload as `{ ...ctx.contactData, ...bestMatchProperties }` (the `ContactCreationWorkflow.ts:469` spread where existing wins by order). The blind spread is removed or inverted behind explicit per-field logic. (FR-AR8, UU-3)

2. **AC2 — Fills apply automatically.** When the stored contact has an empty/absent value for a field and the incoming capture has a populated value, the incoming value is applied (empty → populated is a fill, never a conflict). This preserves the one behavior the old spread accidentally got right — additive fills — which the existing "should auto-merge with existing contact" test relies on (adds `company` to a contact that had none).

3. **AC3 — Conflicts are never silently dropped.** When BOTH the stored value and the incoming value are populated and they differ (a genuine conflict), the incoming value is NOT silently discarded (the old bug) AND NOT silently auto-overwritten. It is surfaced for review — either queued to the unified Review Inbox (`AISuggestionRepository`) OR the auto-merge is demoted so the pair stays in `result.duplicates_found` + `warnings` for the existing duplicate-review surface. Decide per the recommended design in Dev Notes / Open Question 1. No field change is dropped without a trace.

4. **AC4 — Never-delete rule holds.** A populated stored value is never emptied because the incoming capture read null/empty for that field. An empty incoming field produces no change, no conflict, no review entry — identical to the never-delete rule Stories 50.3/50.5 enforce structurally in `computeProfileDiff`. (Shared epic invariant.)

5. **AC5 — Compare semantics match the diff engine.** Field comparison is case-insensitive and trimmed, mirroring `computeProfileDiff` (`linkedinTabDiff.ts`), so 50.6's "is this a conflict?" verdict agrees with what 50.5's engine and 50.4's preview would say for the same pair. Trailing-whitespace / casing differences are NOT treated as conflicts.

6. **AC6 — Both auto-merge entry points are fixed.** `applyAutoMerge` is called from `tryHashBasedDedup` (span `auto_merge_hash`) and `trySimilarityDedup` (span `auto_merge`). Both go through the corrected logic — there is no second copy of the merge rule, and neither branch retains the stale-wins spread. Opik span/trace names and the `was_merged` result contract are preserved.

7. **AC7 — Regression test proves fresh wins (the epic's named test).** A test asserts: incoming **newer/different** populated value + existing **older** populated value ⇒ the incoming value is applied OR queued for review — **never silently dropped**. This is the exact test FR-AR8 names. It must FAIL against the current spread and PASS after the change. Include the fill case (AC2) and the never-delete case (AC4) alongside it.

8. **AC8 — No regression, atomic, verify gate.** The existing `ContactWorkflowService` auto-merge tests still pass (fills still work; `was_merged` still set; merged contact keeps the original id). The merge still runs inside the workflow's existing `withTransaction` (no new transaction seam, no half-applied merge). `npm run typecheck`, `npm run lint`, and the contact-workflow test suite pass. (FR-AR8 verify clause.)

## Tasks / Subtasks

- [ ] **Task 1 — Read the two callers and the shared merge before touching anything** (AC: 1, 6)
  - [ ] 1.1 Read `applyAutoMerge` (`ContactCreationWorkflow.ts:458-481`) and both call sites: `tryHashBasedDedup` (`:369-377`, passes `matchedEntities[0]` + its `properties`, span `auto_merge_hash`) and `trySimilarityDedup` (`:435-447`, passes the highest-similarity `bestMatch.entity` + its `properties`, span `auto_merge`). The merge rule lives ONLY in `applyAutoMerge`; fix it there so both callers inherit the fix (AC6).
  - [ ] 1.2 Confirm the merge writes via `this.entityService.updateEntity({ id, data, userId })` and that `data` is what determines stored values. `bestMatchProperties` is the stored entity's `properties`; `ctx.contactData` is the incoming capture. The spread at `:469` puts `bestMatchProperties` last → stored wins → the bug.
  - [ ] 1.3 Note the result contract callers depend on: `mergeResult.data` truthy ⇒ set `ctx.result.contact`, `ctx.result.was_merged = true`, end trace, return `ctx.result`; falsy ⇒ return `null` (caller falls back to create). Preserve this exactly (AC6/AC8).

- [ ] **Task 2 — Replace the spread with an explicit per-field reconcile** (AC: 1, 2, 4, 5)
  - [ ] 2.1 Build the merge payload with a pure helper (e.g. `reconcileMergeFields(stored, incoming)`) that walks the incoming fields and classifies each: incoming empty ⇒ skip (never-delete, AC4); stored empty/absent + incoming populated ⇒ FILL, take incoming (AC2); both populated and equal (case-insensitive + trimmed, AC5) ⇒ no-op; both populated and differ ⇒ CONFLICT (AC3, Task 3). The resulting payload applies only the fills (plus untouched stored fields), so `updateEntity` never overwrites a conflicting field with either the stale OR the fresh value blindly.
  - [ ] 2.2 Keep the helper pure and independently testable (no `this`, no DB) — mirror 50.5's classifier-as-pure-function precedent so the conflict/fill verdict is unit-tested in isolation. Consider whether the trimmed/case-insensitive compare can reuse the same normalization primitive `computeProfileDiff` uses (AC5) rather than a second copy — if a shared helper is cheap to reach without crossing the plugin boundary, prefer it; otherwise a small local `sameValue()` matching its semantics is acceptable (document the choice).
  - [ ] 2.3 Scalar fields only for the conflict/fill split. Nested/relational shapes on `contactData` (`emails`, `phones`, arrays) already have additive semantics elsewhere — do NOT change their handling in this story; scope the reconcile to the scalar properties the old spread flattened. Document which keys are in scope (see Open Question 2).

- [ ] **Task 3 — Route conflicts so they are never dropped** (AC: 3)
  - [ ] 3.1 Implement the recommended path (Dev Notes → "Conflict routing"): when the reconcile finds ≥1 conflicting field, do NOT auto-apply those fields; keep the matched pair in `ctx.result.duplicates_found` and push a warning naming the conflicting fields, so the pair is resolved through the EXISTING duplicate-review surface rather than silently merged. Fills still apply. This needs no new dependency on `AISuggestionRepository` (which `ContactCreationWorkflow` does not currently inject — see constructor `:71-80`).
  - [ ] 3.2 IF the architect instead chooses the Review-Inbox path (Open Question 1), wire an injected review-queue callback the same way `dedupeKeyService`/`duplicateDetectionService` are optional constructor deps (`:68-69`, `:78-79`) — a suggestion carrying `{ entity_id, field, prior_value, new_value, source, timestamp }`, idempotent on (contact, field, new_value), mirroring 50.5 Task 2.3. Do NOT direct-import `AISuggestionRepository` into the workflow if it breaks the existing DI shape; add it to `ContactCreationWorkflowServices`.
  - [ ] 3.3 Whichever path: the conflict must leave a visible trace (warning + retained duplicate, or review entry). AC3 forbids a silent drop in either direction.

- [ ] **Task 4 — Regression + unit tests** (AC: 2, 3, 4, 7)
  - [ ] 4.1 In `tests/unit/services/kg/workflows/ContactWorkflowService.test.ts` (the existing auto-merge suite, `should auto-merge with existing contact` at `:946`), ADD the FR-AR8 regression test: seed a contact with a populated field (e.g. `company: 'OldCo'`), auto-merge a capture with a DIFFERENT populated value (`company: 'NewCo'`), assert the incoming value is applied OR the pair is surfaced for review — and assert it is NOT silently dropped (stored still `OldCo` with no warning/review entry ⇒ FAIL). This test must fail on the current spread.
  - [ ] 4.2 Fill test (AC2): existing behavior — merge a capture adding a field the stored contact lacks ⇒ field applied, `was_merged` true, id unchanged. Confirm the existing `:946` test still passes unchanged (do not weaken it).
  - [ ] 4.3 Never-delete test (AC4): stored `company: 'Acme'`, incoming `company: ''`/absent ⇒ stored stays `Acme`, no conflict, no review entry.
  - [ ] 4.4 Compare-semantics test (AC5): stored `company: 'Acme'`, incoming `company: ' acme '` ⇒ treated as equal, no conflict.
  - [ ] 4.5 Pure-helper unit tests for `reconcileMergeFields`: fill / conflict / equal / never-delete verdicts, DI-free.

- [ ] **Task 5 — Verify gate** (AC: 8)
  - [ ] 5.1 `npm run typecheck && npm run lint` (`--max-warnings=0`).
  - [ ] 5.2 `npx vitest run tests/unit/services/kg/workflows/ContactWorkflowService.test.ts` + any integration contact-workflow suites that assert merge behavior (`tests/integration/contact/StreamlinedContactWorkflow.complete.test.ts`, `tests/integration/linkedinApi.integration.test.ts`) green.

## Dev Notes

### The exact bug (read the code, not the prose)

`ContactCreationWorkflow.applyAutoMerge` (`:458-481`):

```ts
const mergeResult = await this.entityService.updateEntity({
  id: bestMatchEntity.id,
  data: { ...ctx.contactData, ...bestMatchProperties }, // :469 — stored spread LAST ⇒ stored wins
  userId: ctx.userId,
});
```

`bestMatchProperties` is the **stored** entity's `properties`; `ctx.contactData` is the **incoming** capture. Because `bestMatchProperties` spreads last, every field the stored record already has clobbers the incoming (fresher) value. For a field the stored record lacks, the incoming value survives — which is why the additive-fill test passes and the bug stayed invisible. The break only shows on a _conflict_ (both sides populated, different). That is precisely the case a freshness product must not get wrong.

### This is UU-3 / FR-AR8 — and it is deliberately narrow

Arch review UU-3: _"Even if auto-merge were enabled, stale data would beat fresh data … the merge default is inverted."_ The epic AC is explicit about the allowed outcomes: _"the stale-wins spread is removed or inverted behind explicit per-field logic — auto-merge either routes through diff/apply or is deleted."_ You do NOT have to route this generic dedup path through 50.5's LinkedIn engine (that engine wants a `LinkedInProfileFieldRead` + `CurrentEmployment`; `applyAutoMerge` gets a generic `Entity` + `contactData`). The sanctioned, lower-risk fix is **invert behind explicit per-field logic** (fills apply, conflicts surface). Keep 50.5's engine and 50.6's fix as separate implementations of the _same policy_ — that consistency is the point of O-5, not literal code sharing across the plugin boundary.

### Conflict routing — recommended design

`ContactCreationWorkflow`'s constructor (`:71-80`) injects `entityService`, `searchService`, `transactionManager`, `validationService`, `contactRelationService`, and the optional `opikService` / `dedupeKeyService` / `duplicateDetectionService`. It does **not** inject `AISuggestionRepository`. The lowest-risk conflict route therefore reuses the surface that already exists for the `autoMerge === false` case: when a conflict is detected, **demote the auto-merge** — apply only the fills (or skip the merge entirely), keep the matched entity in `ctx.result.duplicates_found`, and push a warning naming the conflicting field(s). The pair then flows to the existing duplicate-review UI instead of being silently merged. This satisfies AC3 ("never silently dropped") with zero new dependencies and matches project-context's rule _"same-source pairs go to review."_ If the architect prefers a first-class Review-Inbox entry (richer, but needs a new injected dep), that is Open Question 1 — implement via an added optional service in `ContactCreationWorkflowServices`, never a direct `AISuggestionRepository` import that breaks the DI shape.

### Never-delete + compare semantics (stay consistent with 50.4/50.5)

- **Never-delete (AC4):** an empty incoming field is not a change — the same rule `pushRelationFieldDiff` encodes in the diff engine (empty `linkedin` read ⇒ not a diff). The reconcile helper must drop empty-incoming fields BEFORE classifying, so they never become a conflict or a review entry.
- **Compare (AC5):** case-insensitive + trimmed, matching `computeProfileDiff`. `'Acme' === ' acme '` after normalization ⇒ no conflict. This keeps 50.6's verdict aligned with 50.4's preview and 50.5's apply so the user never sees three engines disagree about "did this field change."

### What this story does NOT do

- ❌ No change to 50.5's `computeProfileDiff` / `applyProfileDiff` / `reconcileCapture` — the LinkedIn engine path is done; 50.6 only removes the _competing_ stale-wins path.
- ❌ No extension / popup / bundle change (50.4), no dedupe-key or normalization change (50.1/50.2), no routing change in the import handler (50.3).
- ❌ No new `last_verified_at` / freshness surfacing (Epic 55) and no `valid_from`/`valid_to` writes (dead columns, Epic 56) — 50.6 is about _which value wins_, not _when it was verified_.
- ❌ No change to `emails`/`phones`/array add-semantics — scalar conflict/fill only (Open Question 2).
- ❌ No new IPC channel, no new migration.

### Naming conventions

- Stored/DB/property fields snake_case: `first_name`, `company`, `job_title`, `linkedin_url`, `prior_value`, `new_value`.
- TS helper/method names camelCase: `reconcileMergeFields`, `applyAutoMerge`, `sameValue`, `was_merged` (result field stays snake_case — it is part of the existing `ContactCreationResult` contract).

### Project Structure Notes

Files to UPDATE:

- `src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow.ts` — replace the `:469` spread in `applyAutoMerge` with the explicit per-field reconcile + conflict routing. Add the pure `reconcileMergeFields` helper (inline or a sibling module if it pushes the file over `max-lines` — follow the Phase 2.4b named-stage decomposition already in this file).
- `tests/unit/services/kg/workflows/ContactWorkflowService.test.ts` — add the FR-AR8 regression test + fill/never-delete/compare tests alongside the existing auto-merge suite (`:946`).

Files to CREATE (only if the helper is split out for `max-lines`):

- A small `reconcileMergeFields`-style module + its pure unit test under `tests/unit/`.

If Open Question 1 resolves to the Review-Inbox path:

- `src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow.types.ts` — add the optional review-queue service to `ContactCreationWorkflowServices`.

### References

- Epic: `_bmad-output/planning-artifacts/epics.md` § "Story 50.6" (line ~375), FR-AR8.
- Arch review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` § UU-3 (line 35, stale-wins spread at `ContactCreationWorkflow.ts:469`), § O-5 (line 93, "one conflict-resolution contract"), Appendix "Stale-wins merge" (`ContactCreationWorkflow.ts:458-481`, spread at `:469`).
- Project context: `_bmad-output/project-context.md` — "NEVER spread-merge contact data — `{...incoming, ...existing}` is the stale-data-wins bug (`ContactCreationWorkflow.ts:469`); reconcile per field or route through diff/apply"; "Every AI suggestion is user-confirmed (never auto-applied)"; "same-source pairs go to review"; "No wall-clock comparisons in sync decisions".
- Code under change: `src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow.ts` — `applyAutoMerge` (`:458-481`, spread `:469`), `tryHashBasedDedup` caller (`:369-377`), `trySimilarityDedup` caller (`:435-447`), constructor DI (`:71-80`).
- Diff-engine parity (compare + never-delete, do not import across plugin boundary — mirror semantics): `src/electron/services/linkedinTabDiff.ts` (`computeProfileDiff`).
- 50.5 (the engine path this story keeps separate but consistent): `_bmad-output/implementation-artifacts/50-5-matched-captures-reconcile-through-the-diff-apply-engine.md`.
- Tests: `tests/unit/services/kg/workflows/ContactWorkflowService.test.ts` (auto-merge suite `:946-979`), `tests/integration/contact/StreamlinedContactWorkflow.complete.test.ts`, `tests/integration/linkedinApi.integration.test.ts`.
- MEMORY.md → "Undo flips is_current, never recreate from snapshot", "valid_from is creation-time only; use updated_at", "Service facade update misroutes lifecycle fields", "Transaction-participating repos omit try/catch", "AISuggestionRepository.update() drops payload/confidence".

## Previous Story Intelligence (from Stories 50.1–50.5)

- **50.5 already built the correct field-level reconcile** (`computeProfileDiff` → classify fills vs. conflicts → `applyProfileDiff` with provenance, `works_at` rotation, atomic transaction) for the LinkedIn extension/embedded-tab path. 50.6 is the _cleanup twin_: remove the OLD stale-wins merge that still lives in the generic `ContactCreationWorkflow` dedup pipeline so there is one policy, not two competing ones. 50.5's scope note names this explicitly: _"50.5 builds the engine path; 50.6 removes the competing stale-wins path. Keep them separate."_
- **50.5's fill/conflict classifier is the pattern to echo** — a pure function over the incoming fields that returns FILL (stored empty ⇒ apply) vs. CONFLICT (stored populated, differs ⇒ review). 50.6 needs the same split over generic scalar properties. Same policy, independent implementation (the LinkedIn engine's input shape doesn't fit the generic path).
- **Never-delete is the shared epic invariant** — 50.3's update guard, 50.4's preview, and 50.5's `computeProfileDiff` all drop empty-incoming fields. 50.6 must too (AC4), so a capture that failed to read a field never blanks the stored value.
- **Compare semantics are already fixed at case-insensitive + trimmed** across 50.4/50.5. 50.6 reuses them (AC5) so the four surfaces (preview, diff, apply, generic merge) never disagree about whether a field changed.
- **`auto_merge` may be largely dormant on the LinkedIn path after 50.3** (the extension/import path now routes URL matches to update, not to this spread — arch review UU-2 noted the HTTP server never even set `auto_merge`). But `applyAutoMerge` is still reachable via the generic hash/similarity dedup for other callers, and a latent stale-wins default is a correctness landmine regardless of current callers — fix it at the source.

## Open Questions for Architect (resolve before merging the story PR)

1. **Conflict destination: demote-to-duplicate vs. Review-Inbox entry.** Recommended (zero new deps): on conflict, apply fills only and keep the matched pair in `duplicates_found` + a warning, routing it to the existing duplicate-review surface. Alternative (richer, needs a new optional injected service on `ContactCreationWorkflowServices`): write an `AISuggestionRepository` field-conflict suggestion `{ entity_id, field, prior_value, new_value, source, timestamp }`, idempotent on (contact, field, new_value), mirroring 50.5 Task 2.3. Which does the architect want for the generic dedup path?
2. **Scalar field scope.** Confirm the set of scalar keys the reconcile classifies (e.g. `first_name`, `last_name`, `job_title`, `company`, `headline`, `location`, `linkedin_url`) vs. keys explicitly left to their existing add-semantics (`emails`, `phones`, arrays). 50.6 should not change array-merge behavior — confirm the boundary.
3. **Delete vs. invert `auto_merge` entirely.** The epic AC permits deleting the auto-merge path outright ("auto-merge either routes through diff/apply or is deleted"). Given `auto_merge` may be dormant on the LinkedIn path post-50.3, is a full removal (with callers demoted to always-review) preferable to inverting it? Recommendation: invert (lower blast radius, keeps the additive-fill behavior other callers may rely on), delete only if the architect confirms no live caller depends on auto-apply.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
