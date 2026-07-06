# Story 53.2: Conflicts as First-Class Data

Status: ready-for-dev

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

- [ ] **Task 1 — `sync_conflicts` migration** (AC: 1)
  - [ ] 1.1 `npm run migration:create sync-conflicts`; author `up()`/`down()` per AC1. Partial unique index: `CREATE UNIQUE INDEX ... ON sync_conflicts(source, ident) WHERE status='open'`. `db.exec()` for DDL. License `EUPL-1.2`.
  - [ ] 1.2 Index `(status)` and `(source, status)` for inbox queries.

- [ ] **Task 2 — `SyncConflictRepository`** (AC: 1, 2, 6, 7)
  - [ ] 2.1 `src/services/kg/sync/SyncConflictRepository.ts` (EUPL-1.2) over `IDatabaseAccess`, following `AppleSyncStateRepository` conventions. Methods: `upsertOpen(conflict)`, `getOpen(source, ident)`, `listOpen(filter?)`, `markResolved(id, resolution)`, `markSuperseded(id)`.
  - [ ] 2.2 `upsertOpen` is idempotent on `(source, ident)` while `status='open'` (AC2) via `ON CONFLICT` against the partial unique index.
  - [ ] 2.3 JSON-serialize `base/local/remote_payload`; Zod-validate on the way in and out (mirror `AppleSyncStateRepository` conflict_data handling).

- [ ] **Task 3 — Wire the engine's `ConflictSink`** (AC: 2, 6, 8)
  - [ ] 3.1 Define `ConflictSink` interface in `src/services/kg/sync/SyncConnector.types.ts` (from 53.1): `record(outcome: ConflictOutcome): Promise<void>` and `supersede(source, ident): Promise<void>`.
  - [ ] 3.2 In `SyncEngine.run()`, inject the sink; on both-changed-different call `sink.record(...)`; when a previously-conflicted ident converges, call `sink.supersede(...)`. Keep `failed` and `conflicts` counts distinct in the summary.
  - [ ] 3.3 Provide a `RepositoryConflictSink` (production) wrapping `SyncConflictRepository`, and a `FakeConflictSink` (tests). Engine imports only the interface.

- [ ] **Task 4 — Resolution policy + service** (AC: 3, 5, 7, 8)
  - [ ] 4.1 `src/services/kg/sync/ConflictResolutionPolicy.ts` — pure function `resolve(conflict, policy): 'prefer_local' | 'prefer_remote' | 'review'`. No wall clock. Default `review`.
  - [ ] 4.2 `src/services/kg/sync/ConflictResolutionService.ts` — `applyResolution(conflictId, { perFieldChoices })`: reads the conflict, computes chosen per-field values, writes them through the raw source-record layer (Story 52.1 API) with provenance observations, advances the `sync_status` base snapshot for the ident, marks the conflict `resolved`. Idempotent (AC7).
  - [ ] 4.3 The service depends on the Story 52.1 source-record write API. If 52.1's API is not final when this story starts, integrate against its published interface and flag the coupling (see Open Questions).

- [ ] **Task 5 — Review Inbox card (reuse Epic 15 surface)** (AC: 4)
  - [ ] 5.1 Add a `sync-conflict` typed card to the existing Activity Center / suggestions-inbox registry — do NOT create a new inbox component (UX-DR7). Follow the existing duplicate-suggestion / diff-modal card pattern.
  - [ ] 5.2 Card renders base/local/remote per field with per-field accept/reject controls; confirming calls the IPC that invokes `ConflictResolutionService.applyResolution`.
  - [ ] 5.3 i18n keys for all strings; `DialogDescription`/`aria-label`/keyboard nav per the standing checklist (UX-DR6); status not color-only.

- [ ] **Task 6 — IPC surface (thin)** (AC: 4, 5)
  - [ ] 6.1 Add channels under the sync namespace to list open conflicts and apply a resolution. A new `kg:*` prefix turns TWO tests red — the contract-integrity snapshot (`vitest -u`, verify the diff is ONLY your channels) and the handler registration-count test (project-context). Fix both in the same PR.
  - [ ] 6.2 Handlers stay thin (MEMORY.md: thin IPC handlers) — delegate to `ConflictResolutionService` / `SyncConflictRepository`. snake_case payloads; preload transform; typed IPC client on the renderer.

- [ ] **Task 7 — Tests** (AC: 1–8)
  - [ ] 7.1 `tests/unit/services/kg/sync/SyncConflictRepository.test.ts` — upsert-open idempotency, partial-unique enforcement, resolve/supersede transitions.
  - [ ] 7.2 `tests/unit/services/kg/sync/SyncEngine.conflicts.test.ts` — engine records a conflict on both-changed-different; refreshes (not duplicates) on repeat; supersedes on convergence; run continues past open conflicts (AC6); distinct `conflicts` vs `failed` counts.
  - [ ] 7.3 `tests/unit/services/kg/sync/ConflictResolutionService.test.ts` — per-field choices route to the correct source record; provenance observations written; base snapshot advanced; idempotent second apply; no losing value discarded (AC7); frozen-clock (AC8).
  - [ ] 7.4 Renderer test for the inbox card (per-field accept/reject → IPC call). Follow personalflow-testing gotchas (react-i18next mock exports `initReactI18next`; `fireEvent.change` over `userEvent.type` under coverage; never run `--coverage` on the blocking renderer suite).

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

- Epic source: `_bmad-output/planning-artifacts/epics.md` § "Story 53.2" (lines 629–642), FR-AR20 (line 65), NFR-AR3/AR4 (125–126), UX-DR3 (161), UX-DR7 (165).
- CouchDB conflict-siblings model (the right mental model): reference doc §2 "Cross-cutting invariants" #2.
- Raw source-record layer this writes through: `_bmad-output/planning-artifacts/epics.md` § "Story 52.1" (496–511), FR-AR24 (70).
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

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
