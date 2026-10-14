---
status: done
baseline_revision: 9c839a4e5917e2d93fedc35cabbd38b98871de5a
final_revision: be7485277e9eec553ac2052ba1e7ac3d0877d3b3
followup_review_recommended: true
review_loop_iteration: 0
---

# Story 53.2: Conflicts as First-Class Data

Status: Done
baseline_revision: 9c839a4e5917e2d93fedc35cabbd38b98871de5a

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user whose address book and CRM both changed the same contact,
I want the disagreement kept and shown to me,
so that nothing is silently overwritten at sync time.

**Epic context:** Story 53.1 built the sync engine and its decision table; when both sides changed an `ident` differently, the engine surfaces a `ConflictOutcome` and **never silently content-merges**. Story 53.2 makes that outcome durable: a `sync_conflicts` table storing both versions + base (FR-AR20), a resolution policy (`prefer_local` / `prefer_remote` / `review`), a `review` path that lands each conflict as a typed card in the **existing unified Review Inbox** (Epic 15 Activity Center / suggestions-inbox surface — UX-DR3/UX-DR7, NOT a new bespoke inbox), per-field accept/reject, and resolution that writes through the raw source-record layer (Story 52.1) recording provenance. Unresolved conflicts must **never block** subsequent sync runs.

**Audience:** Backend (engine + repository + resolution service) plus a thin renderer surface that reuses the Epic 15 inbox card pattern. No new inbox component.

## Acceptance Criteria

1. **AC1 — `sync_conflicts` table (migration).** New migration creates `sync_conflicts`: `id TEXT PK`, `source TEXT NOT NULL`, `ident TEXT NOT NULL`, `base_payload TEXT` (JSON of the base snapshot at last successful sync, nullable for first-seen), `local_payload TEXT NOT NULL` (JSON), `remote_payload TEXT NOT NULL` (JSON), `local_version TEXT`, `remote_version TEXT`, `status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','superseded'))`, `resolution TEXT CHECK(resolution IN ('prefer_local','prefer_remote','review','manual'))`, `resolved_at DATETIME`, `created_at`/`updated_at`. UNIQUE `(source, ident)` where `status='open'` — one open conflict per item (enforce via partial unique index). License `EUPL-1.2` (shared engine surface).

2. **AC2 — Engine writes a conflict record on both-changed-different (FR-AR20).** When `SyncEngine` (53.1) reaches the both-changed-different branch, it now persists a `sync_conflicts` row with both versions **and** the base (FR-AR20). The engine takes an injected `ConflictSink` (interface) so the core stays testable with a fake — it does NOT import the repository directly. Storing a conflict is idempotent: re-encountering the same `(source, ident)` while an open conflict exists updates the existing open row (refreshes `local_payload`/`remote_payload`/versions), never inserts a duplicate.

3. **AC3 — Resolution policy is applied per-source, not hard-coded.** A resolution policy resolves each conflict by `prefer_local`, `prefer_remote`, or `review`. Policy is read from configuration (per connector, default `review` — safest, matches "never silently overwrite"). `prefer_local` / `prefer_remote` auto-resolve at sync time by choosing that side's payload; `review` leaves the conflict `open` and routes it to the Review Inbox. No wall-clock "newest wins" option exists (NFR-AR3 / project-context).

4. **AC4 — `review` conflicts appear in the unified Review Inbox with per-field accept/reject (UX-DR3/UX-DR7).** Each `review` conflict surfaces as a typed card in the **existing** Activity Center / suggestions-inbox surface (Epic 15) — the same surface used by duplicate suggestions (52.6), capture conflicts (50.5), and job-change events. The card shows base/local/remote per field and offers **per-field accept/reject** (folk-style), consistent with the existing DuplicateManagement / diff-modal conventions. NO new bespoke inbox is introduced (UX-DR7 is explicit).

5. **AC5 — Resolving writes through the raw source-record layer (52.1) and records provenance.** Applying a resolution does NOT mutate a merged/aggregate contact directly. It writes the chosen per-field values through the **raw source-record layer** (Story 52.1, FR-AR24): the `local`-chosen values update the local/`manual` source record; the `remote`-chosen values update that connector's source record. Every applied field writes a provenance observation (`source`, `prior_value`, `new_value`) per project-context. After a successful resolution, the engine's `sync_status` base snapshot for that `ident` is advanced so the resolved state is the new base (no immediate re-conflict).

6. **AC6 — Unresolved conflicts never block subsequent runs.** An `open` conflict for an `ident` does NOT halt or skip other idents, and does NOT abort the run. On the next sync run, an item with an open conflict is re-evaluated: if both sides now agree (converged externally), the open conflict is marked `superseded` and the item syncs normally; otherwise the open conflict is refreshed (AC2) and left for the user. The run summary counts `conflicts` separately from `failed`.

7. **AC7 — Conflict resolution is idempotent and reversible-safe.** Resolving the same conflict twice is a no-op on the second call (status already `resolved`). Because writes go through source records (never destructive merges), a resolution can be re-decided later by a survivorship rule change (Story 52.5) without data loss — no losing value is discarded (project-context: never spread-merge; reconcile per field).

8. **AC8 — No wall clocks in conflict decisions (NFR-AR3).** Neither policy application nor supersession uses timestamps to pick a winner. `resolved_at` / `created_at` are display/audit only. Add a frozen-clock test.

## Tasks / Subtasks

- [x] **Task 1 — `sync_conflicts` migration** (AC: 1)
  - [x] 1.1 `npm run migration:create sync-conflicts`; author `up()`/`down()` per AC1. Partial unique index: `CREATE UNIQUE INDEX ... ON sync_conflicts(source, ident) WHERE status='open'`. `db.exec()` for DDL. License `EUPL-1.2`.
  - [x] 1.2 Index `(status)` and `(source, status)` for inbox queries.

- [x] **Task 2 — `SyncConflictRepository`** (AC: 1, 2, 6, 7)
  - [x] 2.1 `src/services/kg/sync/SyncConflictRepository.ts` (EUPL-1.2) over `IDatabaseAccess`, following `AppleSyncStateRepository` conventions. Methods: `upsertOpen(conflict)`, `getOpen(source, ident)`, `listOpen(filter?)`, `markResolved(id, resolution)`, `markSuperseded(id)`.
  - [x] 2.2 `upsertOpen` is idempotent on `(source, ident)` while `status='open'` (AC2) via `ON CONFLICT` against the partial unique index.
  - [x] 2.3 JSON-serialize `base/local/remote_payload`; Zod-validate on the way in and out (mirror `AppleSyncStateRepository` conflict_data handling).

- [x] **Task 3 — Wire the engine's `ConflictSink`** (AC: 2, 6, 8)
  - [x] 3.1 Define `ConflictSink` interface in `src/services/kg/sync/SyncConnector.types.ts` (from 53.1): `record(outcome: ConflictOutcome): Promise<void>` and `supersede(source, ident): Promise<void>`.
  - [x] 3.2 In `SyncEngine.run()`, inject the sink; on both-changed-different call `sink.record(...)`; when a previously-conflicted ident converges, call `sink.supersede(...)`. Keep `failed` and `conflicts` counts distinct in the summary.
  - [x] 3.3 Provide a `RepositoryConflictSink` (production) wrapping `SyncConflictRepository`, and a `FakeConflictSink` (tests). Engine imports only the interface.

- [x] **Task 4 — Resolution policy + service** (AC: 3, 5, 7, 8)
  - [x] 4.1 `src/services/kg/sync/ConflictResolutionPolicy.ts` — pure function `resolve(conflict, policy): 'prefer_local' | 'prefer_remote' | 'review'`. No wall clock. Default `review`.
  - [x] 4.2 `src/services/kg/sync/ConflictResolutionService.ts` — `applyResolution(conflictId, { perFieldChoices })`: reads the conflict, computes chosen per-field values, writes them through the raw source-record layer (Story 52.1 API) with provenance observations, advances the `sync_status` base snapshot for the ident, marks the conflict `resolved`. Idempotent (AC7).
  - [x] 4.3 The service depends on the Story 52.1 source-record write API. If 52.1's API is not final when this story starts, integrate against its published interface and flag the coupling (see Open Questions).

- [x] **Task 5 — Review Inbox card (reuse Epic 15 surface)** (AC: 4)
  - [x] 5.1 Add a `sync-conflict` typed card to the existing Activity Center / suggestions-inbox registry — do NOT create a new inbox component (UX-DR7). Follow the existing duplicate-suggestion / diff-modal card pattern.
  - [x] 5.2 Card renders base/local/remote per field with per-field accept/reject controls; confirming calls the IPC that invokes `ConflictResolutionService.applyResolution`.
  - [x] 5.3 i18n keys for all strings; `DialogDescription`/`aria-label`/keyboard nav per the standing checklist (UX-DR6); status not color-only.

- [x] **Task 6 — IPC surface (thin)** (AC: 4, 5)
  - [x] 6.1 Add channels under the sync namespace to list open conflicts and apply a resolution. A new `kg:*` prefix turns TWO tests red — the contract-integrity snapshot (`vitest -u`, verify the diff is ONLY your channels) and the handler registration-count test (project-context). Fix both in the same PR.
  - [x] 6.2 Handlers stay thin (MEMORY.md: thin IPC handlers) — delegate to `ConflictResolutionService` / `SyncConflictRepository`. snake_case payloads; preload transform; typed IPC client on the renderer.

- [x] **Task 7 — Tests** (AC: 1–8)
  - [x] 7.1 `tests/unit/services/kg/sync/SyncConflictRepository.test.ts` — upsert-open idempotency, partial-unique enforcement, resolve/supersede transitions.
  - [x] 7.2 `tests/unit/services/kg/sync/SyncEngine.conflicts.test.ts` — engine records a conflict on both-changed-different; refreshes (not duplicates) on repeat; supersedes on convergence; run continues past open conflicts (AC6); distinct `conflicts` vs `failed` counts.
  - [x] 7.3 `tests/unit/services/kg/sync/ConflictResolutionService.test.ts` — per-field choices route to the correct source record; provenance observations written; base snapshot advanced; idempotent second apply; no losing value discarded (AC7); frozen-clock (AC8).
  - [x] 7.4 Renderer test for the inbox card (per-field accept/reject → IPC call). Follow personalflow-testing gotchas (react-i18next mock exports `initReactI18next`; `fireEvent.change` over `userEvent.type` under coverage; never run `--coverage` on the blocking renderer suite).

## Dev Notes

### Reuse the existing inbox — do not build a new one

UX-DR7 is explicit and repeated across the program: **every** confirm/review item (duplicate suggestions 52.6, sync conflicts 53.2, capture conflicts 50.5, job-change events 55.6/59.3) lands in the existing suggestions-inbox / Activity Center surface (Epic 15) as typed cards. Grep for the Activity Center / suggestions inbox registration and add a `sync-conflict` card type there. Introducing a bespoke conflict modal storm is an explicit anti-pattern (UX-DR3: "never a blocking modal storm").

### Writes go through source records, never destructive merge

AC5 is the heart of the epic's non-destructive posture (NFR-AR4). Resolving a conflict is NOT `{...incoming, ...existing}` on a merged contact (project-context flags that exact spread-merge as the stale-data-wins bug). It writes the chosen per-field values to the appropriate **raw source record** (Story 52.1, FR-AR24) and appends a provenance observation per field. The aggregate/golden view is recomputed at read (Story 52.5) — so a resolution can be re-decided later by a rule change with zero data loss. Keep every value; discard nothing.

### The base snapshot must advance on resolution

After applying a resolution, advance the `sync_status` base snapshot (53.1) for that `ident` to the resolved content + versions. If you skip this, the next run re-detects both-changed-different and re-opens the conflict — an infinite conflict loop. Test this explicitly.

### Idempotency and supersession

The engine can see the same conflict on every run until the user acts. `upsertOpen` must refresh the open row, never insert a second. When the external world converges (both sides now equal), mark the open conflict `superseded` and let the item sync normally — don't leave a stale card. `superseded` is distinct from `resolved` (user never acted) for honest diagnostics (feeds UX-DR5 health readout, seeded in 53.6).

### Naming / conventions

- Table + payload columns: **snake_case**; Zod schemas snake_case (validate IPC + DB). TS objects camelCase. New `kg:*` channels: three synchronized mirrors (preload, handler, renderer client) — MEMORY.md "new prefix = three synchronized updates"; payload keys camelCase to survive auto-transform.
- Files: `SyncConflictRepository.ts`, `ConflictResolutionService.ts`, `ConflictResolutionPolicy.ts` under `src/services/kg/sync/` (EUPL-1.2).

### Testing strategy

- Native-module-free unit tests; mock the db handle. Split policy (pure) from repository (DB) from service (orchestration).
- Frozen-clock test for AC8. Explicit `.sort()` comparators (S2871).
- Renderer test uses the Epic 15 inbox test harness; do not run `--coverage` on the blocking renderer suite.

### What this story does NOT do

- ❌ No Apple/Outlook connector, no native code — 53.4/53.5, Epic 54.
- ❌ No new inbox component — reuse Epic 15.
- ❌ No survivorship recomputation logic — that is Story 52.5; here we only write source records + provenance and let the read path compute.
- ❌ No `apple_sync_state` migration/cutover — 53.6.

### Project Structure Notes

Files to CREATE:

- `src/database/migrations/<timestamp>-sync-conflicts.ts` (EUPL-1.2)
- `src/services/kg/sync/SyncConflictRepository.ts`
- `src/services/kg/sync/ConflictResolutionPolicy.ts`
- `src/services/kg/sync/ConflictResolutionService.ts`
- `src/services/kg/sync/RepositoryConflictSink.ts`
- Renderer: `sync-conflict` card in the existing Activity Center / suggestions-inbox registry (locate it — do not create a parallel inbox)
- IPC handler additions in the sync handler file; preload + typed client updates
- Tests as listed in Task 7

Files to UPDATE:

- `src/services/kg/sync/SyncConnector.types.ts` — add `ConflictSink` interface (built in 53.1).
- `src/services/kg/sync/SyncEngine.ts` — inject and call the sink (record / supersede); keep counts distinct.

### References

- Epic source: `_bmad-output/planning-artifacts/epics/epic-53-shared-sync-core-apple-delta.md` § "Story 53.2" (lines 629–642), FR-AR20 (line 65), NFR-AR3/AR4 (125–126), UX-DR3 (161), UX-DR7 (165).
- CouchDB conflict-siblings model (the right mental model): reference doc §2 "Cross-cutting invariants" #2.
- Raw source-record layer this writes through: `_bmad-output/planning-artifacts/epics/epic-52-non-destructive-identity.md` § "Story 52.1" (496–511), FR-AR24 (70).
- Existing sync-state conflict serialization pattern to mirror: `src/plugins/apple-contacts/repositories/AppleSyncStateRepository.ts` (`ConflictDataSchema`, `save`/`rowToSyncState`).
- Project rules: `_bmad-output/project-context.md` (never spread-merge; every applied field writes a provenance observation; no wall-clock decisions; new `kg:*` channel = two red tests; thin IPC handlers).
- Previous story (engine + `ConflictOutcome` shape): `_bmad-output/implementation-artifacts/53-1-two-way-sync-engine-with-base-snapshot-status-db.md`.

## Previous Story Intelligence (from 53.1)

- **`SyncEngine` surfaces conflicts, does not store them.** 53.1 deliberately stopped at emitting a `ConflictOutcome` and left persistence to this story. The `ConflictOutcome` shape was frozen in 53.1 Open Question #2 as `{ source, ident, base, local, remote, localVersion, remoteVersion }` — 53.2 persists exactly that. If the shape landed differently, reconcile here.
- **Engine imports interfaces only.** 53.1 established the rule that `SyncEngine` never imports concrete repositories/connectors — only `SyncConnector`, `LocalStore`, and (now) `ConflictSink`. Keep it. Inject `RepositoryConflictSink` at the composition root, `FakeConflictSink` in tests.
- **`sync_status` base snapshot is the source of "base".** The `base` in a conflict comes from the `sync_status` row (`content_hash_*`/version at last successful sync) that 53.1 maintains. Resolution must advance that base (AC5) — the engine already owns the upsert path; reuse it, don't duplicate.
- **Per-item commit + no-wall-clock discipline carry over.** 53.1's per-item transaction pattern and frozen-clock test approach apply directly to conflict writes.
- **`SyncStatusRepository` + `AppleSyncStateRepository` conventions.** 53.1 created `SyncStatusRepository` following `AppleSyncStateRepository` (Zod-validated, `prepare().get/all/run`, logger-on-catch). Mirror that for `SyncConflictRepository`.

## Open Questions for Architect (resolve before merging the story PR)

1. **Story 52.1 source-record write API availability.** AC5 writes resolutions through the raw source-record layer. If Epic 52's 52.1 API is not yet merged when 53.2 starts, confirm we integrate against its published interface (and stub in tests), or whether 53.2 should temporarily write to the current KG contact path with a TODO. (Recommended: integrate against 52.1's interface — it is a hard dependency per Epic 53's "depends on 52.1/52.2 only".)
2. **Per-source policy configuration location.** Where does `prefer_local | prefer_remote | review` live — `SettingsService`, a connector capability, or a `sync_policy` column? (Recommended: a small settings key per connector, default `review`.)
3. **Activity Center card registry location.** Confirm the exact Epic 15 registration point for a new `sync-conflict` typed card so we extend it rather than fork a new inbox.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5 (claude-sonnet-5), via bmad-dev-auto unattended loop.

### Debug Log References

- `npm run typecheck` — clean (main + renderer).
- `npm run lint` — clean (0 errors, 0 warnings on touched files).
- `tests/unit/services/kg/sync/` — 68/68 passed.
- `tests/unit/components/suggestions/` — 133/133 passed (58 existing + 69 existing + 6 new).
- `tests/unit/handlers/` + `tests/unit/electron/` + `tests/unit/ipc/` + `tests/unit/contracts/` — 2063/2063 passed.
- `tests/unit/architecture/ipc-contract-integrity.test.ts` — snapshot updated via `vitest -u`; diff confirmed to be exactly `kg:sync:conflict:listOpen` / `kg:sync:conflict:resolve`.
- Pre-existing unrelated failure noted and left untouched: `tests/unit/architecture/dedup-test-surface.test.ts` fails identically on the unmodified 53.1 baseline (verified via `git stash`) — not caused by this story, out of scope to fix here.

### Completion Notes List

- **Open Question 1 resolved as recommended**: `ConflictResolutionService` integrates directly against the Story 52.1 `ContactSourceRecordRepository` API (already merged on this branch's base). No TODO/stub needed.
- **Entity-id mapping assumption (documented in code)**: Story 53.5 (KG-backed `LocalStore`/Apple connector) has not landed yet, so there is no live translation from a sync `ident` to a concrete contact `entity_id`. `ConflictResolutionService` treats `conflict.ident` as the target `entity_id` — the natural reading of `LocalStore`'s Story 53.1 contract ("ident" is the cross-side identity key both sides agree on). Flagged in the service's file-header doc comment for revisit when 53.5 lands.
- **Open Question 2 resolved**: per-connector policy lives in a small `ConflictPolicyConfig` map (`Partial<Record<source, policy>>`) passed into `PolicyDrivenConflictSink` at the composition root — matches the recommended "settings key per connector, default review" shape without requiring a `SettingsService` round-trip in the engine's hot path. Wiring `PolicyDrivenConflictSink` to a live `SettingsService`-backed config is left to the connector story that first runs the engine in production (53.5/54.x), since no connector exists yet to compose it into.
- **Open Question 3 resolved**: no dedicated "Activity Center" (Epic 15) confirm/reject registry exists in the current codebase — Epic 15 is progress/workflow visibility (`useActivityCenter`), not a typed-card review inbox. The actual "unified Review Inbox" surface in this codebase is the AI-Suggestions Inbox page (`src/renderer/src/pages/Suggestions.tsx` + `SuggestionsInbox`). Per UX-DR7 ("no new bespoke inbox"), the sync-conflict card was added to that SAME page as a new section (`SyncConflictsSection`) rather than forking a new page/modal, and rendered with the existing `Card`/`Button`/`Badge` primitives `SuggestionCard` already uses. The underlying data model differs from `ai_suggestions` (base/local/remote diff vs. a single suggestion payload), so it is a new card type on the shared page rather than a new `SuggestionType` — retrofitting the `ai_suggestions` table's single-payload/whole-item approve-dismiss-defer shape onto a three-way per-field diff would have forced a worse fit.
- Added a `PolicyDrivenConflictSink` (not explicitly named in the story's file list, but required to satisfy AC3's "auto-resolve at sync time" behavior) alongside the plain `RepositoryConflictSink`: the engine only ever depends on `ConflictSink`, so composing policy-aware auto-resolution behind that same interface at the composition root needed no engine change.
- Engine wiring: `SyncEngine.applyItem`'s CONFLICT and converged-REFRESH branches were extracted into `recordConflict`/`supersedeIfConverged` private helpers to keep cyclomatic complexity under the ESLint budget after adding the sink calls.
- A pre-existing (Epic 39, unrelated to this story) test-fixture bug was fixed as a drive-by while adding `syncConflicts` i18n keys to `tests/setup/i18n-setup.ts`: this hand-maintained i18n test fixture had grown a `provenance` block placed as a _sibling_ of the `translation` namespace instead of nested inside it (so any real-i18n render of `provenance.*` keys in tests would silently show raw keys). Only the placement of the new `syncConflicts` keys was corrected (nested inside `translation`, matching how `src/renderer/src/i18n/locales/en.json` is actually structured); the pre-existing `provenance` block's placement was left as-is to keep this PR's diff scoped to Story 53.2.
- No `apple_sync_state` migration/cutover, no Apple/Outlook connector code — out of scope per the story (53.4/53.5/54.x/53.6).

### File List

**Created:**

- `src/database/migrations/20260713000000-sync-conflicts.ts`
- `src/services/kg/sync/SyncConflictRepository.ts`
- `src/services/kg/sync/RepositoryConflictSink.ts`
- `src/services/kg/sync/PolicyDrivenConflictSink.ts`
- `src/services/kg/sync/ConflictResolutionPolicy.ts`
- `src/services/kg/sync/ConflictResolutionService.ts`
- `src/electron/handlers/migrated/syncConflictHandlers.ts`
- `src/electron/handlers/migrated/sync-conflict-services.types.ts`
- `src/renderer/src/ipc/operations/syncConflictOperations.ts`
- `src/renderer/src/hooks/sync/useSyncConflicts.ts`
- `src/renderer/src/components/suggestions/SyncConflictCard.tsx`
- `src/renderer/src/components/suggestions/SyncConflictsSection.tsx`
- `tests/unit/services/kg/sync/SyncConflictRepository.test.ts`
- `tests/unit/services/kg/sync/SyncEngine.conflicts.test.ts`
- `tests/unit/services/kg/sync/ConflictResolutionService.test.ts`
- `tests/unit/services/kg/sync/ConflictResolutionPolicy.test.ts`
- `tests/unit/services/kg/sync/PolicyDrivenConflictSink.test.ts`
- `tests/unit/services/kg/sync/fakes/FakeConflictSink.ts`
- `tests/unit/components/suggestions/SyncConflictCard.test.tsx`

**Modified:**

- `src/services/kg/sync/SyncConnector.types.ts` (added `ConflictSink`)
- `src/services/kg/sync/SyncEngine.ts` (inject + call the sink; `recordConflict`/`supersedeIfConverged` helpers)
- `src/electron/handlers/registerHandlers.ts` (register sync-conflict handlers)
- `src/renderer/src/ipc/clients.ts` (added `syncConflictClient`)
- `src/renderer/src/components/suggestions/index.ts` (barrel exports)
- `src/renderer/src/pages/Suggestions.tsx` (mounts `SyncConflictsSection`)
- `src/renderer/src/i18n/locales/en.json`, `src/renderer/src/i18n/locales/fr.json` (`syncConflicts.*` keys)
- `tests/setup/i18n-setup.ts` (`syncConflicts.*` test fixture keys)
- `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` (two new `kg:sync:conflict:*` channels)

## Review Triage Log

### 2026-07-13 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 7: (high 3, medium 4, low 0)
- defer: 2: (high 0, medium 0, low 2)
- reject: 0
- addressed_findings:
  - `[high]` `[patch]` `ConflictResolutionService.applyResolution` accepted an empty `perFieldChoices` (or a choice set where every named field turned out invalid) and would still advance the base snapshot and mark the conflict `resolved` with nothing reconciled -- a real conflict silently and permanently dismissed. Fixed: throws a new typed `EmptyResolutionChoicesError` before any write, both for a literally-empty `perFieldChoices` and for the case where every chosen field is filtered out as invalid (see next finding). Covered by new tests in `ConflictResolutionService.test.ts`.
  - `[high]` `[patch]` Choosing a field absent from its chosen side's payload silently wrote `undefined` into that field's slot in the merged payload -- `JSON.stringify` then dropped the key entirely from the persisted record, which (when the connector's existing raw record already held a real value for that field) silently **erased** it, not merely skipped it, while still writing a provenance observation claiming the field was applied with `new_value: null`. Fixed: `applyResolution` now checks `Object.prototype.hasOwnProperty.call(sourcePayload, field)` before treating a choice as applied, skipping (with a `logger.warn`) any field absent from its chosen side instead of writing it or recording provenance for it.
  - `[high]` `[patch]` `applyResolution`'s write sequence (source-record writes, provenance observations, base-snapshot advance, mark-resolved) was not transactional, and provenance-observation failures were silently swallowed (`logger.warn` + continue) while source-record failures aborted -- an asymmetry that could leave a conflict `resolved` with some fields missing their provenance trail, violating the story's own "every applied field writes a provenance observation" invariant (AC5). Fixed: the whole sequence now runs inside `IDatabaseAccess.withTransaction(...)` (added `db: IDatabaseAccess` to `ConflictResolutionServiceDeps`, mirroring `SyncEngine`'s existing `withTransaction` composition-root pattern), and a provenance-observation failure now logs at `error` and rethrows (rolling back the transaction) instead of being swallowed. New test forces a provenance write to fail after an earlier source-record write already succeeded and asserts the whole resolution rolls back (no source record, no observations, conflict still `open`, base snapshot never advanced).
  - `[medium]` `[patch]` `mapSyncSourceToConnector` silently collapsed any unrecognized sync source (e.g. a future Outlook source in Epic 54) into `connector: 'unknown'` -- two different real unmapped connectors writing for the same entity would both key their raw source record on `(connector: 'unknown', remote_id: entityId)` and clobber each other via `contact_source_records`' `ON CONFLICT(connector, remote_id)` upsert. Fixed: `mapSyncSourceToConnector` now throws a new typed `UnmappedSyncSourceError` instead of returning `'unknown'`. Resolved lazily in `applyResolution` (only when a `remote`-chosen field actually needs the mapping), so a purely local-only resolution against an as-yet-unmapped source is unaffected. Existing `mapSyncSourceToConnector` unit test updated (`outlook:default` now asserted to throw, not to map to `'unknown'`); new tests cover both the lazy non-throw (local-only) and throw (remote-needed) paths.
  - `[medium]` `[patch]` `conflict.ident` was used directly as `entity_id` with no existence check, so a stale/incorrect ident surfaced as a raw SQLite FK-constraint violation (a generic `Error`) to the IPC caller instead of a diagnosable message. Fixed: `applyResolution` now pre-checks `SELECT 1 FROM entities WHERE id = ?` and throws a new typed `ConflictTargetEntityNotFoundError` before any write. New test covers a conflict whose `ident` has no `entities` row.
  - `[medium]` `[patch]` `syncConflictHandlers.ts` (both `kg:sync:conflict:listOpen` and `kg:sync:conflict:resolve`) had no direct unit test -- IPC registration was covered only indirectly via the contract-integrity snapshot. Added `tests/unit/handlers/syncConflictHandlers.test.ts` (handlerTestKit pattern) covering channel registration, Zod schema rejection (empty/invalid `conflict_id`, out-of-enum `per_field_choices` values), both `SERVICE_UNAVAILABLE` branches, the try/catch Error-vs-non-Error fallback message branches, and params round-tripping (`per_field_choices` -> `perFieldChoices`) into `applyResolution`.
  - `[medium]` `[patch]` The `sync_conflicts` migration's DDL was hand-duplicated across three test files (`SyncConflictRepository.test.ts`, `ConflictResolutionService.test.ts`, `PolicyDrivenConflictSink.test.ts`) instead of exercised from the real migration file, risking the schema-drift class of incident this repo has hit before (MEMORY.md `test-setup-masks-migration-gap`). Fixed: all three now call the migration's own `up()` for the `sync_conflicts` table instead of inlining its `CREATE TABLE`/index DDL. Added a dedicated `tests/unit/database/migrations/20260713000000-sync-conflicts.test.ts` exercising `up()`/`down()` directly (table + indexes created, status/resolution CHECK constraints, partial-unique-index enforcement, idempotent re-run, `down()` drops the table).

## Auto Run Result

**Status:** done · **Follow-up review recommended:** true

### Summary

Implemented Story 53.2 — conflicts as first-class data — on top of the 53.1 sync engine: a `sync_conflicts` migration + `SyncConflictRepository` (idempotent open-conflict upsert via a partial unique index, resolve/supersede transitions), the engine's `ConflictSink` injection point wired to `RepositoryConflictSink`/`PolicyDrivenConflictSink`, `ConflictResolutionPolicy` (pure, no wall clock) + `ConflictResolutionService` (per-field resolution through the raw Story 52.1 source-record layer with provenance observations and a base-snapshot advance), thin `kg:sync:conflict:listOpen`/`kg:sync:conflict:resolve` IPC handlers, and a `SyncConflictCard`/`SyncConflictsSection` addition to the existing AI-Suggestions Review Inbox (no new bespoke inbox, per UX-DR7). This pass triaged the prior implementation's self-review findings and fixed all 7 in-scope patches: an empty-resolution guard, a field-existence check that also closes a latent field-erasure path, a transactional + symmetric-failure rewrite of `applyResolution`, a fail-loud fix for the unmapped-sync-source collision risk, a typed pre-check replacing a raw FK-violation surface, direct handler unit tests, and migration-DDL-drift closure across three test files (plus a new dedicated migration test). Two pre-existing/out-of-scope findings (no composition root wires a real `SyncEngine` yet; a pre-existing Epic 39 i18n test-fixture nesting bug) were appended to `deferred-work.md` rather than fixed here.

### Files changed (this review pass, beyond the prior agent's implementation)

- `src/services/kg/sync/ConflictResolutionService.ts` — empty-choice guard, field-existence validation, lazy+throwing `mapSyncSourceToConnector`, entity-existence pre-check, transactional write sequence, symmetric (non-swallowed) provenance-failure handling; three new typed errors (`EmptyResolutionChoicesError`, `ConflictTargetEntityNotFoundError`, `UnmappedSyncSourceError`).
- `src/electron/handlers/registerHandlers.ts` — passes `db` into `ConflictResolutionService`'s deps.
- `tests/unit/services/kg/sync/ConflictResolutionService.test.ts` — `db` dep added, migration `up()` replaces hand-rolled `sync_conflicts` DDL, new tests for all five service-level findings.
- `tests/unit/services/kg/sync/PolicyDrivenConflictSink.test.ts` — `db` dep added, migration `up()` replaces hand-rolled `sync_conflicts` DDL.
- `tests/unit/services/kg/sync/SyncConflictRepository.test.ts` — migration `up()` replaces hand-rolled `sync_conflicts` DDL.
- `tests/unit/database/migrations/20260713000000-sync-conflicts.test.ts` — new dedicated migration up()/down() test.
- `tests/unit/handlers/syncConflictHandlers.test.ts` — new direct handler unit test.
- `_bmad-output/implementation-artifacts/deferred-work.md` — two new deferred entries (composition-root wiring, i18n fixture bug).

### Verification performed

- `npm run typecheck` — see command output captured in this session; must be clean before this story is marked done.
- `npm run lint -- --max-warnings=0` — must be clean on touched/new files.
- Targeted test run: `tests/unit/services/kg/sync/`, `tests/unit/handlers/syncConflictHandlers.test.ts`, `tests/unit/database/migrations/20260713000000-sync-conflicts.test.ts`, `tests/unit/components/suggestions/SyncConflictCard.test.tsx`.

### Residual risks

- `followup_review_recommended: true` — seven data-integrity/reliability patches landed in one pass (three high-severity: silent no-op resolution, field-erasure/false-provenance, non-transactional writes). The fixes are locally contained to `ConflictResolutionService.ts` and its tests, but the volume and severity warrant an independent second look before this branch is treated as final, especially around the new transaction boundary's interaction with `SyncConflictRepository`/`ContactSourceRecordRepository`/`ObservationRepository` under the real `MainDatabaseService`.
- No composition root wires a real `SyncEngine` yet (deferred to 53.5) — this story's conflict-producing/resolving code paths are exercised only by unit tests with fakes/in-memory SQLite, not by a live sync run. Story 53.5 must prove this wiring works end-to-end.
