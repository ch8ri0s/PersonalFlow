# Story 50.5: Matched Captures Reconcile Through the Diff/Apply Engine

Status: ready-for-dev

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

- [ ] **Task 1 — Adapt the capture payload into the diff engine's input shape** (AC: 1, 5, 6, 7)
  - [ ] 1.1 The diff engine's `computeProfileDiff({ linkedin: LinkedInProfileFieldRead, stored: CurrentEmployment|null, storedContact?: StoredContactScalars|null })` compares a `LinkedInProfileFieldRead` against stored employment + scalars. Build an adapter that maps the extension capture's `contact_data` (`company`, `job_title`, `headline`, `location`, …) into a `LinkedInProfileFieldRead`-shaped object so the SAME `computeProfileDiff` runs. Do NOT fork the diff logic.
  - [ ] 1.2 Resolve the matched contact's current `CurrentEmployment` (via `readCurrentEmployment` / `linkedinTabContactResolver`) and `StoredContactScalars` so the diff has the stored side.
  - [ ] 1.3 The resulting `LinkedInDiffEntry[]` is the reconciliation plan. Empty-read fields are already excluded by `pushRelationFieldDiff` (never-delete, AC5) — verify.

- [ ] **Task 2 — Split diff entries into auto-apply (fills) vs. review (conflicts)** (AC: 1, 2, 9)
  - [ ] 2.1 Classify each `LinkedInDiffEntry`: `stored === null` (empty → populated) ⇒ FILL ⇒ auto-apply; `stored !== null && linkedin !== stored` ⇒ CONFLICT ⇒ queue to Review Inbox. (The current engine applies whatever the user confirmed via the card; for the extension path there is no per-field card, so this fill/conflict split is the new policy — implement it as a classifier over `LinkedInDiffEntry[]`.)
  - [ ] 2.2 Auto-apply the FILL entries through `applyProfileDiff` (company/job_title via relation apply, headline/location via contact scalars).
  - [ ] 2.3 Queue CONFLICT entries to the unified Review Inbox via `AISuggestionRepository` — a suggestion carrying `{ entity_id, field, prior_value, new_value, source, timestamp }`. Idempotent on (contact, field, new_value) (AC9). Verify the `ai_suggestions` schema/columns support this shape (see `20260218100000-fix-ai-suggestions-schema.ts`); adapt the payload to the existing suggestion contract rather than inventing a new table.

- [ ] **Task 3 — `works_at` rotation for a company fill** (AC: 3)
  - [ ] 3.1 Reuse `applyRelationLevelChanges` (`linkedinTabDiffRelationApply.ts`) which already ends the prior `works_at` (`valid_to`) and creates a new one (`valid_from`) on a company change and writes `linkedin_diff_applied` observations on both contact and relation. Company as a FILL routes through this unchanged. Company as a CONFLICT (different populated employer) goes to review, NOT rotation, until the user confirms.

- [ ] **Task 4 — Provenance observations carry prior/new** (AC: 4)
  - [ ] 4.1 The current apply writes `linkedin_diff_applied` (relation path) / `linkedin_diff_checked` (no-change) observations. Extend the applied-observation payload to include `prior_value`, `new_value`, and a `source` that identifies the extension-capture origin (e.g. `linkedin_capture_<iso>` vs. the embedded tab's `linkedin_diff_<iso>`). Keep the embedded-tab observations working (do not regress their existing shape/tests — add fields, don't remove).
  - [ ] 4.2 Consider whether to ALSO write an `entity_field_provenance` row (`FieldProvenanceRepository`) for applied scalar fields (source + confidence + set_at). The epic AC7 emphasizes the observation (with prior/new); the `entity_field_provenance` table stores source/confidence but NOT prior/new. Decide: observation is the source of truth for before/after; the provenance row is optional metadata. Document the choice (see Open Questions). Avoid the UU-5 trap (provenance disagreeing with stored values) — if you write a provenance row, write it in the same transaction as the value.

- [ ] **Task 5 — Wire the reconciliation into the import update path** (AC: 1, 7, 8)
  - [ ] 5.1 Story 50.3's `handleContactImport` update branch currently calls `updateContact(matchId, {...})`. Replace/augment that so the matched-capture update invokes the reconciliation engine (adapter → diff → classify → apply/queue) instead of a blind update. The cleanest seam: a new service method (e.g. `reconcileCapture(contactId, captureData, deps)`) in the diff-service layer that the handler calls; keep the handler thin (MEMORY: "Thin IPC handlers"). Note the import path is an HTTP handler in the LinkedIn plugin, not an IPC handler — the engine lives in `src/electron/services/linkedinTabDiff.ts` (main process), so the plugin must reach it through `IPluginContext`/injected deps, not a direct import (respect the plugin boundary; if the engine isn't exposed to the plugin ctx, expose a narrow reconciliation callback the way `createContact`/`updateContact` are wired in `linkedin/index.ts`).
  - [ ] 5.2 Everything inside one transaction (AC8) — the engine already wraps `withTransaction`; ensure the review-queue writes join the same transaction.

- [ ] **Task 6 — Tests** (AC: 1–10)
  - [ ] 6.1 Reconciliation unit tests (pure DI, mirroring the existing `applyProfileDiff` tests): capture with a new company (stored empty) ⇒ `works_at` created, observation with prior=null/new=company; capture with a DIFFERENT populated company ⇒ review entry, NO rotation, NO silent apply; capture with empty company against stored company ⇒ nothing (never-delete, AC5); headline fill vs. headline conflict; atomic rollback on a mid-apply failure.
  - [ ] 6.2 Provenance test: every applied field yields an observation carrying `source`, `prior_value`, `new_value`, `timestamp`.
  - [ ] 6.3 Review-Inbox idempotency test: re-capturing the same conflict does not create a second suggestion (AC9).
  - [ ] 6.4 Regression: the embedded-tab diff/apply tests still pass unchanged (AC7 — one engine, don't break the existing entry point).

- [ ] **Task 7 — Verify gate** (AC: 10)
  - [ ] 7.1 `npm run typecheck && npm run lint`.
  - [ ] 7.2 Full LinkedIn-tab diff/apply suite + new reconciliation suite green.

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

- Epic: `_bmad-output/planning-artifacts/epics.md` § "Story 50.5" (line ~348), FR-AR5/6/7, UX-DR3, UX-DR7.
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

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
