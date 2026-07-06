# Story 53.5: Apple Connector on the Engine — O(changes) Sync

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a macOS user with a large address book,
I want Apple sync to process only what changed,
so that background syncs are fast and battery-friendly.

**Epic context:** This is the story where the epic delivers **user value**. The engine (53.1), conflicts (53.2), contract proof (53.3), and native change-history addon (53.4) exist. Story 53.5 implements the real `AppleSyncConnector` on the `SyncConnector` interface (53.1): it translates the addon's change-history events into the engine's `(created|updated|deleted, ident, payload)` stream, persists the history token in sync state, sets `transactionAuthor: "PersonalFLOW"` on writes (echo-suppression round-trip), lands Apple data in **per-container source records via the raw layer** (FR-AR24), routes `DropEverythingEvent`/expired-token through the 53.3-proven resync path, and does **O(N-changed) work, not O(store)** (NFR-AR5, asserted via fake-bridge call counts). The AppleScript scan removal + state migration is the _next_ story (53.6) — 53.5 builds the new path alongside the old.

**Audience:** Backend (main process). Uses the 53.4 `AppleChangeHistoryBridge` and the 53.1 engine. No renderer changes required (conflict UI already exists from 53.2). macOS-only path; unit tests native-module-free via the mock bridge.

## Acceptance Criteria

1. **AC1 — `AppleSyncConnector implements SyncConnector` (FR-AR21).** A new `AppleSyncConnector` (commercial license, in `src/plugins/apple-contacts/`) implements the 53.1 `SyncConnector` interface: `source='apple'`, `listChanges(sinceToken?)` translating the 53.4 bridge's typed events into `ConnectorEvent` (`add→created`, `update→updated`, `delete→deleted` identifier-only, `dropEverything→` resync sentinel per 53.3), `upload`/`deleteRemote` writing to Apple, `getNewToken()` returning the addon's `newToken`. It depends on the `AppleChangeHistoryBridge` **interface** (53.4), never the concrete addon — the mock bridge drives all unit tests.

2. **AC2 — History token persisted in sync state (FR-AR21).** After each non-aborted run the addon's `newToken` is persisted as the Apple connector's cursor (base64 CN history token). On the next run it is passed back as `sinceToken`. Token storage lives in the connector's own state (not a new `sync_status` column — 53.1 Open Q#1). An empty/absent token drives the resync-first path (AC5).

3. **AC3 — Writes set `transactionAuthor: "PersonalFLOW"`; echo-suppression round-trip test.** Every write PersonalFLOW makes to Apple (`create`/`update`/`delete`) sets `CNSaveRequest.transactionAuthor = "PersonalFLOW"`. Combined with the addon's fetch-side `excludedTransactionAuthors: ["PersonalFLOW"]` (53.4 AC5), PersonalFLOW's own write-backs **never re-import as remote changes**. A round-trip test proves it: write via the connector → next `listChanges` yields **zero** events for that write.

4. **AC4 — Apple data lands in per-container source records via the raw layer (FR-AR24).** Imported/updated Apple contacts write to the **raw source-record layer** (Story 52.1) as the `apple` connector's own records — never mutating another connector's record and never spread-merging onto a merged contact. Each source record stores the **container id + per-container identifier** (from 53.4 AC3). The KG aggregate/golden view is recomputed at read (Story 52.5) — existing read paths keep working.

5. **AC5 — DropEverything / expired token → 53.3-proven resync, zero dup / zero loss (FR-AR23).** A `dropEverythingEvent` or a `changeHistoryExpired`/`invalidAnchor` typed error (53.4 AC7) clears the token and runs the engine's resync path (pure reconciliation: upsert by stable per-container identifier + guarded mark-and-sweep, never wipe-and-reimport). Result: zero duplicate entities, zero data loss, local-only KG data preserved. This exercises the exact path 53.3 proved with `FakeAppleChangeHistoryConnector`.

6. **AC6 — O(N changed) work, not O(store) (NFR-AR5).** After the first sync, a sync following N changed contacts performs work proportional to N, not to total store size. Asserted via **fake-bridge call counts**: the connector fetches change events (bounded by N), not a full enumeration, and writes/hashes only changed idents. Add a test that scripts a 5k-contact store with 3 changes and asserts the connector touches ~3 records, not 5k.

7. **AC7 — Runs on the shared engine, unchanged (ADR-E2).** `AppleSyncConnector` plugs into the existing `SyncEngine.run(connector)` with **no modification to `SyncEngine.ts`** or the shared sync core. If the connector needs something the engine can't provide, that is an ADR-E2 violation — surface it, don't fork the engine. (53.3 should have already caught any such gap.)

8. **AC8 — New path lives alongside the old; no cutover yet.** 53.5 does NOT remove the AppleScript scan, `MacContactsChangeDetector`, or migrate `apple_sync_state`. It builds the engine-based path so it can be exercised/tested independently. The switch-over, state migration, and dead-code removal are Story 53.6. Guard the new path behind wiring that 53.6 flips (a feature flag or an unwired-until-53.6 connector registration is acceptable).

## Tasks / Subtasks

- [ ] **Task 1 — `AppleSyncConnector`** (AC: 1, 2, 3, 5, 7)
  - [ ] 1.1 `src/plugins/apple-contacts/sync/AppleSyncConnector.ts` (commercial license) implementing `SyncConnector` (from `src/services/kg/sync/SyncConnector.types.ts`). Constructor takes the `AppleChangeHistoryBridge` interface (53.4) + a token store + the raw source-record write API (52.1).
  - [ ] 1.2 `listChanges(sinceToken?)`: call `bridge.getChanges(sinceToken)`; map events → `ConnectorEvent`; on `dropEverything` emit the 53.3 resync sentinel; on typed expiry error clear token + emit resync sentinel (AC5). Yield lazily.
  - [ ] 1.3 `upload`/`deleteRemote`: call the bridge/write path with `transactionAuthor: "PersonalFLOW"` (AC3).
  - [ ] 1.4 `getNewToken()` returns the addon's `newToken`; token persisted after a successful run (AC2).

- [ ] **Task 2 — Apple `LocalStore` over the raw source-record layer** (AC: 4, 6, 7)
  - [ ] 2.1 Implement the engine's `LocalStore` (53.1) for Apple: reads/writes the `apple` connector's raw source records (52.1, FR-AR24), keyed by per-container identifier; stores container id + per-container identifier on each record.
  - [ ] 2.2 Writes go through the 52.1 raw-layer API with provenance — never `{...incoming, ...existing}` on a merged contact (project-context stale-data-wins bug). Deletes create tombstones, never silent row removal.

- [ ] **Task 3 — Token store + resync trigger** (AC: 2, 5)
  - [ ] 3.1 Persist the Apple history token in connector-owned state. Reuse `apple_sync_state` (a source-level token row) OR a small dedicated key — decide with 53.6's migration in mind (53.6 migrates `apple_sync_state` → `sync_status`; keep the token migration-friendly). Flag in Open Questions.
  - [ ] 3.2 Wire the 53.4 `on('changed')` EventEmitter as a "sync now" trigger into the existing auto-sync scheduler (`AppleContactsAutoSyncScheduler`) — a wake-up ping, not state.

- [ ] **Task 4 — Compose connector + engine + conflict sink** (AC: 5, 7)
  - [ ] 4.1 At the Apple plugin composition root, build `SyncEngine({ statusRepo, localStore: appleLocalStore, sink: RepositoryConflictSink })` and run it with `AppleSyncConnector`. No engine edits (AC7).
  - [ ] 4.2 Keep this wiring behind a flag / unregistered-until-53.6 switch (AC8) so the old AppleScript path stays live until cutover.

- [ ] **Task 5 — Tests (native-module-free via mock bridge)** (AC: 1–8)
  - [ ] 5.1 `tests/unit/plugins/apple-contacts/sync/AppleSyncConnector.test.ts` — event→ConnectorEvent mapping (add/update/delete/dropEverything/expiry), lazy iteration, token persistence.
  - [ ] 5.2 Echo-suppression round-trip (AC3): write via connector (asserts `transactionAuthor` set) → mock bridge (with `excludedTransactionAuthors` semantics) yields zero events for that write.
  - [ ] 5.3 Resync path (AC5): dropEverything + expired-token → full reconciliation, zero duplicates, zero data loss, local-only item survives (reuse 53.3 assertions).
  - [ ] 5.4 O(N) assertion (AC6): 5k-store fixture, 3 changes → connector touches ~3 records; assert fake-bridge/local-store call counts, not wall time.
  - [ ] 5.5 Per-container source-record write (AC4): assert writes route to the `apple` raw source record with container id + per-container identifier; no cross-connector mutation; no spread-merge.
  - [ ] 5.6 Engine-untouched proof (AC7): the connector passes 53.3's `apple-change-history.contract.test.ts` scenario matrix (or a connector-level equivalent) with the shared `SyncEngine` unmodified.

## Dev Notes

### This is the value-delivery story — but ships dark until 53.6

The implementation-readiness report notes Epic 53 "delivers user value only from 53.5 onward" and warns not to ship the epic partially. 53.5 builds the fast path; 53.6 flips it on and removes the old one. Keep the old AppleScript/`MacContactsChangeDetector` path fully working in 53.5 (AC8) — do not break existing users before the migration lands.

### What to reuse vs. replace

- **Reuse:** the 53.4 `AppleChangeHistoryBridge` (+ mock), the 53.1 engine + `SyncStatusRepository`, the 53.2 conflict sink/repository/resolution, the existing `AppleContactsAutoSyncScheduler` (as the `on('changed')` consumer), and the existing write primitives in `MacContactsBridge` (`create`/`update`/`delete`) — but ensure `transactionAuthor` is set (extend the write path if the current bridge doesn't pass it).
- **Replace (conceptually, wired in 53.6):** `MacContactsChangeDetector` (hash-fallback field-diff over `apple_sync_state.metadata.field_snapshot`), the AppleScript full-scan (`MacContactsBridgeAppleScript.ts`), and the SHA-256-as-`change_token` scheme. In 53.5 these stay; 53.6 removes them.
- **Do NOT** import the engine into commercial Apple code by copying it — depend on the EUPL `SyncConnector`/`SyncEngine` types from `src/services/kg/sync/` (allowed: the engine is shared; the connector is the Apple-specific translator).

### transactionAuthor — both directions must line up

Echo suppression only works if BOTH halves match: writes set `CNSaveRequest.transactionAuthor = "PersonalFLOW"` (this story), fetches set `excludedTransactionAuthors = ["PersonalFLOW"]` (53.4). The current Swift `handleCreate`/`handleUpdate`/`handleDelete` do NOT set `transactionAuthor` — extend the write path (Swift helper or addon, whichever 53.4 chose) to accept and set it. The round-trip test (AC3) is the guard; if it fails, PersonalFLOW's own writes will ping-pong forever.

### Per-container source records (FR-AR24) — the identity shift

Today the flow maps Apple contacts onto KG contact entities via `AppleContactsImportSync`/`AppleContactsSyncService`. 53.5 changes the write target to the **raw source-record layer** (52.1), keyed by **per-container identifier** (not the unified-card id). Store the container id too — Apple's unified linkage becomes advisory dedup input, not the sync identity. This is why 53.4 fetches with `shouldUnifyResults=false`. Verify the 52.1 API is available (hard dependency; Epic 53 "depends on 52.1/52.2 only").

### O(changes) proof via call counts, not timing (NFR-AR5)

Assert performance structurally: with a scripted store of 5k and 3 changes, the connector must fetch ~3 change events and write/hash ~3 records. Count mock-bridge and local-store calls — never assert wall-clock time (flaky + violates the no-wall-clock ethos). The first-ever sync is O(store) by definition (full enumeration); the O(N) claim is about steady-state incremental runs.

### Naming / conventions

- Commercial license header on all Apple-specific files (`LicenseRef-PersonalFLOW-Commercial`).
- snake_case for DB/source-record fields + Zod; camelCase TS methods. Container/identifier fields snake_case in storage (`container_id`, `container_identifier`).
- Files under `src/plugins/apple-contacts/sync/`.

### Testing strategy

- Native-module-free: all unit tests use `MockAppleChangeHistoryBridge` (53.4). No `rebuild:node` needed for red→green.
- Reuse 53.3's fixture assertions for the resync/zero-loss scenarios so behavior stays contract-locked.
- Frozen-clock discipline carries over (no wall-clock decisions).
- Explicit `.sort()` comparators (S2871).

### What this story does NOT do

- ❌ No removal of AppleScript scan / `MacContactsChangeDetector` / hash `change_token` — 53.6.
- ❌ No `apple_sync_state` → `sync_status` migration — 53.6.
- ❌ No sync-health UI readout — 53.6.
- ❌ No engine edits (AC7).

### Project Structure Notes

Files to CREATE:

- `src/plugins/apple-contacts/sync/AppleSyncConnector.ts` (commercial)
- `src/plugins/apple-contacts/sync/AppleLocalStore.ts` (commercial) — engine `LocalStore` over the 52.1 raw layer
- `src/plugins/apple-contacts/sync/AppleSyncTokenStore.ts` (commercial) — history-token persistence
- Composition wiring in `src/plugins/apple-contacts/index.ts` (behind a flag / unregistered until 53.6)
- Tests as listed in Task 5

Files to UPDATE:

- The Apple write path (`MacContactsBridge` write methods and/or the 53.4 addon + Swift `handleCreate/Update/Delete`) — set `CNSaveRequest.transactionAuthor = "PersonalFLOW"` (AC3).
- `src/plugins/apple-contacts/services/AppleContactsAutoSyncScheduler.ts` — consume the 53.4 `on('changed')` ping as a sync-now trigger.
- `src/plugins/apple-contacts/index.ts` — construct the connector/engine wiring (dark until 53.6).

NO change to `src/services/kg/sync/SyncEngine.ts` or the shared core (AC7).

### References

- Epic source: `_bmad-output/planning-artifacts/epics.md` § "Story 53.5" (lines 673–687), FR-AR21 (66), FR-AR23 (69), FR-AR24 (70), NFR-AR5 (127).
- Apple sync guidance: `docs/05-implementation/2026-07-02-reference-implementations-contact-sync.md` §2 (Apple CNChangeHistory; transactionAuthor; per-container `shouldUnifyResults=false`; resync-first) and §5 (target architecture spine).
- Engine + interfaces: `_bmad-output/implementation-artifacts/53-1-...md`; conflicts: `53-2-...md`; contract fixtures: `53-3-...md`; addon/bridge: `53-4-...md`.
- Raw source-record layer (hard dependency): `_bmad-output/planning-artifacts/epics.md` § "Story 52.1" (496–511), FR-AR24.
- Existing Apple sync stack to reuse/route around: `src/plugins/apple-contacts/services/AppleContactsSyncService.ts`, `AppleContactsImportSync.ts`, `AppleContactsWriteBack.ts`, `AppleContactsAutoSyncScheduler.ts`, `native/MacContactsBridge.ts`.
- Existing write primitives lacking `transactionAuthor`: `native/mac/ContactsHelper/Sources/main.swift` (`handleCreate`/`handleUpdate`/`handleDelete`).
- Project rules: `_bmad-output/project-context.md` (never spread-merge; deletion is a tombstone; no wall-clock; every applied field writes provenance).

## Previous Story Intelligence (from 53.1 → 53.4)

- **The Apple event shape is fixed and mock-driven.** 53.4 delivered `AppleChangeHistoryBridge` + `MockAppleChangeHistoryBridge` whose shapes equal 53.3's `FakeAppleChangeHistoryConnector`. 53.5 consumes the interface; unit tests use the mock — no native module needed.
- **Container id + per-container identifier are already on every event.** 53.4 AC3 attaches them; 53.5 stores them on the raw source record (AC4). If they're missing, that's a 53.4 gap, not a 53.5 workaround.
- **Fetch-side echo suppression is done; write-side is this story.** 53.4 set `excludedTransactionAuthors`. 53.5 must set `transactionAuthor` on writes and prove the round-trip (AC3). Both halves are required.
- **Resync is proven; just route to it.** 53.3 proved dropEverything/expiry → zero-dup/zero-loss resync on the shared engine. 53.5 maps the real bridge's `dropEverything`/expiry error to the same sentinel and runs the same `SyncEngine.run` — no new resync logic.
- **Engine is frozen (ADR-E2).** 53.1/53.3 built the engine to be provider-neutral. 53.5 must not edit it (AC7). If it needs to, that's a contract violation to escalate.
- **Conflict plumbing exists.** 53.2's `RepositoryConflictSink` + resolution + Review Inbox card already handle both-changed-different — 53.5 just injects the sink at the composition root.
- **`SyncStatusRepository`/`AppleSyncStateRepository` conventions.** Reuse for the token store; keep it migration-friendly for 53.6.

## Open Questions for Architect (resolve before merging the story PR)

1. **Token storage location (migration-aware).** Persist the Apple history token in `apple_sync_state` (a source-level row) or a dedicated `sync_token` store? 53.6 migrates `apple_sync_state`→`sync_status` and discards the old hash tokens. (Recommended: a small connector-owned token store that 53.6 can carry forward, since the CN history token is still valid across cutover — but 53.6 AC says "hash tokens discarded; first run is a clean resync", so a fresh resync at cutover is acceptable and simplest.)
2. **Dark-launch mechanism (AC8).** Feature flag vs. leaving the connector registered-but-unwired until 53.6. (Recommended: unregistered/unwired path invoked only by tests until 53.6 flips it, avoiding a stray runtime flag.)
3. **52.1 raw-layer write API surface.** Confirm the 52.1 source-record API supports per-container keying (container id + per-container identifier) for the `apple` connector, and the read path aggregates them into the existing KG contact view without regressions. Hard dependency — verify before Task 2.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
