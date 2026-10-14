# Story 50.6: Fresher Data Never Loses Silently

Status: done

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

- [x] **Task 1 — Read the two callers and the shared merge** (AC: 1, 6)
  - [x] 1.1 Confirmed the merge rule lives ONLY in `applyAutoMerge`; both callers (`tryHashBasedDedup` span `auto_merge_hash`, `trySimilarityDedup` span `auto_merge`) inherit the fix. Both callers already set `ctx.result.duplicates_found` BEFORE calling `applyAutoMerge` and nothing clears it — so "keep the pair for review" is free.
  - [x] 1.2 Confirmed the `:469` spread `{ ...ctx.contactData, ...bestMatchProperties }` puts stored last → stored wins.
  - [x] 1.3 Result contract preserved exactly: `mergeResult.data` truthy ⇒ set `contact`/`was_merged`/end-trace/return `ctx.result`; falsy ⇒ `null` (caller creates). `null` stays reserved ONLY for "updateEntity returned no data".

- [x] **Task 2 — Replace the spread with an explicit per-field reconcile** (AC: 1, 2, 4, 5)
  - [x] 2.1 New pure `reconcileMergeFields(stored, incoming) → {fills, conflicts}`. The `applyAutoMerge` payload is `data: { properties: fills }` — **key finding: `updateEntity` deep-merges (doesn't replace)**, so passing fills-only preserves untouched stored fields, never overwrites a conflict, and arrays/nulls never enter the payload.
  - [x] 2.2 Helper is pure/DI-free (11 unit tests). Compare = local `sameValue` (trim + `toLocaleLowerCase`) mirroring `equalsCI` in `linkedinTabDiff.ts` — a deliberate copy (this workflow is `src/services`, cannot import `src/electron`); documented in the helper.
  - [x] 2.3 **Open Q2 resolved:** type-guard driven — only string/number/boolean scalars are classified; arrays/objects (`emails`, `phones`, tags, …) skipped entirely (their add/merge semantics untouched). Metadata scalars (`source`, `company_id`, `profile_photo_url`, `company_logo_url`) are fill-only, never conflict.

- [x] **Task 3 — Route conflicts so they are never dropped** (AC: 3)
  - [x] 3.1 **Open Q1 resolved (demote-to-duplicate, zero new deps):** on a conflict the field is NOT applied (stored kept) and a warning naming the field + both values is pushed to `ctx.result.warnings`; the matched pair is already in `ctx.result.duplicates_found` → routes to the existing duplicate-review surface. Fills still apply. **Crux decision:** the merge still returns `ctx.result` with `was_merged=true` (NOT `null`) on conflict — returning `null` would make the orchestrator create a NEW duplicate entity, worse than the bug.
  - [x] 3.2 No `AISuggestionRepository` / no new DI — the demote path reuses the existing `duplicates_found`+`warnings` surface.
  - [x] 3.3 Every conflict leaves a visible trace (warning + retained duplicate). No silent drop in either direction.

- [x] **Task 4 — Regression + unit tests** (AC: 2, 3, 4, 7)
  - [x] 4.1 FR-AR8 regression added: seed `company:'OldCo'`, auto-merge `company:'NewCo'` → asserts a `conflict`/`company`/`NewCo` warning + `duplicates_found>0` + stored kept + 1 row. It asserts a warning the OLD spread never pushed → **fails on the pre-fix code**, passes after.
  - [x] 4.2 Existing `should auto-merge with existing contact` fill test passes UNCHANGED.
  - [x] 4.3 Never-delete test: stored `Acme` + incoming `''` ⇒ stays `Acme`, no conflict.
  - [x] 4.4 Compare test: stored `Acme` + incoming `'  acme  '` ⇒ equal, no conflict, casing not churned.
  - [x] 4.5 Mixed fill+conflict test (locks the crux) + 11 pure `reconcileMergeFields` unit tests (fill/conflict/equal/never-delete/arrays-skipped/FILL_ONLY/number+boolean/non-scalar-stored/trim).

- [x] **Task 5 — Verify gate** (AC: 8)
  - [x] 5.1 `npm run typecheck` exit 0; `npm run lint` exit 0 (`reconcileMergeFields` split into a `classifyField` helper to satisfy the cognitive-complexity limit; `ContactCreationWorkflow.ts` stays under `max-lines`).
  - [x] 5.2 71 tests green: `ContactWorkflowService.test.ts` (auto-merge suite incl. the new cases), `reconcileMergeFields.test.ts`, `StreamlinedContactWorkflow.complete.test.ts`, `linkedinApi.integration.test.ts`.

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

- Epic: `_bmad-output/planning-artifacts/epics/epic-50-linkedin-capture-updates-not-duplicates.md` § "Story 50.6" (line ~375), FR-AR8.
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

Orchestrated by claude-opus-4-8 (1M context). A **Fable** (claude-fable-5) agent did the investigation + wrote the implementation spec (validated all 3 open-question recommendations against the code and corrected the `updateEntity` merge-vs-replace assumption). The Sonnet implementer hit a mid-run API error before writing anything, so **Opus implemented directly from the Fable spec** and ran the verify gate.

### Debug Log References

- Fable spec's key correction: `EntityUpdateService.mergeEntityData` **deep-merges** (undefined skipped, null deletes, arrays replace, objects deep-merge, scalars overwrite) — it does NOT replace. So the fix passes **fills only** as `data: { properties: fills }`; untouched stored fields survive automatically, arrays never enter the payload, and null never enters it (empties are skipped) so nothing is deleted.
- Verify: `npm run typecheck` exit 0, `npm run lint` exit 0, 71 tests green. `reconcileMergeFields` initially tripped `sonarjs/cognitive-complexity` (17 > 15); split into a `classifyField` verdict helper + a trivial loop → clean.

### Completion Notes List

**The bug (UU-3 / FR-AR8):** `applyAutoMerge` computed `{ ...ctx.contactData, ...bestMatchProperties }` — the STORED props spread last, so stored (stale) data won every populated field and the fresher capture value was silently discarded. Fills survived by accident (which hid the bug); conflicts lost silently. For a freshness product the merge default was literally inverted.

**The fix (invert behind explicit per-field logic — Open Q3):** the spread is replaced by a pure `reconcileMergeFields(stored, incoming)` classifier: empty incoming ⇒ skip (never-delete, AC4); stored empty ⇒ FILL (apply, AC2); equal after trim+case-fold ⇒ skip (AC5); both populated & differ ⇒ CONFLICT (surface, never apply). Only the fills reach `updateEntity` (which deep-merges), so no field is overwritten with the stale OR the fresh value blindly.

**Conflict routing (Open Q1 — demote-to-duplicate, zero new deps):** on conflict, `applyAutoMerge` applies the fills, keeps `was_merged=true`, pushes a warning naming the field + both values to `ctx.result.warnings`, and leaves the matched pair in `ctx.result.duplicates_found` (already populated by both callers) → the existing duplicate-review surface. **It does NOT return `null` on conflict** — that would make the orchestrator create a new duplicate entity (worse than the bug) and break the `was_merged`/same-id contract. `null` stays reserved for "updateEntity returned no data". This satisfies AC3 ("never silently dropped, never silently overwritten") with no `AISuggestionRepository` dependency (which the workflow doesn't inject).

**Scope (Open Q2):** type-guard driven — only string/number/boolean scalars classify; arrays/objects (emails/phones/tags) are skipped so their existing add semantics are untouched; `source`/`company_id`/`profile_photo_url`/`company_logo_url` are fill-only (a changed CDN URL or provenance tag must not demote a legitimate merge). The `incoming` flattens `contactData.properties` to top level (matching `createContactEntity`) so nested capture scalars are reconciled too.

**Both entry points fixed (AC6):** the rule lives only in `applyAutoMerge`, so `tryHashBasedDedup` and `trySimilarityDedup` both inherit the fix; span names + the `was_merged` result contract are byte-preserved; callers untouched.

**Consistency with the epic:** 50.6 does NOT route through 50.5's LinkedIn `computeProfileDiff` engine (that engine needs a `LinkedInProfileFieldRead`/`CurrentEmployment`; this generic path has an `Entity`+`contactData`). Same policy (fill/conflict/never-delete, case-insensitive+trimmed), independent implementation across the layer boundary — which is the point of O-5. The `auto_merge` path is live-but-dormant (no production caller currently passes `auto_merge:true`), but a latent stale-wins default is a correctness landmine regardless, so it's fixed at the source.

**Flagged for architect sign-off (from the spec):** the `FILL_ONLY_KEYS` set and `sameValue`'s cross-type coercion (`1` vs `'1'` equal) are documented one-liners; changing either later is a trivial edit with helper-test coverage. The hash-path (`auto_merge_hash`) has no direct unit harness but shares the identical method (covered by construction).

### File List

Created:

- `src/services/kg/workflows/contactWorkflow/creation/reconcileMergeFields.ts` — pure `reconcileMergeFields` + `classifyField` (fill/conflict/never-delete classifier).
- `tests/unit/services/kg/workflows/reconcileMergeFields.test.ts` — 11 pure-helper tests.

Modified:

- `src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow.ts` — `applyAutoMerge` replaces the stale-wins spread with the reconcile + fills-only update + conflict warnings.
- `tests/unit/services/kg/workflows/ContactWorkflowService.test.ts` — FR-AR8 regression + never-delete + compare + mixed fill/conflict tests (existing fill test unchanged).

### Change Log

| Date       | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-07-07 | Story 50.6 implemented: inverted the stale-wins auto-merge spread in `ContactCreationWorkflow.applyAutoMerge` — fills apply, conflicts are surfaced (warning + retained duplicate) and never silently dropped or blindly overwritten; never-delete + trim/case-insensitive compare consistent with 50.4/50.5. 71 tests green (incl. the FR-AR8 regression that fails on the old spread); typecheck + lint clean. Fable spec + Opus implementation (Sonnet sub-agent hit an API error). |

## Review Triage Log

### 2026-07-12 — Review pass (bmad-dev-auto stack rescue, shared across 50.4/50.5/50.6)

- intent_gap: 0
- bad_spec: 0
- patch: 9: (high 0, medium 4, low 5)
- defer: 5: (high 0, medium 1, low 4)
- reject: 13
- addressed_findings:
  - `[medium]` `[patch]` conflict idempotency scan now entity-scoped in SQL (was 200-cap cross-contact scan → re-queue risk)
  - `[medium]` `[patch]` provenance observations flushed+awaited after commit; failures loud + surfaced via provenanceIncompleteFields (was fire-and-forget inside tx)
  - `[medium]` `[patch]` applyAutoMerge reconciler input allowlisted to scalar profile fields (control-plane keys leaked as fills); empty-fills skip updateEntity; non-object properties spread guarded
  - `[medium]` `[patch]` approveFieldConflict now broadcasts kg:change (project rule: every graph mutation broadcasts)
  - `[low]` `[patch]` popup: double-submit guard, result.data null guards, sendMessage-undefined guard, stale update-mode cleared after success
  - `[low]` `[patch]` ReconcileCaptureFn captureData typed (was any)
  - `[low]` `[patch]` reconcileCapture null-entity guard (soft-deleted contact no longer converts conflicts to blind fills)
  - `[low]` `[patch]` classifyDiffEntries stored-side trim (defensive; upstream already trims both sides)
  - Deferred: reads-outside-tx TOCTOU window (rare, single-writer desktop); real-chain integration test for approveFieldConflict nested tx; popup URL-edit vs dedup-key product question; third copy of stored-scalar read logic; /check network-error UX (silent create-mode degrade)
