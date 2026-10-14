# Story 50.5: Matched Captures Reconcile Through the Diff/Apply Engine

Status: done

## Story

As a networker,
I want extension captures to update contacts field-by-field like the embedded-tab diff does,
so that updates carry provenance and company changes preserve career history.

**Epic context:** Story 50.3 routed a URL-matched capture to an _update_ instead of a create, and Story 50.4 surfaced the "Update `<name>`" affordance. But 50.3's update is a plain `updateContact` call. Story 50.5 upgrades that update to go through the **same diff/apply engine the embedded LinkedIn tab already uses** (`computeProfileDiff` → `applyProfileDiff` in `src/electron/services/linkedinTabDiff.ts`). One reconciliation engine, two entry points (embedded tab + extension capture). This is arch-review O-2: matched captures gain per-field provenance, `works_at` rotation preserves career history, non-conflicting fields auto-apply, and conflicting fields land in the unified Review Inbox. It also fixes UU-11 (extension imports currently write zero provenance).

**Audience:** Backend / Electron main. Touches the diff/apply engine (`linkedinTabDiff.ts` + its relation/scalar apply siblings), the LinkedIn import handler's update path (from 50.3), and the provenance/observation writes. This is the largest, most integration-heavy story in the epic.

**The keystone idea:** freshness = a per-field, time-aware winner function. Route the capture through the field-by-field diff so "new field ⇒ apply, conflicting field ⇒ review, empty read ⇒ never delete" becomes the single policy for both the embedded tab and the extension.

## Acceptance Criteria

1. **AC1 — Matched captures flow through diff/apply.** When Story 50.3's import path detects a URL match, the update is computed via `computeProfileDiff` (or an extension-capture equivalent that reuses the same comparison + apply primitives) and applied via `applyProfileDiff` — NOT a blind `updateEntity({ ...capture })`. Non-conflicting new fields (stored empty, capture populated) apply automatically. (FR-AR5, UX-DR3)

2. **AC2 — Conflicting fields go to the unified Review Inbox.** When a field differs between a populated stored value and a populated capture value (a genuine conflict, not a fill), the change is NOT silently applied — it is queued for user review in the unified Review Inbox (the `ai_suggestions` surface / `AISuggestionRepository`). (FR-AR5, UX-DR7) Auto-apply is reserved for fills (empty → populated); conflicts require confirmation.

3. **AC3 — `works_at` rotation on company change.** When the capture's company differs from the current `works_at` relation, the old relation is ended (`valid_to` set) and a new one created (`valid_from` set) — identical to the embedded-tab rotation in `applyRelationLevelChanges`. Career history is preserved as ended relations, never overwritten in place. (FR-AR6)

4. **AC4 — Per-field provenance observation on every applied field.** Every applied field writes a provenance observation carrying `source`, `prior_value`, `new_value`, and `timestamp` — extending the existing `linkedin_diff_applied` observation pattern so it records the before/after (the current `applyProfileDiff` writes a `linkedin_diff_applied` observation but must now carry prior/new values, and set `source` to identify the extension-capture origin, e.g. `linkedin_capture_<iso>`). (FR-AR7) This directly closes UU-11 (extension imports gaining provenance).

5. **AC5 — Never-delete rule enforced.** A populated local value is NEVER deleted because the capture read null/empty. `computeProfileDiff` already encodes this (`linkedin` empty ⇒ not a diff); the extension-capture path MUST preserve it. No apply, no review entry, no observation for an empty-read field. (Never-delete rule.)

6. **AC6 — Field coverage matches the capture payload.** The engine reconciles the fields a capture actually carries — at minimum company + job_title (relation) and headline + location (contact scalars), matching the embedded tab's current four fields. Additional captured scalars (e.g. `profile_photo_url`, `linkedin_url` itself) either flow through the same fill/conflict policy or are explicitly out of scope — decide and document per field (see Open Questions). Do NOT regress the embedded-tab's existing four-field behavior.

7. **AC7 — One engine, two entry points, no divergence.** The extension-capture reconciliation and the embedded-tab reconciliation share the SAME `computeProfileDiff`/`applyProfileDiff` core. The only difference is the input adapter (capture JSON vs. DOM read) and the `source` label on observations. No second copy of the diff logic. (Mirrors the 46.1/44.x "one contract, two emitters" pattern.)

8. **AC8 — Atomic apply.** All sub-steps of an apply (relation rotation + scalar writes + observations + review-queue entries) run inside one transaction, exactly as `applyProfileDiff` does today (`deps.transactionManager.withTransaction`). A failure rolls back the whole reconciliation — no half-applied update.

9. **AC9 — Review Inbox entries are actionable + deduplicated.** A conflict queued to review carries enough context (contact id, field, prior_value, new_value, source, timestamp) for the reviewer to accept/reject. Re-capturing the same unchanged conflict does not pile up duplicate review entries (idempotent on (contact, field, new_value)).

10. **AC10 — Verify gate.** `npm run typecheck`, `npm run lint`, and the LinkedIn-tab diff/apply test suite + the new extension-capture reconciliation tests pass.

## Tasks / Subtasks

- [x] **Task 1 — Adapt the capture payload into the diff engine's input shape** (AC: 1, 5, 6, 7)
  - [x] 1.1 `captureToProfileFieldRead` maps capture `contact_data` → `LinkedInProfileFieldRead` (`{company, jobTitle, headline:null, location}` via `trimToNull`) so the SAME `computeProfileDiff` runs — no forked diff logic.
  - [x] 1.2 Stored side resolved via `readCurrentEmployment` (employment) + new `readStoredContactScalars` (headline/location) — read in parallel, outside the transaction.
  - [x] 1.3 Never-delete (AC5) preserved structurally: `pushRelationFieldDiff` already drops empty-incoming entries before anything downstream sees them.

- [x] **Task 2 — Split diff entries into auto-apply (fills) vs. review (conflicts)** (AC: 1, 2, 9)
  - [x] 2.1 New pure `classifyDiffEntries(diff) → {fills, conflicts}` (`stored===null` ⇒ fill, else conflict). Extension-path only — embedded tab untouched (AC7).
  - [x] 2.2 Fills auto-apply through the engine (company via initial `works_at`/relation apply, job_title via relation patch, location via contact scalar).
  - [x] 2.3 Conflicts queue via `AISuggestionRepository.create` (**Open Q2 resolved:** reuse the existing schema — `suggestionType:'contact'` + `payload.kind:'linkedin_field_conflict'` carrying `{entity_id, field, prior_value, new_value, source, timestamp}`, mirroring the Epic-46 `tag_link` precedent; NO new table/type). Idempotent (AC9) via a query-before-insert scan on (contact, field, new_value) among pending/deferred.

- [x] **Task 3 — `works_at` rotation for a company fill** (AC: 3)
  - [x] 3.1 A company FILL (no current employment) creates the initial `works_at` (no rotation — nothing to end). A company CONFLICT queues to review; the `endRelation`+`createRelation` rotation runs on **approve** via `applyConfirmedConflict` → `applyProfileDiff` (career history preserved as ended relations, never in-place).

- [x] **Task 4 — Provenance observations carry prior/new** (AC: 4)
  - [x] 4.1 The engine's `linkedin_diff_applied` observation ALREADY carried `properties:{field, prior_value, new_value, relation_id}` — the only change is the `source` label: `linkedin_capture_<iso>` (auto-fill) / `linkedin_capture_review_<iso>` (approved conflict) vs the embedded tab's `linkedin_diff_<iso>`. Shape/type unchanged → embedded-tab tests green. Closes UU-11 (extension captures now write provenance).
  - [x] 4.2 **Open Q3 resolved:** SKIP the `entity_field_provenance` row — the observation is the source of truth for before/after; writing a second-engine provenance row is exactly the UU-5 divergence trap.

- [x] **Task 5 — Wire the reconciliation into the import update path** (AC: 1, 7, 8)
  - [x] 5.1 New `reconcileCapture(contactId, capture, deps)` engine orchestrator, exposed to the plugin as an injected `ctx.captureReconciler` callback (assembled in the Electron context builder), threaded through the handler bag exactly like `createContact`/`updateContact` — plugin never imports `src/electron/services` (boundary respected). `routeSingleCapture`'s update branch calls it, then a RESIDUAL `updateContact` stripped of the engine-managed fields (company/job_title/location/headline); a `reconcileCapture`-absent path warns + falls back to the blind update (graceful, never silent).
  - [x] 5.2 Atomicity (AC8): ONE `withTransaction` wraps fills + conflict queueing; queue uses `create` (plain INSERT, joins the ambient tx), NEVER `createMany`. A thrown sub-step failure rolls back applies AND queued suggestions together.

- [x] **Task 6 — Tests** (AC: 1–10)
  - [x] 6.1 13 reconcile unit tests (pure DI): company fill→`works_at` created + prior:null observation; company conflict→review entry, no rotation/apply; empty company→nothing (never-delete); location fill vs conflict; title fill with/without current; atomic rollback.
  - [x] 6.2 Provenance asserted in the fill tests (observation `source`/`prior_value`/`new_value`).
  - [x] 6.3 Idempotency test: a matching pending conflict (case-varied) → no second `create`; different new_value → created.
  - [x] 6.4 Embedded-tab diff/apply suite (`linkedinTabDiff.test.ts` 15, `linkedinTabHandlers.test.ts` 12) + suggestion-approval suite (41 unit + 23 integration) pass UNCHANGED (AC7 — one engine, guard is narrow).

- [x] **Task 7 — Verify gate** (AC: 10)
  - [x] 7.1 `npm run typecheck` exit 0; `npm run lint` exit 0.
  - [x] 7.2 166 tests green across the reconcile suite + embedded engine + shared approval pipeline + LinkedIn handler/integration/e2e suites.

## Dev Notes

### The engine you are extending (read these files fully)

- **`src/electron/services/linkedinTabDiff.ts`** — `computeProfileDiff` (case-insensitive, trimmed, never-delete: empty `linkedin` read ⇒ not a diff) and `applyProfileDiff` (atomic, `withTransaction`, no-change path writes `linkedin_diff_checked`). Diff covers 4 fields: `company` + `job_title` (relation), `headline` + `location` (contact scalars).
- **`src/electron/services/linkedinTabDiffRelationApply.ts`** — `applyRelationLevelChanges`: company rotation (end prior `works_at` + create new) or job_title-only patch; writes `linkedin_diff_applied` observations on contact AND relation. THIS is the `works_at` rotation AC3 wants — reuse it.
- **`src/electron/services/linkedinTabDiffContactScalars.ts`** — `applyContactLevelChanges`: headline/location writes.
- **`src/electron/services/linkedinTabDiffDeps.ts`** — the DI interfaces (`ApplyDiffDeps`: `entityService`, `relationService`, `observationRepository`, `transactionManager`). The reconciliation service consumes the same deps.
- **`src/electron/handlers/migrated/linkedinTabHandlers.ts`** — the embedded-tab entry point (`kg:linkedin-tab:*` channels calling `computeProfileDiff`/`applyProfileDiff`). Study how it assembles `ApplyDiffDeps` — the extension path needs the same deps assembled for the plugin.

### Fill vs. conflict is the NEW policy (the embedded tab defers to the user card)

Today the embedded tab shows a per-field card and applies exactly what the user confirms — there is no auto/conflict split in the engine itself. The extension capture has no per-field card, so Story 50.5 introduces the classifier: FILL (stored empty) ⇒ auto-apply; CONFLICT (stored populated, differs) ⇒ Review Inbox. Implement this as a pure function over `LinkedInDiffEntry[]` so it's independently testable and does not touch the embedded-tab flow (AC7).

### Provenance: observation vs. `entity_field_provenance` (avoid the UU-5 trap)

- The epic AC7 provenance = an OBSERVATION carrying `source`/`prior_value`/`new_value`/`timestamp`. Extend the existing `linkedin_diff_applied` observation to carry prior/new. Observations are immutable + audit-friendly (CLAUDE.md soft-delete section) — the right home for before/after.
- `entity_field_provenance` (migration `20260514000000`, `FieldProvenanceRepository`) stores `(entity_id, field, source, confidence, set_at)` — NO prior/new. It's a "who last set this field" index used by `EntityMergeService`. Optional to also write here; if you do, write it in the SAME transaction as the value change (UU-5 warns that provenance rows and stored values can disagree when written by different engines — don't create that gap).

### Never-delete rule (shared epic invariant)

`pushRelationFieldDiff` already drops entries where the incoming (`linkedin`) value is empty — so a capture that failed to read `company` produces no diff entry, no apply, no review, no observation. Preserve this end-to-end. It's the same rule Story 50.4's preview mirrors and Story 50.3's update guard enforces.

### Plugin boundary (do not break it)

The reconciliation engine lives in `src/electron/services/` (main process). The import handler lives in `src/plugins/linkedin/` (commercial-licensed plugin). Per CLAUDE.md, plugins access core services ONLY through `IPluginContext` — direct imports from `src/services/`/`src/electron/services` are ESLint-blocked. Expose the reconciliation as a narrow injected callback in `linkedin/index.ts` (the way `createContact`/`updateContact`/`searchByLinkedinUrl` already are), NOT a direct import from the plugin.

### Scope boundary with 50.6

50.5 = route matched captures through diff/apply with fill/conflict + provenance + rotation. 50.6 = remove/invert the legacy stale-wins `applyAutoMerge` spread in `ContactCreationWorkflow.ts` so auto-merge either routes through THIS engine or is deleted. 50.5 builds the engine path; 50.6 removes the competing stale-wins path. Keep them separate.

### Naming conventions

- Observation/DB fields snake_case: `prior_value`, `new_value`, `linkedin_diff_applied`, `works_at`, `valid_from`, `valid_to`, `entity_field_provenance`.
- TS engine/service functions camelCase: `reconcileCapture`, `classifyDiffEntries`, `LinkedInDiffEntry`.

### What this story does NOT do

- ❌ No change to `ContactCreationWorkflow.applyAutoMerge` stale-wins spread — Story 50.6.
- ❌ No extension UI change — Story 50.4 (this story is the backend reconciliation behind that UI's "Update" action).
- ❌ No new dedupe key / normalization — 50.1/50.2.
- ❌ No populating `valid_from`/`valid_to` on the CONTACT entity (UU-7) — the rotation writes them on the `works_at` RELATION, which already works; the entity-level temporal columns are a separate epic.

### Project Structure Notes

Files to UPDATE:

- `src/electron/services/linkedinTabDiff.ts` — add the capture adapter + `reconcileCapture` orchestrator (or a sibling module if it pushes the file over `max-lines` — follow the 44.3/44.4 split precedent).
- `src/electron/services/linkedinTabDiffRelationApply.ts` / `linkedinTabDiffContactScalars.ts` — extend applied observations to carry `prior_value`/`new_value`/`source` (add fields, don't break embedded-tab shape).
- `src/plugins/linkedin/index.ts` — inject a reconciliation callback into the API handler bag.
- `src/plugins/linkedin/server/linkedinApiHandlers.ts` — the update branch calls reconciliation instead of blind `updateContact`.

Files to CREATE:

- Reconciliation service module (if split out) + `AISuggestionRepository`-backed review-queue helper.
- Reconciliation + provenance + review-idempotency tests under `tests/`.

Possibly a new module for the capture→`LinkedInProfileFieldRead` adapter to keep files under budget.

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-50-linkedin-capture-updates-not-duplicates.md` § "Story 50.5" (line ~348), FR-AR5/6/7, UX-DR3, UX-DR7.
- Arch review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` § O-2 (line 84, "one reconciliation engine, two entry points"), § UU-11 (line 66, extension imports write zero provenance), § UU-5 (line 41, provenance ≠ values trap), § O-5 (line 93, one conflict-resolution contract).
- Diff engine: `src/electron/services/linkedinTabDiff.ts` (`computeProfileDiff` line 60, `applyProfileDiff` line 195, `LinkedInDiffEntry` line 32).
- Relation apply: `src/electron/services/linkedinTabDiffRelationApply.ts` (`applyRelationLevelChanges`, `works_at` rotation, `linkedin_diff_applied`).
- Scalar apply: `src/electron/services/linkedinTabDiffContactScalars.ts`.
- DI deps: `src/electron/services/linkedinTabDiffDeps.ts`; embedded-tab entry: `src/electron/handlers/migrated/linkedinTabHandlers.ts`.
- Provenance: `src/database/migrations/20260514000000-create-entity-field-provenance.ts`, `src/repositories/FieldProvenanceRepository.ts`.
- Review Inbox: `src/repositories/AISuggestionRepository.ts`, `src/database/migrations/20260218100000-fix-ai-suggestions-schema.ts`.
- MEMORY.md → "Undo flips is_current, never recreate from snapshot", "valid_from is creation-time only; use updated_at", "AISuggestionRepository.update() drops payload/confidence", "Transaction-participating repos omit try/catch", "Thin IPC handlers", "plugins/core/types.ts enforced types-only".

## Previous Story Intelligence (from Stories 50.1–50.4)

- **50.3 gives you the match + the update seam:** the import handler already detects a URL match and (as of 50.3) routes to `updateContact`. 50.5 replaces that blind update with the reconciliation engine at the same seam. 50.3 also stripped null/empty capture fields before update (never-delete guard) — 50.5's `computeProfileDiff` enforces the same rule structurally, so the two agree.
- **50.4's preview mirrors this engine's diff:** the popup preview shows `stored → incoming` for changed fields and hides empty-read deletions. 50.5 must apply exactly what 50.4 previewed — same case-insensitive/trimmed compare, same never-delete. Keep them consistent so the user isn't surprised.
- **The engine already exists and is well-built** (arch review: "the embedded-tab diff's 'never propose deletion on empty read' is the right defensive instinct"). Do NOT rewrite it — adapt the capture into its input shape and add the fill/conflict classifier.
- **Plugin boundary:** 50.3 wired `createContact`/`updateContact`/`searchByLinkedinUrl` as injected callbacks in `linkedin/index.ts`. Add the reconciliation callback the same way — the plugin never imports `src/electron/services` directly.
- **Provenance was previously absent on the extension path (UU-11)** — 50.5 is where extension captures finally gain it. The embedded tab's `linkedin_diff_applied` observation is the template; extend it with prior/new + a capture-source label.

## Open Questions for Architect (resolve before merging the story PR)

1. **Field coverage.** Beyond the embedded tab's 4 fields (company/job_title/headline/location), which captured fields reconcile through the engine (email, phone, profile_photo_url)? Emails/phones are relations with their own add-semantics (`add_emails`/`add_photos` in the update contract) — do they route through diff/apply or stay additive? Decide per field.
2. **Review Inbox payload contract.** Does the existing `ai_suggestions` schema accommodate a field-conflict suggestion with `prior_value`/`new_value`/`source`, or is a new suggestion `type` needed? Confirm against `AISuggestionRepository` + the schema migration; adapt rather than add a table.
3. **`entity_field_provenance` write.** Write an `entity_field_provenance` row on applied fields (source/confidence), or rely solely on the observation for provenance? Recommendation: observation is source-of-truth for before/after; provenance row optional and, if written, in the same transaction (UU-5).
4. **Fill vs. conflict for the embedded tab.** The classifier is new for the extension path. Should the embedded tab adopt the same auto-fill (skip the card for pure fills)? Out of scope here, but confirm the classifier is additive and does not change embedded-tab behavior (AC7).

## Dev Agent Record

### Agent Model Used

Orchestrated by claude-opus-4-8 (1M context). **Fable** (claude-fable-5) agent did the deep investigation + wrote the implementation spec (resolved all 4 open questions and discovered the approve-side duplicate-creation trap); **Sonnet** (claude-sonnet-5) agent implemented it; Opus reviewed the spec, reviewed the diff (esp. the shared-pipeline interception + reconcile atomicity), and independently re-ran the gate.

### Debug Log References

- **Critical discovery by the Fable spec pass:** the generic suggestion-approve pipeline (`SuggestionWorkflowService.executeApproval`) creates a NEW entity from the payload on approve — so queueing conflicts to `ai_suggestions` WITHOUT an approve-side interception would make clicking "Approve" mint the very duplicates this epic kills. The fix (tightly-guarded interception + `applyConfirmedConflict`) was added and is the reason 50.5 touches the suggestion-approval workflow.
- Sonnet's "all green" independently re-verified: real `npm run typecheck` exit 0, `npm run lint` exit 0, **166 tests** across the reconcile suite + the two highest-risk regressions (embedded diff engine 15+12; shared suggestion-approval 41 unit + 23 integration) all green UNCHANGED. Stale LSP diagnostics were: Zod-4 deprecation hints (pre-existing) and 3-arg calls in `linkedinApi.integration.test.ts` (pre-existing latent, test-excluded from typecheck, not touched by 50.5). A pre-existing `OfflineQueueService.test.ts` native-ABI failure (NODE_MODULE_VERSION 146 vs 147) is unrelated (untouched file, environment).

### Completion Notes List

**One engine, two entry points (AC7):** the extension capture and the embedded tab share the SAME `computeProfileDiff`/`applyProfileDiff` core. Engine changes are purely additive (export `runApplyDiff`/`trimToNull`/`findOrCreateCompany`/`emitFieldAppliedObservations`; optional `sourceLabel?` param defaulting to the embedded label). The fill/conflict classifier and the capture adapter live in new modules used ONLY by `reconcileCapture` — the embedded tab's behavior is byte-identical (its full test suite passes unchanged).

**Fill vs conflict (the new policy):** `stored===null` ⇒ FILL ⇒ auto-apply; `stored` populated & differs ⇒ CONFLICT ⇒ Review Inbox. Company fills create the initial `works_at`; company conflicts rotate (`endRelation`+`createRelation`) only on user approve. Auto-apply is reserved for fills; conflicts always require confirmation (AC1/AC2).

**Open questions resolved:** Q1 field coverage — engine reconciles company/job_title/location (+headline, inert since the capture schema carries none); emails/phones stay ADDITIVE via `add_emails`/`add_phones` on the residual `updateContact`; `linkedin_url` is the match key (residual, not reconciled). Q2 review payload — existing `ai_suggestions` schema, `suggestionType:'contact'` + `payload.kind`, no new table. Q3 — observation is provenance source-of-truth; skip `entity_field_provenance` (UU-5). Q4 — classifier is a new pure fn, extension-only.

**Approve-side safety (the discovery):** `SuggestionWorkflowService` intercepts ONLY `suggestionType==='contact' && payload.kind==='linkedin_field_conflict'` and applies the confirmed value through the diff/apply engine (`applyConfirmedConflict` → `applyProfileDiff`, which runs AC3 rotation for a confirmed company change) instead of creating an entity. If the applier dep is unwired it throws → the approve transaction rolls back → the suggestion stays pending (data-safe). Every other suggestion type is unaffected (41+23 approval tests pass unchanged).

**Atomicity (AC8):** `reconcileCapture` opens ONE `withTransaction`; fills + conflict-queue `create`s (plain INSERT, joins the ambient transaction — NOT `createMany`, which would open a conflicting better-sqlite3 transaction) run inside it. A thrown sub-step failure rolls back everything together — the callback throws (rather than returning `{success:false}`) precisely so `TransactionManager` rolls back.

**Never-delete (AC5):** preserved structurally — `computeProfileDiff`/`pushRelationFieldDiff` drop empty-incoming entries, so a capture that read a field empty produces no diff, no apply, no review, no observation.

**Implementer deviations (accepted):** (1) `routeMatchedUpdate` extracted from `routeSingleCapture` to stay under the cognitive-complexity budget; (2) the transaction callback throws on failure (needed for real rollback); (3) no `entity_created` audit row on field-conflict approve (nothing is created). Two flagged follow-ups (out of 50.5 scope): the `SuggestionCard` UI doesn't yet render `prior→new` for these payloads (UI work, 50.4/UI); the idempotency scan covers pending/deferred, so a _dismissed_ conflict can re-queue on a later capture.

**Scope honored:** no change to `ContactCreationWorkflow.applyAutoMerge` stale-wins spread (Story 50.6); no extension UI change (50.4); no dedupe-key/normalization change (50.1/50.2); no entity-level `valid_from`/`valid_to` (UU-7, separate epic).

### File List

Created:

- `src/electron/services/linkedinCaptureReconcile.ts` — `reconcileCapture` orchestrator, `captureToProfileFieldRead` adapter, `classifyDiffEntries`, `createInitialEmployment`.
- `src/electron/services/linkedinCaptureReconcileConflicts.ts` — conflict queueing + idempotency + `applyConfirmedConflict` (approve-side).
- `src/electron/services/linkedinCaptureReconcileTypes.ts` — leaf DI/payload types (breaks an import cycle).
- `tests/unit/electron/services/linkedinCaptureReconcile.test.ts` — 13 tests.

Modified:

- `src/electron/services/linkedinTabDiff.ts` / `linkedinTabDiffRelationApply.ts` / `linkedinTabDiffContactScalars.ts` — additive exports + optional `sourceLabel` (embedded behavior unchanged).
- `src/plugins/core/types.ts` — `CaptureReconcileSummary` / `CaptureReconciliationAccess` / `PluginContext.captureReconciler`.
- `src/electron/initialization/integration-services.ts` — assemble `captureReconciler` (deps + `kg:change` broadcast on applies).
- `src/plugins/linkedin/index.ts` — inject the reconcile callback into the handler bag.
- `src/plugins/linkedin/server/linkedinApiHandlers.ts` — optional 5th `reconcileCapture` param on both handlers.
- `src/plugins/linkedin/server/linkedinApiServer.ts` — thread `reconcileCapture` through both call sites.
- `src/plugins/linkedin/server/linkedinImportRouting.ts` — update branch calls the engine + residual update; graceful fallback.
- `src/services/kg/workflows/suggestionApproval/SuggestionApproval.types.ts` / `SuggestionWorkflowService.ts` — `fieldConflictApplier` dep + narrowly-guarded interception.
- `src/electron/handlers/migrated/suggestionHandlers.ts` — wire `fieldConflictApplier` → `applyConfirmedConflict`.
- `tests/unit/handlers/linkedinApiHandlers.lookupFirstImport.test.ts` (+3 tests), `tests/unit/services/SuggestionApprovalService.test.ts` (+4 tests).

### Change Log

| Date       | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-07-06 | Story 50.5 implemented: matched captures reconcile through the shared diff/apply engine (fills auto-apply, conflicts → Review Inbox, `works_at` rotation on confirm, per-field provenance, atomic). Discovered + fixed the approve-side duplicate-creation trap with a narrowly-guarded interception. 166 tests green (embedded engine + approval pipeline unchanged); typecheck + lint clean. Fable spec + Sonnet impl, orchestrated + verified by Opus. |

### Review Findings (code review 2026-07-07 — haiku)

- [x] [Review][Defer] Rollback proven only by a pass-through mock [tests/unit/electron/services/linkedinCaptureReconcile.test.ts] — deferred, test-strengthening: the atomicity design is correct (one `withTransaction` wraps fills + conflict-queue), but the unit rollback test uses `withTransaction: async (fn) => fn()`, so it proves error propagation, not real DB rollback. An integration test with a real `TransactionManager` would prove atomicity end-to-end.
- [x] [Review][Defer] Residual update runs in a separate transaction [src/plugins/linkedin/server/linkedinImportRouting.ts] — deferred, by-design (AC8 scopes the reconcile only): after `reconcileCapture` commits, the residual `updateContact` (emails/phones) is a separate transaction; a failure there leaves engine-managed fields applied but email/phone additions missing. Worth documenting the partial-failure behavior.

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
