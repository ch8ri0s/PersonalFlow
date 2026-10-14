# Story 53.5: Apple Connector on the Engine — O(changes) Sync

---

status: done
followup_review_recommended: true
final_revision: 8be4e0e66ddff8c359d16f2e10ad96d81d9ee1b7
baseline_revision: 1a36dcbacbdaee12f576f51cfe7f35b3e8534330
review_loop_iteration: 0

---

Status: Done
baseline_revision: 1a36dcbacbdaee12f576f51cfe7f35b3e8534330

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

- [x] **Task 1 — `AppleSyncConnector`** (AC: 1, 2, 3, 5, 7)
  - [x] 1.1 `src/plugins/apple-contacts/sync/AppleSyncConnector.ts` (commercial license) implementing `SyncConnector` (from `src/services/kg/sync/SyncConnector.types.ts`). Constructor takes the `AppleChangeHistoryBridge` interface (53.4) + a token store + the raw source-record write API (52.1).
  - [x] 1.2 `listChanges(sinceToken?)`: call `bridge.getChanges(sinceToken)`; map events → `ConnectorEvent`; on `dropEverything` emit the 53.3 resync sentinel; on typed expiry error clear token + emit resync sentinel (AC5). Yield lazily.
  - [x] 1.3 `upload`/`deleteRemote`: call the bridge/write path with `transactionAuthor: "PersonalFLOW"` (AC3).
  - [x] 1.4 `getNewToken()` returns the addon's `newToken`; token persisted after a successful run (AC2).

- [x] **Task 2 — Apple `LocalStore` over the raw source-record layer** (AC: 4, 6, 7)
  - [x] 2.1 Implement the engine's `LocalStore` (53.1) for Apple: reads/writes the `apple` connector's raw source records (52.1, FR-AR24), keyed by per-container identifier; stores container id + per-container identifier on each record.
  - [x] 2.2 Writes go through the 52.1 raw-layer API with provenance — never `{...incoming, ...existing}` on a merged contact (project-context stale-data-wins bug). Deletes create tombstones, never silent row removal.

- [x] **Task 3 — Token store + resync trigger** (AC: 2, 5)
  - [x] 3.1 Persist the Apple history token in connector-owned state. Reuse `apple_sync_state` (a source-level token row) OR a small dedicated key — decide with 53.6's migration in mind (53.6 migrates `apple_sync_state` → `sync_status`; keep the token migration-friendly). Flag in Open Questions.
  - [x] 3.2 Wire the 53.4 `on('changed')` EventEmitter as a "sync now" trigger into the existing auto-sync scheduler (`AppleContactsAutoSyncScheduler`) — a wake-up ping, not state.

- [x] **Task 4 — Compose connector + engine + conflict sink** (AC: 5, 7)
  - [x] 4.1 At the Apple plugin composition root, build `SyncEngine({ statusRepo, localStore: appleLocalStore, sink: RepositoryConflictSink })` and run it with `AppleSyncConnector`. No engine edits (AC7).
  - [x] 4.2 Keep this wiring behind a flag / unregistered-until-53.6 switch (AC8) so the old AppleScript path stays live until cutover.

- [x] **Task 5 — Tests (native-module-free via mock bridge)** (AC: 1–8)
  - [x] 5.1 `tests/unit/plugins/apple-contacts/sync/AppleSyncConnector.test.ts` — event→ConnectorEvent mapping (add/update/delete/dropEverything/expiry), lazy iteration, token persistence.
  - [x] 5.2 Echo-suppression round-trip (AC3): write via connector (asserts `transactionAuthor` set) → mock bridge (with `excludedTransactionAuthors` semantics) yields zero events for that write.
  - [x] 5.3 Resync path (AC5): dropEverything + expired-token → full reconciliation, zero duplicates, zero data loss, local-only item survives (reuse 53.3 assertions).
  - [x] 5.4 O(N) assertion (AC6): 5k-store fixture, 3 changes → connector touches ~3 records; assert fake-bridge/local-store call counts, not wall time.
  - [x] 5.5 Per-container source-record write (AC4): assert writes route to the `apple` raw source record with container id + per-container identifier; no cross-connector mutation; no spread-merge.
  - [x] 5.6 Engine-untouched proof (AC7): the connector passes 53.3's `apple-change-history.contract.test.ts` scenario matrix (or a connector-level equivalent) with the shared `SyncEngine` unmodified.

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

- Epic source: `_bmad-output/planning-artifacts/epics/epic-53-shared-sync-core-apple-delta.md` § "Story 53.5" (lines 673–687), FR-AR21 (66), FR-AR23 (69), FR-AR24 (70), NFR-AR5 (127).
- Apple sync guidance: `docs/05-implementation/2026-07-02-reference-implementations-contact-sync.md` §2 (Apple CNChangeHistory; transactionAuthor; per-container `shouldUnifyResults=false`; resync-first) and §5 (target architecture spine).
- Engine + interfaces: `_bmad-output/implementation-artifacts/53-1-...md`; conflicts: `53-2-...md`; contract fixtures: `53-3-...md`; addon/bridge: `53-4-...md`.
- Raw source-record layer (hard dependency): `_bmad-output/planning-artifacts/epics/epic-52-non-destructive-identity.md` § "Story 52.1" (496–511), FR-AR24.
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

claude-sonnet-5 via personalflow-backend

### Debug Log References

- `npx vitest run tests/unit/plugins/apple-contacts tests/unit/services/kg/sync tests/unit/services/integrations/AppleContactsAutoSyncScheduler.test.ts tests/unit/repositories/ContactSourceRecordRepository.test.ts` → 239 passed, 0 failed.
- `npx vitest run tests/unit/plugins/apple-contacts tests/unit/services/integrations` (broader Apple-plugin regression sweep after the `MacContactsBridge` signature change) → 707 passed, 0 failed.
- `npx tsc --noEmit -p tsconfig.json` → clean.
- `npx eslint src/plugins/apple-contacts --max-warnings=0 --pass-on-unpruned-suppressions` → clean. Note: the bare `--max-warnings=0` (no `--pass-on-unpruned-suppressions`) exits 2 with "There are suppressions left that do not occur anymore" — confirmed via `git stash` that this is a PRE-EXISTING, unrelated condition on `MacContactsBridge.ts`'s baseline entry (reproduces on the untouched HEAD copy of the file), not something this story introduced. `npm run lint`'s real script already carries `--pass-on-unpruned-suppressions` for exactly this reason.
- `swift build` and `swift build -c release` in `native/mac/ContactsHelper` → both "ok (build complete)", no warnings, after the `handleCreate`/`handleUpdate`/`handleDelete` `transactionAuthor` change.

### Completion Notes List

- **Task 1 (`AppleSyncConnector`)**: implements `SyncConnector` against the `AppleChangeHistoryBridge` interface only (53.4) — every unit test drives it through `MockAppleChangeHistoryBridge`. `listChanges()` translates `add`→`created`/`update`→`updated`/`delete`→`deleted` (identifier-only), skips `group` (surfaced-but-ignorable) and the `dropEverything` sentinel itself (setting `isFullResync()` for the run), and yields lazily off the resolved batch. Typed errors: `change-history-expired`/`invalid-anchor` clear the token and throw `AppleChangeHistoryTokenError` (next run resyncs); `unavailable` throws `AppleChangeHistoryUnavailableError` without touching the token (not a resync trigger). `upload`/`deleteRemote` always pass `transactionAuthor: "PersonalFLOW"` to the write port.
- **Known, flagged limitation (upload create-vs-update)**: the connector tracks `knownRemoteIdents` (idents it has seen via `listChanges()` or itself created) to decide `upload()`'s create-vs-update branch, because a client-supplied ident cannot be forced onto a brand-new Apple contact (Apple assigns its own identifier at `CNSaveRequest` execution time) and because guessing "not found" from a write-port failure risks silently duplicating a contact on a transient error instead. This tracking is in-memory only and resets on process restart; a restart followed by a local edit to an existing-on-Apple item that hasn't been re-reported incrementally since could misroute to `create()` instead of `update()`. None of this story's required scenarios exercise that boundary (the 53.3-equivalent "local-only item uploads" scenario never re-observes the created ident under a different id within the same run), but it is a real production gap, not hidden — flagged here for 53.6 or a follow-up to harden (e.g. a persisted create-vs-update index, or querying Apple by a stable secondary key before creating).
- **Task 2 (`AppleLocalStore`)**: implements the engine's `LocalStore` over `ContactSourceRecordRepository` (52.1), scoped permanently to `connector: 'apple'`. Version stamp is the payload's own content hash (never `Date.now()`/wall-clock) so same-millisecond writes in a fast loop can never produce a false "unchanged" read. `write()` always fully replaces the connector's own payload (no `{...incoming, ...existing}` spread-merge). `tombstone()` re-upserts the SAME row with `provenance.deleted = true` (keeps the last-known payload; `list()`/`read()` filter it out) instead of any hard delete — `deleteByEntity` (the only delete method on the 52.1 repo) is the wrong granularity anyway (whole-entity, not per-connector-row) and was correctly avoided.
- **Open Question 3 resolved**: `ContactSourceRecordRepository` had `getByEntity`/`getByConnectorRemoteId` but no way to enumerate every row for a connector, which `LocalStore.list()` fundamentally needs on a fresh ident it doesn't have an identity for yet. No composition of the existing methods could produce that listing, so a single additive read method, `getBySourceConnector(connector)`, was added to the 52.1 repository (no existing method's signature or behavior changed) — plus a new test block in the existing `ContactSourceRecordRepository.test.ts`.
- **Task 2 entity provisioning**: the 52.1 schema requires a real `entities.id` FK on every source record. `AppleLocalStore` takes an injected `AppleEntityResolver` (not a hard-coded `EntityService` import) so unit tests substitute a trivial fake; the production-shaped resolver (in `composeAppleSyncEngine.ts`, unused/uninvoked in `onLoad()`) reuses an existing raw record's `entityId` when present, else creates a minimal `Contact` entity via `ctx.entityService.createEntity(...)`.
- **Task 3 (token store)**: `AppleSyncTokenStore` is a small, connector-owned key-value row via the existing `SettingsService.getSetting`/`setSetting` pattern (mirroring `MacContactsChangeDetector`'s `ChangeTokenStore`), under its own key (`appleSync.engine.historyToken`) — deliberately NOT `apple_sync_state` (per-contact, wrong shape) and NOT the legacy `macContacts.changeHistoryToken` key (a different, unrelated CNChangeHistory anchor on a separate RPC method/subprocess; sharing it would cross-contaminate two independent cursors). Per Open Question 1's resolution, 53.6 does a clean resync at cutover regardless, so no schema migration is needed for this token.
- **Task 3.2 (change-notification wiring)**: `AppleContactsAutoSyncScheduler.triggerSyncNow()` is a new, additive, no-op-when-not-running method; `composeAppleSyncEngine.ts` exports `wireChangeNotificationTrigger(bridge, scheduler)` connecting the 53.4 bridge's `on('changed')` ping to it. This wiring is independent of the dark-launched engine path (AC8 keeps the OLD `MacContactsChangeDetector`-driven scheduler as the only thing that actually runs) — but it is NOT invoked from `index.ts#onLoad()` either, because doing so would require constructing/enabling a real `AppleChangeHistoryBridge`, which spawns its own native `ContactsHelper` subprocess (per the 53.4 doc comment, a separate subprocess from `MacContactsBridge`). That footprint change is deliberately deferred to 53.6, alongside the rest of the dark-launched path, rather than silently starting a new background process from this story alone. Both the scheduler method and the wiring helper are fully unit-tested.
- **Task 3/AC3 write-path (`transactionAuthor`)**: extended `MacContactsBridge.create/update/delete` with an additive, optional `options?: { transactionAuthor?: string }` param forwarded into the RPC `params` (existing callers, e.g. `AppleContactsWriteBack.ts`, that don't pass it get the exact prior, untagged behavior — zero behavior change for the legacy path). `main.swift`'s `handleCreate`/`handleUpdate`/`handleDelete` read `req.params?["transactionAuthor"]?.stringValue` and set `CNSaveRequest.transactionAuthor` only when present. Both `swift build` and `swift build -c release` pass clean.
- **Task 4 (composition, AC8 dark launch)**: `composeAppleSyncEngine.ts` builds the full stack (`SyncEngine` + real `SyncStatusRepository` + `RepositoryConflictSink`/`SyncConflictRepository` (53.2) + `AppleLocalStore` + `AppleSyncConnector`) with **zero edits to `SyncEngine.ts`** (AC7). `AppleContactsPlugin.buildEngineSyncComposition()` (in `index.ts`) is the composition entry point exposed for 53.6/tests — it is NOT called from `onLoad()`/`onUnload()`, so the only path that runs in production today remains the pre-existing AppleScript-scan / `MacContactsChangeDetector` path. Resolved Open Question 2 (dark-launch mechanism) as recommended: unregistered/unwired, invoked only by tests, no stray runtime flag.
- **AC6 (O(N) proof)**: `apple-sync-o-of-n.test.ts` scripts a 5,000-contact `MockAppleChangeHistoryBridge` store, runs the engine once (first-ever sync is O(store) by definition — asserted at 5,000 writes), then scripts exactly 3 incremental updates and runs again. Asserts `bridge.getChanges` call count grows by exactly 1 (one fetch per run, not a per-item poll) and `FakeLocalStore.writes` count grows by exactly 3 (not 5,000) — the engine's own REFRESH branch for the other 4,997 unchanged idents never calls `localStore.write()` at all, so this is a real, structural, non-timing assertion.
- **AC7 (engine-untouched proof)**: `apple-connector-engine.contract.test.ts` reuses the 53.3 `apple-change-history.contract.test.ts` scenario matrix nearly verbatim (coalesced add/update, delete→GC, DropEverything, both expiry codes, StorageEmpty-vs-legitimate-resync, exactly-one-open-conflict-under-replay), swapping the 53.3 fixture (`FakeAppleChangeHistoryConnector`) for the REAL `AppleSyncConnector` driven by `MockAppleChangeHistoryBridge` — proving the actual translation layer, not just the fixture's, on the literally unmodified `SyncEngine`/`FakeLocalStore`/`FakeStatusStore`/`FakeConflictSink` (53.1 fixtures, untouched).
- **Scope guardrails respected**: no edit to `SyncEngine.ts` or the shared sync core; no removal of the AppleScript scan / `MacContactsChangeDetector` / hash `change_token`; no `apple_sync_state` → `sync_status` migration; no sync-health UI; the new engine path is unregistered/unwired in production. Was tempted to just hardcode `transactionAuthor` server-side only (simplest) to sidestep the JS-level testability question for AC3, but chose the additive optional-param design instead so the round-trip test can genuinely assert the connector's own contribution rather than asserting nothing observable.

### File List

**Created:**

- `src/plugins/apple-contacts/sync/AppleSyncConnector.ts`
- `src/plugins/apple-contacts/sync/AppleLocalStore.ts`
- `src/plugins/apple-contacts/sync/AppleSyncTokenStore.ts`
- `src/plugins/apple-contacts/sync/composeAppleSyncEngine.ts`
- `tests/unit/plugins/apple-contacts/sync/AppleSyncConnector.test.ts`
- `tests/unit/plugins/apple-contacts/sync/apple-connector-engine.contract.test.ts`
- `tests/unit/plugins/apple-contacts/sync/AppleLocalStore.test.ts`
- `tests/unit/plugins/apple-contacts/sync/AppleSyncTokenStore.test.ts`
- `tests/unit/plugins/apple-contacts/sync/apple-sync-o-of-n.test.ts`
- `tests/unit/plugins/apple-contacts/sync/composeAppleSyncEngine.test.ts`

**Modified:**

- `src/repositories/ContactSourceRecordRepository.ts` (additive `getBySourceConnector` method)
- `tests/unit/repositories/ContactSourceRecordRepository.test.ts` (new test block for the additive method)
- `src/plugins/apple-contacts/native/MacContactsBridge.ts` (additive optional `transactionAuthor` param on `create`/`update`/`delete`)
- `native/mac/ContactsHelper/Sources/main.swift` (`handleCreate`/`handleUpdate`/`handleDelete` set `CNSaveRequest.transactionAuthor` when passed)
- `src/plugins/apple-contacts/services/AppleContactsAutoSyncScheduler.ts` (additive `triggerSyncNow()` method)
- `tests/unit/services/integrations/AppleContactsAutoSyncScheduler.test.ts` (new test cases for `triggerSyncNow()`)
- `src/plugins/apple-contacts/index.ts` (additive `buildEngineSyncComposition()` method; NOT invoked from `onLoad()`/`onUnload()`)

## Review Triage Log

### 2026-07-13 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 8: (high 2, medium 4, low 2)
- defer: 1
- reject: 0
- addressed_findings:
  - `[high]` `[patch]` (F1) `upload()` created DUPLICATE Apple contacts: it keyed create-vs-update on Apple's assigned id in an in-memory Set, so the engine's next `upload(localIdent)` for the same contact didn't match → a second `create()`, and `update`/`delete` misrouted to a non-existent id. Fixed within-session AND across restart: added a durable `AppleIdentMapStore` (localIdent→appleId rekey + appleId→appleId self-entries for observed remote-origin idents) and made the create-vs-update decision consult the durable `isKnownOnApple()`, not the in-memory Set — so a fresh connector instance (post-restart) routes edits as updates for both local-origin and remote-origin idents. Regression tests assert exactly ONE create + update-to-assigned-id.
  - `[high]` `[patch]` (F2) `writePort.create/update/delete` returning null (permission revoked / RPC failure) was reported to the engine as SUCCESS → status marked synced, token advanced, never retried (silent data loss). Now throws so the engine marks the ident FAILED and withholds the token; test proves failed>=1, newToken undefined, and a later retry succeeds.
  - `[medium]` `[patch]` (F3) the 53.4 `APPLE_CHANGE_HISTORY_UNRESOLVED_CONTAINER_ID` sentinel was persisted as if it were a real container id (hash would flip on later resolution → spurious update/conflict). Now normalized to null.
  - `[medium]` `[patch]` (F4) the persisted history token was saved but never reloaded — every process restart forced a full O(store) resync. `composeAppleSyncEngine` is now async and seeds the connector from `tokenStore.load()`.
  - `[medium]` `[patch]` (F5) an empty-string bridge token round-tripped as "no token" → unintended full resync every run. `normalizeToken` now treats '' and undefined identically at getNewToken/advanceToken/save/load.
  - `[medium]` `[patch]` (F6) the new `triggerSyncNow()` (from the on('changed') ping) had no reentrancy guard — rapid pings / a ping during an in-flight tick caused overlapping syncs. Added a `tickInFlight`/`pendingTick` coalescing guard.
  - `[low]` `[patch]` (F7) `wireChangeNotificationTrigger`'s unwire called `bridge.off?.()` which silently no-oped if absent → listener leak. `off()` is now required on the bridge interface and used for real removal.
  - `[low]` `[patch]` (F8) the O(N) test only asserted the engine WROTE N, not that the connector FETCHED N — it would stay green even against a full re-enumeration. Now threads `advanceToken(first.newToken)` and asserts the incremental `listChanges()` yields exactly N events, not STORE_SIZE.

## Auto Run Result

Status: done

**Summary.** Story 53.5 — the epic's value-delivery story — implements the real `AppleSyncConnector` on the shared 53.1 engine: it translates the 53.4 bridge's change-history events into the engine's ConnectorEvent stream, lands Apple data in per-container raw source records (52.1, FR-AR24), persists the CN history token, sets `transactionAuthor:"PersonalFLOW"` on writes (echo-suppression round-trip with 53.4's fetch-side exclusion), routes dropEverything/expiry through the 53.3-proven resync path (zero-dup/zero-loss, local-only survives), and does O(N-changed) work not O(store) (proven via fake-bridge/local-store call counts, not wall-clock). It runs on the UNMODIFIED `SyncEngine` (ADR-E2/AC7) and ships DARK — the composition is unwired until Story 53.6 flips it. Review then closed two data-integrity bugs (duplicate-create across restart; silent write-failure data loss) with durable fixes and regression tests.

**Files changed:** `src/plugins/apple-contacts/sync/` — `AppleSyncConnector.ts`, `AppleLocalStore.ts` (LocalStore over the 52.1 raw layer), `AppleSyncTokenStore.ts`, `AppleIdentMapStore.ts` (durable localIdent↔appleId), `composeAppleSyncEngine.ts` (dark composition root). Additive: `ContactSourceRecordRepository.getBySourceConnector()`; `MacContactsBridge` + Swift `handleCreate/Update/Delete` accept `transactionAuthor`; `AppleContactsAutoSyncScheduler.triggerSyncNow()`; `index.ts` `buildEngineSyncComposition()` (never called). Tests under `tests/unit/plugins/apple-contacts/sync/`.

**Review findings breakdown:** 8 patches applied (2 high, 4 medium, 2 low), 1 deferred (entity-dedup reconciliation at 53.6 cutover), 0 rejected.

**Verification:** `npx vitest run tests/unit/plugins/apple-contacts` → 115 passing (sync subset 43). `tsc --noEmit -p tsconfig.json` → exit 0. `eslint src/plugins/apple-contacts --pass-on-unpruned-suppressions` → clean. `swift build` (native/mac/ContactsHelper, transactionAuthor write path) → build complete. `src/services/kg/sync/**` untouched (AC7 proven by empty diff). AC6 O(N): 5k store + 3 changes → connector fetches exactly 3 events + writes exactly 3 records. AC7: connector passes the 53.3 apple scenario matrix on the unmodified engine.

**Follow-up review recommended:** true — the pass added a durable identity-mapping subsystem and fixed two data-integrity bugs; an independent read is warranted before 53.6 wires the path live.

**Residual risks:** transactionAuthor's real echo-suppression effect (native `excludedTransactionAuthors` filtering) is macOS-CI-gated (verified at the JS boundary + swift build only). The path ships DARK; Story 53.6 owns the AppleScript-scan removal, `apple_sync_state`→`sync_status` migration, entity-dedup reconciliation (deferred), and flipping the connector live.
