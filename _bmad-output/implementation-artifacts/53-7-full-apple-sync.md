---
baseline_commit: c9bfbf8394556ca1a3fd6c777c4a810df5424a1d
---

# Story 53.7: Full Apple Sync — Production Write-Back, Live Change Notifications, Policy-Driven Conflicts

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a macOS user who edits contacts in both PersonalFLOW and Apple Contacts,
I want my PersonalFLOW edits to actually reach Apple Contacts, Apple-side changes to appear promptly, and genuine two-sided edits to surface as resolvable conflicts under my chosen policy,
so that the "bidirectional sync" Epic 53 promised is real — and the same engine paths are proven before the Outlook connector (Epic 54) builds on them.

## Why this story exists (context you MUST internalize)

Epic 53 is marked done, but the 2026-07-18 full-stack audit (see `docs/05-implementation/2026-07-18-sync-connector-framework-verification.md` §4, on branch `fix/sync-stack-hardening`, PR #669) proved three of its promises are wired dead in production:

1. **Write-back is a dead path** — `WriteBackQueueService.enqueue` (`src/plugins/apple-contacts/services/WriteBackQueueService.ts:44`) has ZERO production callers; `src/core/composition/legacyBridge.ts:84` wires `writeBackQueueService: null`; no renderer code invokes `macContacts:syncContactToApple`. A KG edit never reaches Apple. The drain side (queue → engine `upload`/`deleteRemote` with `transactionAuthor`) WAS re-routed by 53.6 and works — nothing ever enqueues.
2. **Engine conflicts are unreachable for user edits** — the engine's local side (`contact_source_records`, connector `'apple'`) is written only by the engine itself, so `decideBothPresent` (`src/services/kg/sync/syncDecisionTable.ts`) never sees `local.changed` for a KG edit; divergence silently resolves remote-wins. Conflict storage (53.2) works mechanically but can't fire for the primary two-way scenario.
3. **Live change notifications never start** — `src/plugins/apple-contacts/index.ts` builds the engine's `AppleChangeHistoryBridge` but never calls `authorize()`/`watchChanges()`; the `CNContactStoreDidChange`-driven trigger (53.5 AC-era `wireChangeNotificationTrigger`) is dead code. Sync runs only on the poll.
4. **Conflict policy is decorative** — `PolicyDrivenConflictSink` (`src/services/kg/sync/PolicyDrivenConflictSink.ts`) is unit-tested green but wired NOWHERE: `composeAppleSyncEngine.ts` uses plain `RepositoryConflictSink`, and nothing reads `macContacts.conflictResolutionPolicy` (only the settings write exists, `AppSettingsService.ts:460`).
5. **A single poison item pins the cursor forever** — `SyncEngine` persists `newToken` only when `failed === 0`; one permanently failing ident means the token and `lastSyncCompletedAt` never advance again (audit item 4). Outlook (Epic 54) inherits this engine behavior unless fixed here — and Epic 54 must NOT reopen core files (ADR-E2), so the fix belongs in THIS story.

This story completes those five, plus the settings-panel truthfulness items that depend on them (audit items 7–8). It is the bridge between "Epic 53 done on paper" and "Epic 54 can safely start."

**Hard dependency:** PR #669 (`fix/sync-stack-hardening`) must be merged first — it fixes the conflict-resolution ident→entity translation (via `contact_source_records`), broadcasts `kg:change` after engine runs, stops null-contact tombstoning, clears expired persisted tokens, and wires a real `TransactionRunner`. This story builds directly on those seams. If not yet merged, rebase onto it.

## Acceptance Criteria

### AC1 — KG edits flow to Apple through the engine (not around it)

**Given** a KG contact linked to an Apple source record (connector `'apple'`)
**When** the user edits a mapped field in PersonalFLOW (or deletes the contact)
**Then** the Apple-connector **local side** reflects the change: the edit updates the contact's `'apple'` source record (via the raw source-record layer, FR-AR24) so the next engine run computes `COPY_LOCAL_TO_REMOTE` (or `DELETE_REMOTE`) from the decision table — NOT a bespoke bypass of the engine
**And** the engine's decided upload drains through the existing queue/upload path with `transactionAuthor: "PersonalFLOW"` (53.6 wiring preserved: queue = transport/retry, engine = decision-maker)
**And** an engine sync is triggered (debounced) after the local write so the edit propagates without waiting for the next poll
**And** unmapped-field edits (fields Apple has no column for) do NOT dirty the local side (no spurious uploads)

### AC2 — Field map covers the real contact surface

**Given** the current `FIELD_MAP` (`AppleContactsWriteBack.ts:25-33`) covering only 7 name/org/note fields
**When** write-back executes
**Then** emails, phone numbers, and postal addresses round-trip too (labeled multi-values mapped to CN labeled arrays; unknown labels preserved, not dropped)
**And** a field PersonalFLOW does not manage is never cleared on the Apple side (write only mapped, changed fields — never a whole-card overwrite)

### AC3 — Two-sided edits produce real conflicts, resolved by policy

**Given** the same contact edited in PersonalFLOW AND in Apple Contacts between syncs, with divergent content
**When** the engine run processes the ident
**Then** the decision table reaches `CONFLICT` (now reachable because AC1 makes `local.changed` true) and the outcome routes through a **wired** `PolicyDrivenConflictSink` reading the live `macContacts.conflictResolutionPolicy` setting per run: `prefer_local` / `prefer_remote` auto-resolve with provenance; `review` (default) lands in the Review Inbox exactly as 53.2 specified
**And** a composition-root wiring test proves the policy sink is constructed in `composeAppleSyncEngine` (the audit's "tested dead code" trap — a unit test of the sink alone does NOT satisfy this AC)
**And** resolving from the Review Inbox works end-to-end for engine idents (regression-guarded by the PR #669 ident-translation tests)

### AC4 — Live change notifications drive sync

**Given** the app running on macOS with Contacts permission granted
**When** a contact changes in Apple Contacts (external edit)
**Then** the engine bridge is enabled at plugin load (`authorize()` + `watchChanges()`), the `changed` event triggers a debounced engine sync (reuse the existing scheduler/trigger seam), and the change appears in PersonalFLOW within the debounce window — no poll wait
**And** permission-denied / non-darwin environments degrade silently to poll-only (no error spam, no crash; CI stays native-module-free via the mock bridge)
**And** the poll remains as fallback (watch + poll coexist; no double-run when both fire — single-flight guard)

### AC5 — Poison items quarantine instead of pinning the cursor (ENGINE change, source-agnostic)

**Given** an ident that fails its per-item commit on N consecutive runs (recommend N=5, constant, no wall clocks — count runs, not time)
**When** the Nth failure occurs
**Then** the item is marked quarantined in `sync_status` (new column, snake_case, reversible migration), excluded from subsequent runs, and **the run's `newToken` advances** when all non-quarantined items succeed — one poison item no longer forces eternal re-drain
**And** quarantined items surface in the sync-health readout (count) and can be retried (un-quarantine) from the settings panel
**And** the behavior is proven in the shared engine test suite AND both provider contract fixtures (Apple + Graph shapes) — this is the one sanctioned core change; Epic 54 inherits it without reopening core files (ADR-E2)
**And** the 53.3 contract suite is EXTENDED, not weakened — every existing scenario still passes

### AC6 — No echo, no ping-pong, full loop proven

**Given** AC1–AC4 wired
**When** a KG edit round-trips (PersonalFLOW → engine → Apple → CN change history)
**Then** the write never re-imports as a remote change (`excludedTransactionAuthors` holds at the watch level too) — asserted by an integration test that runs a full loop: KG edit → local store write → engine run (mock bridge captures the upload) → simulated change-history echo tagged `PersonalFLOW` → next run is a no-op (zero writes, zero conflicts)
**And** cosmetic Apple-side rewrites of a value we just wrote cause no writes (content-hash discipline holds)

### AC7 — Settings panel tells the truth

**Given** the post-cutover settings panel (`AppleContactsSyncPanel`)
**When** the user inspects sync state
**Then** the "Sync states" section and `getStatus().lastSync` read the ENGINE's state (`sync_status` / sync-health), not the legacy `apple_sync_state` readouts the engine no longer writes (audit item 7)
**And** `macContacts:getConflicts` / `resolveConflict` / `resolveAllConflicts` either route through the 53.2/PR-#669 conflict path (same id space) or are removed in favor of the `kg:sync:conflict:*` channels — no mixed id spaces, no dead channels (audit item 8); any resolution write to Apple carries `transactionAuthor`
**And** write-back queue stats reflect real enqueue/drain activity (nonzero after an AC1 edit)

## Tasks / Subtasks

- [x] Task 1: Local-side write path for KG edits (AC: 1)
  - [x] 1.1 Find the KG contact-mutation seam (EntityUpdateService / contact workflow facades) and add a post-commit tap: entity has an `'apple'` source record → project mapped fields into an updated source-record payload → write via `AppleLocalStore.write` (bump local version stamp; content hash recomputes)
  - [x] 1.2 Respect ADR-011: the tap lives in the plugin (subscribe via `IPluginContext` / kg:change or a service hook), NOT as a `src/services` import of plugin code; project-context forbids relative plugin→services imports too — check how the plugin already consumes core services and mirror it
  - [x] 1.3 Soft-delete of an apple-linked contact → `AppleLocalStore.tombstone` (engine decides `DELETE_REMOTE`; tombstone-until-acked semantics already exist)
  - [x] 1.4 Debounced engine-sync trigger after local write (reuse the AC4 trigger seam; single-flight with poll)
  - [x] 1.5 Defer the tap until after the KG transaction commits (project memory: defer non-critical writes post-commit; a failed KG write must not dirty the local side)
- [x] Task 2: Widen the field map (AC: 2) — emails/phones complete; postal addresses: Swift transport shipped, KG-side diff infeasible (no address storage in KG schema — see Completion Notes)
  - [x] 2.1 Extend the write-back field projection to emails/phones/postal addresses as CN labeled arrays; preserve unknown labels; never whole-card overwrite
  - [x] 2.2 Unit tests per field family incl. label preservation and the never-clear-unmapped rule
- [x] Task 3: Wire the policy sink (AC: 3)
  - [x] 3.1 In `composeAppleSyncEngine`: wrap `RepositoryConflictSink` with `PolicyDrivenConflictSink`, resolving the policy from settings per run (live read — MCP-consent memory: gates re-check per call, not at construction)
  - [x] 3.2 Composition-root wiring test (assert the sink chain, not just sink behavior)
  - [x] 3.3 Auto-resolution writes provenance observations (`source`, `prior_value`, `new_value`) per project rules
- [x] Task 4: Enable the change-history watch (AC: 4)
  - [x] 4.1 In plugin `onLoad` (darwin + permission granted): `authorize()` then `watchChanges()` on the engine bridge; debounce → engine sync; stop watch in `onUnload`/rollback
  - [x] 4.2 Single-flight guard shared with poll + AC1 trigger (one engine run at a time; trailing-edge re-run if signaled during a run)
  - [x] 4.3 Tests with `MockAppleChangeHistoryBridge` (fire `changed` → sync runs; permission denied → no watch, no error spam)
- [ ] Task 5: Engine quarantine (AC: 5) — the ONE core change
  - [x] 5.1 Migration: add `quarantined_at`/`failure_count` (snake_case) to `sync_status`; reversible; enumerate migrations dir for the timestamp convention
  - [x] 5.2 Engine: count consecutive per-item failures; at cap, quarantine + exclude; `newToken` advances when remaining items succeed; un-quarantine resets the count
  - [x] 5.3 Extend `SyncEngine` unit suite + BOTH contract fixtures (Apple + Graph) with quarantine scenarios; all existing scenarios stay green
  - [x] 5.4 Sync-health readout: quarantined count + retry action (IPC: prefer extending the existing health/status channel — new `kg:*` channel = two red tests to fix in-PR)
- [x] Task 6: Echo-suppression full-loop integration test (AC: 6)
  - [x] 6.1 `tests/integration/` (node-db project, real SQLite, mock bridge): the full KG-edit → upload → echo → no-op loop; plus cosmetic-rewrite no-op
- [x] Task 7: Settings-panel truthfulness (AC: 7)
  - [x] 7.1 Re-point `getSyncStates`/`getStatus().lastSync` to engine state; delete or re-point the `apple_sync_state` readers (`macContactHandlers.ts:229-242`, `AppleContactsSyncService.getSyncStates:363`)
  - [x] 7.2 Unify conflict channels (route through `kg:sync:conflict:*` or translate ids); remove dead channels + their preload/type mirrors (IPC three-mirror rule) and update the contract snapshot + handler-count tests
  - [x] 7.3 Renderer: `useAppleSync` reads the new shapes (manual snake→camel mapping there — transforms are DISABLED on `appleSyncClient`); e2e spec extension: after a mocked AC1 edit, queue stats nonzero (extend `tests/e2e/settings/settings-integrations-apple-contacts.spec.ts`)
- [x] Task 8: Verification sweep
  - [x] 8.1 `npm run typecheck` && `npm run lint` (max-warnings 0) && affected unit suites
  - [x] 8.2 `npm run test:integration` locally — integration tests do NOT gate PR CI (observe-only); a green PR does not prove this story works
  - [x] 8.3 e2e settings folder; contract-integrity snapshot diff contains ONLY intentional channel changes; `.sentrux` ratchets hold (cycle cap 21)

### Review Findings

Adversarial review 2026-07-19 (Blind Hunter + Edge Case Hunter + Acceptance Auditor, Opus; triaged by orchestrator — severities re-rated by real reachability):

- [x] [Review][Decision] AC2 live path: emails/phones are NOT wired into the KG-edit tap — the widened diff (`computeContactMethodsDiff`) is reachable only via the caller-less `macContacts:syncContactToApple` channel or the never-fed write-back queue, and that path bypasses the decision table. Choose: (a) fix destructive merge semantics now + defer live multi-value wiring to a follow-up story (recommended — union-safe merge is a prerequisite), or (b) extend the tap projection to methods in this story.
- [x] [Review][Patch] HIGH Conflict-policy vocabulary mismatch: UI writes `prefer_personalflow|prefer_apple|always_ask`, engine accepts `prefer_local|prefer_remote|review` → every UI choice silently degrades to `review`; composition test used engine vocabulary (tautology) [src/plugins/apple-contacts/sync/composeAppleSyncEngine.ts:70-87, src/renderer/src/components/settings/panels/WriteBackSettings.tsx:16]
- [x] [Review][Patch] MED Destructive `mergeApple`: whole-array replace deletes Apple-only entries; successful-but-empty hydration wipes the family; same-value-different-label duplicates collapse. Dormant today (path dead) but must be union-safe before any live wiring [src/plugins/apple-contacts/services/AppleContactsWriteBack.ts:103-157]
- [x] [Review][Patch] MED Un-quarantine cannot recover a remote-origin dropped delta (cursor advanced past it): retry should also clear the sync token → next run is the proven full-resync path; toast text overstates [src/plugins/apple-contacts/services/AppleContactsSyncService.ts:634-666]
- [x] [Review][Patch] MED Auto-resolved conflicts don't broadcast `kg:change` (gate is `applied > 0`; policy resolution mutates KG with `applied === 0`) — latent behind the vocabulary fix [src/plugins/apple-contacts/index.ts:389-413]
- [x] [Review][Patch] MED Story bookkeeping honesty: AC7's "queue stats nonzero after an AC1 edit" clause is architecturally stale (tap feeds the engine local store, not the queue) and its Task 7.3 sub-claim was not implemented — correct the record
- [x] [Review][Patch] LOW Remove superseded dead channel `macContacts:syncContactToApple` (+ snapshot/count mirrors) [src/plugins/apple-contacts/handlers/macContactHandlers.ts]
- [x] [Review][Patch] LOW `''`/`null` sentinel disagreement can dirty untouched scalar fields (hash churn); also guard projection when the stored payload is null [src/plugins/apple-contacts/sync/AppleWriteBackTap.ts]
- [x] [Review][Patch] LOW `getSyncStates` sorts on `new Date(r.updatedAt)` without validity guard (NaN sort) [src/plugins/apple-contacts/services/appleContactsSync/SyncStateOperations.ts:146-159]
- [x] [Review][Patch] LOW `retryQuarantined(ident)` reports `cleared: 1` for a no-op ident — count actual UPDATE changes [src/plugins/apple-contacts/services/AppleContactsSyncService.ts]
- [x] [Review][Patch] LOW Entity-change fanout never removes its emitter-level subscriptions (latent leak on hypothetical plugin reload) + overstated doc comment [src/plugins/core/PluginContextFactory.ts:47-96]
- [x] [Review][Defer] `legacyBridge.writeBackQueueService: null` stub retained [src/core/composition/legacyBridge.ts:84] — deferred, pre-existing pattern consistent with sibling fields; superseded by the write-back program (audit backlog item 1)

## Dev Notes

### The architectural spine (read this before writing any code)

The engine is the decision-maker; everything else is transport. The WRONG implementation of this story is "renderer button → enqueue → push to Apple" (that's the pre-Epic-53 shape, and it bypasses conflict detection entirely). The RIGHT implementation makes the KG edit visible to the engine's LOCAL side so the vdirsyncer decision table decides copy/delete/conflict. That is what makes AC3 (real conflicts) fall out for free, and it is exactly the shape Story 54.4 (Outlook write-back) will reuse with `connector='outlook'`.

Flow: KG edit → post-commit tap → project mapped fields onto the `'apple'` source-record payload → `AppleLocalStore.write` (local version bump) → debounced engine run → decision table → `COPY_LOCAL_TO_REMOTE` → queue/upload with `transactionAuthor` → Apple. Echo excluded at fetch AND watch.

### What already works (do NOT rebuild — audit-verified 2026-07-18)

- Engine invariants: hash-based change detection (volatile-key exclusion, normalization), StorageEmpty rail, tombstone-until-acked, idempotent resync, token discipline, conflicts-as-data with `openIdents` hold — all unit-proven in `tests/unit/services/kg/sync/`.
- Echo suppression at the fetch level: connector tags writes (`AppleSyncConnector.ts` ~426/470), Swift applies + excludes (`main.swift` ~402/445/480/832).
- Queue drain → engine upload path (53.6). Conflict ident→entity translation, `kg:change` broadcast after runs, expired-token clearing, `TransactionRunner` (PR #669).
- `PolicyDrivenConflictSink` logic itself — it only needs WIRING (+ the wiring test).
- Contract fixtures for both provider shapes: `tests/unit/services/kg/sync/fixtures/` + `contract/` (`FakeGraphDeltaConnector`, `graph-delta.contract.test.ts`, `resync-first.contract.test.ts`).

### Precise dead-path coordinates (from the audit — verify line numbers against current dev before editing)

- `WriteBackQueueService.enqueue` — `src/plugins/apple-contacts/services/WriteBackQueueService.ts:44` (zero production callers)
- `legacyBridge.ts:84` — `writeBackQueueService: null` (decide: wire it or delete the legacy seam; don't leave a null stub — project memory: null-stubbed legacyBridge fields breed dead guards)
- `FIELD_MAP` — `src/plugins/apple-contacts/services/AppleContactsWriteBack.ts:25-33`
- Engine bridge never enabled — `src/plugins/apple-contacts/index.ts:132-176`; enable seam `AppleChangeHistoryBridge.ts:238-243`
- Policy sink unwired — `composeAppleSyncEngine.ts` (~255, plain `RepositoryConflictSink`); policy setting write-only at `AppSettingsService.ts:460`
- Token pinning — `SyncEngine.ts` (~225-227, `newToken` iff `failed === 0`); falsy-write throws in `AppleSyncConnector.ts` (~467-479)
- Stale legacy readouts — `macContactHandlers.ts:229-242`, `AppleContactsSyncService.getSyncStates` (~363)
- Conflict channel id-space mismatch — `macContactHandlers.ts` getConflicts (~382-400) vs resolve\* (~402-440); `ConflictDetectionService.applyResolution` (~332) writes WITHOUT `transactionAuthor`

### Constraints & traps (violations fail silently or fail review)

- **ADR-E2**: engine imports interfaces only; the quarantine change goes through `SyncConnector.types.ts` shapes + `SyncStatusStore`, never a concrete repo import. Epic 54 must not need to touch core after this story.
- **ADR-011 / plugin boundary**: plugin code reaches core services only via `IPluginContext`. Known debt: existing relative imports (issue #582) — do not ADD more; the KG-edit tap must be subscription-shaped, not a services→plugin import (import direction services→plugin is an instant cycle + ratchet breach).
- **No wall clocks in sync decisions** (NFR-AR3): quarantine counts RUNS, not elapsed time; timestamps are display-only.
- **snake_case** in DB/IPC payloads; `appleSyncClient` has transforms DISABLED — renderer mapping is manual in `useAppleSync.ts` (~214-225).
- **IPC three-mirror rule**: any channel add/remove touches handler + preload allowlist/module + renderer client, AND the contract snapshot + handler-count tests (two red tests expected, fix in-PR).
- **Unit tests native-module-free**: mock bridge only; the Swift helper is exercised on darwin locally, never in CI unit runs. Integration tests run in `node-db` (sequential, real SQLite) and do NOT gate PR CI — run `npm run test:integration` locally before claiming done.
- **Coverage gate**: ≥80% diff coverage on changed lines (ADR-014, enforcing). Renderer suites: never `--coverage` on the blocking run.
- **kg:change discipline**: lowercase `entityType`; typo'd payload fields drop silently. PR #669 added `entityId: 'apple-sync'` broadcasts — reuse, don't duplicate (double-broadcast = double renderer refetch).
- **Don't spread-merge contact data** when projecting KG → source-record payload; reconcile per mapped field.
- **Same-source dedup rule**: the write path must never create entities; if the source record is missing (unlinked contact), the tap is a no-op — linking is sync/import's job.

### Scope boundaries (explicitly OUT)

- ❌ Outlook connector work (Epic 54 stories 54.1–54.4 exist and are ready-for-dev — this story only de-risks the engine they inherit)
- ❌ Shared-email natural-key false-merge + O(N²) import guard (audit item 5) — separate dedup-domain story; do not entangle
- ❌ Apple **Calendar** (CalDAV/EventKit) — unimplemented provider, separate feature (framework doc §3)
- ❌ Full UX-DR5 diagnostics panel — only the quarantine count/retry lands in the existing health readout

### Previous Story Intelligence (53.1→53.6 + PR #669)

- 53.5 built dark, 53.6 flipped live; the health readout, conflict repo, token store, and scheduler all EXIST — extend, don't recreate (53-6 Dev Notes "Reuse, don't rebuild").
- 53-6 Open Q#1 resolved: `detected_changes`/`ChangeQueueRepository` removed — don't resurrect a change-review queue; conflicts are the review surface.
- Ident = per-container CN identifier (NOT the unified card id); `AppleIdentMapStore` handles rekey durability — the AC1 tap keys the source record lookup by entity, not by ident.
- PR #669 review learnings: mock-echo tests hid two P1s (Google `orderBy`, `ident==entityId`) — every new test here must assert against the REAL seam (real query builder, real composition root), not a mock that echoes the expectation.
- e2e: install ipcMain mocks in the test body AFTER `kg.isServicesReady()` reports `data.ready === true` (beforeEach races plugin registration — memory `e2e-ipc-mock-install-after-services-ready`).

### Project Structure Notes

- CREATE: `src/database/migrations/<ts>-sync-status-quarantine.ts`; plugin-side KG-edit tap module (e.g. `src/plugins/apple-contacts/sync/AppleWriteBackTap.ts`); `tests/integration/apple-sync-full-loop.test.ts`; engine + contract quarantine tests.
- UPDATE: `composeAppleSyncEngine.ts` (policy sink, quarantine wiring, trigger), `index.ts` (bridge enable, tap registration, unload), `AppleContactsWriteBack.ts` (field map), `SyncEngine.ts` + `SyncConnector.types.ts` (quarantine — core, sanctioned), `SyncStatusRepository.ts`, `macContactHandlers.ts` + preload/client mirrors + snapshot tests, `AppleContactsSyncPanel*`/`useAppleSync.ts`, e2e apple spec.
- REMOVE: dead conflict channels (or re-point), `apple_sync_state` readers that lie, the `legacyBridge` null stub.

### References

- Audit + deferred backlog: `docs/05-implementation/2026-07-18-sync-connector-framework-verification.md` (§1 verified invariants, §2 Outlook slot-in, §4 items 1–8)
- Epic source: `_bmad-output/planning-artifacts/epics/epic-53-shared-sync-core-apple-delta.md` §Epic 53 (charter: "Epic 54 must not reopen core files"), §Story 53.2 (policy semantics), §Story 53.6 (queue re-route), §Epic 54 / FR-AR47 (Outlook write-back is a later scoped story — AC1's shape is its template)
- Prior stories: `_bmad-output/implementation-artifacts/53-1…53-6-*.md` (esp. 53-6 Dev Notes + Open Questions)
- Reference research: `docs/05-implementation/2026-07-02-reference-implementations-contact-sync.md` §2 §5 (vdirsyncer algorithm, CN write semantics, Graph delta)
- Rules: `_bmad-output/project-context.md` (IPC mirrors, no-wall-clock, spread-merge ban, testing rules), `src/services/kg/CLAUDE.md`, `tests/CLAUDE.md`, `src/electron/CLAUDE.md`
- In-flight dependency: PR #669 `fix/sync-stack-hardening` (merge/rebase first)

## Dev Agent Record

### Agent Model Used

Claude Fable 5 (orchestrator) delegating to Opus 4.8 (engine quarantine; plugin composition cluster; full-loop integration test) and Sonnet 5 (field map; handlers/renderer/e2e) subagents.

### Debug Log References

- Wave-1 independent validation: `vitest run tests/unit/services/kg/sync tests/unit/plugins/apple-contacts tests/unit/plugins/core` → 37 files, 309 passed / 4 skipped; full `tsc --noEmit` clean.
- Final sweep (2026-07-19): typecheck ✅ · lint ✅ (0 warnings) · FULL unit 864 files / 14,868 passed · FULL integration 119 files / 1,988 passed · settings e2e 34/34 (incl. new quarantine spec) · madge cycles: 5, ALL pre-existing on baseline (verified against pre-change worktree; sentrux cap 21 holds) · `npm run build` ✅ after `swift build -c release` for the modified ContactsHelper (the packager guard requires the release prebuilt — rebuilt locally; CI mac runner builds it per 53.4 pipeline). Environment notes: fresh worktrees need `node scripts/native-cache-manager.cjs ensure node` before full vitest (missing multiple-ciphers node binary masqueraded as "38 pre-existing failures"); `scripts/validate-ipc-contracts.cjs` is broken on clean dev too (finds 0 handlers — pre-existing, not this story).

## Change Log

- 2026-07-21: restored after PR #680 phantom merge (merged into already-merged stack base, never reached dev); reconciled with dev's parallel queue-trigger write-back — engine tap drives writes, queue trigger removed, consent gate ported into the tap, permission-abort/conflict-re-consult/auto-drain preserved.
- 2026-07-19 (post-push): Resolved 7 SonarCloud minor smells (duplicate type imports ×2, `[object Object]` stringification guard in `normalizeFieldValue`, useless empty-object spread, `toHaveLength` ×2, optional chain) — commit 453b9ee; typecheck/lint/325 affected tests green.
- 2026-07-19: Story 53.7 implemented end-to-end (Tasks 1–8) via orchestrated Opus/Sonnet subagent waves. Apple sync is now genuinely bidirectional through the engine decision table; conflicts policy-driven; live change watch active; poison items quarantine instead of pinning the cursor; settings panel reads engine truth; −3 dead conflict channels / +1 retryQuarantined. Known limitation recorded: postal-address round-trip blocked on missing KG address schema (Swift transport ready).

### Completion Notes List

- **Task 1 (AC1)**: New `IPluginContext.onEntityChange(cb)` hook (pure type in `plugins/core/types.ts`, wired in `PluginContextFactory` from `EntityServiceFacade`'s post-commit `EntityEventEmitter` — NOT the renderer-only `broadcastKgChange`). `AppleWriteBackTap` projects golden fields per-field (never spread-merge) onto the existing apple `RawRecord` payload shape; unlinked contacts no-op; unmapped-field edits produce no write; delete → `AppleLocalStore.tombstone`. Deviation (sanctioned): `EntityServiceFacade.deleteEntity` now emits the already-declared-but-never-fired `deleted` event (pre-delete snapshot, like `updateEntity`) — without it the tap's delete branch was untestable dead code; no other `deleted` subscribers exist.
- **Task 2 (AC2)**: emails/phones round-trip via `computeContactMethodsDiff` against an optional `contactHydration` port; custom labels preserved byte-for-byte; family omitted from the write payload when unchanged or unhydrated (never clears unmanaged Apple data). **AC2 deviation — postal addresses**: the KG has NO address storage (no relation/entity/migration anywhere — verified twice); the Swift helper now accepts `fields.addresses` (transport-ready) but there is nothing KG-side to diff against without new schema, which is outside this story's scope. Flagged for review; recommend a follow-up schema story if address round-trip is wanted.
- **Task 3 (AC3)**: `PolicyDrivenConflictSink` wired over `ConflictResolutionService` in `composeAppleSyncEngine`; policy re-read from `macContacts.conflictResolutionPolicy` before every run (`refreshConflictPolicy()`), default `review`. Composition-root test drives a real both-changed conflict through the composed engine for all three policies (prefer_local resolves + writes provenance observations; prefer_remote resolves; review stays open).
- **Task 4 (AC4)**: new `AppleSyncTrigger.ts` — `AppleSyncRunner` (single-flight + exactly one trailing re-run) shared by poll, watch, and tap; debounced trigger with injectable timers. Watch enabled only on darwin + granted permission; silent poll-only otherwise; disabled on unload AND rollback.
- **Record correction (review P5, 2026-07-19)**: Task 7.3's original sub-claim "e2e: queue stats nonzero after an AC1 edit" was NOT implemented and is architecturally stale — the AC1 tap feeds the engine's local store, not the write-back queue, so an AC1 edit never moves queue stats. The AC7 clause is superseded by the quarantine-readout e2e spec that shipped instead. AC2 status after the review-fix waves: emails/phones now round-trip on the LIVE path (tap → union projection into `methods` → engine → connector WRITE-shape translation → Swift labeled arrays), with union-safe merge (Apple-only entries always preserved; empty hydration never clears; same-value/different-label duplicates preserved; deletion propagation explicitly out of scope). Postal addresses remain blocked on missing KG schema (unchanged limitation).
- **Tasks 7 + 5.4 (AC7, AC5-readout)**: `AppleContactsSyncService` composes a real `ContactHydrationService` into `writeBackDeps` (AC2's diff now live in production). `getSyncStates()` rebuilt from `contact_source_records` + `sync_conflicts` + entity names; `getStatus().lastSync` from `AppleSyncTokenStore.loadLastSyncCompletedAt()` — both dead `apple_sync_state` readers gone. Channels: removed `macContacts:getConflicts`/`resolveConflict`/`resolveAllConflicts` (zero renderer callers), added `macContacts:retryQuarantined`; contract snapshot diff exactly −3/+1; handler-count tests updated. `getSyncHealth()` exposes `quarantined_count`; renderer `SyncHealthSection.tsx` (extracted for complexity gate) shows count + text Retry button, i18n in en+fr+test mock. E2e spec shapes corrected (old mock used a nonexistent key) + new quarantine-retry spec, services-ready-poll pattern. **Dead-code candidates for review (NOT deleted, out of fence)**: `ConflictDetectionService.ts` now caller-less; `ConflictResolutionDialog.tsx` was already dead pre-story. **Pre-existing environment issues (reproduced on clean tree)**: full-repo vitest needs `npm run rebuild` (better-sqlite3-multiple-ciphers ABI); `scripts/validate-ipc-contracts.cjs` finds 0 handlers.
- **Task 6 (AC6)**: `tests/integration/apple-sync-full-loop.test.ts` (node-db, real SQLite, migrations incl. quarantine, mock bridge). Scenario A: tap edit → run applies 1 upload carrying the changed field AND `transactionAuthor: 'PersonalFLOW'`; hashes converge; follow-up run is a full no-op (0 applied/conflicts/uploads). Echo exclusion confirmed Swift-side (`excludedTransactionAuthors` on fetch — the echo never appears; asserted as documented equivalent). Scenario B: cosmetic remote rewrite proven cosmetic at the `contentHash` seam → 0 writes. Scenario C: two-sided divergence → 1 open conflict, no silent overwrite, both sides held under `review`. Test signal mutation-verified (flipping B's payload to a real change fails the assertion).
- **Task 5.1–5.3 (AC5)**: `sync_status` gains `failure_count`/`quarantined_at` (reversible migration `20260719000000`). Decision is purely `quarantined_at IS NOT NULL` (timestamp display-only — no wall-clock decisions). Cap 5 consecutive failed runs, `quarantineEnabled`/`quarantineCap` optional engine deps (defaults on → zero composition changes). Quarantined idents excluded pre-item; token advances when non-quarantined items succeed. `SyncRunSummary` extended additively (`quarantinedNew`/`quarantinedSkipped`). `SyncStatusRepository` column-probe degrades to pre-53.7 behavior on unmigrated DBs. Repo methods `clearQuarantine`/`countQuarantined` ready for the 5.4 readout. Poison-item scenarios added to BOTH provider contract fixtures; `SyncEngine.ts` split (`syncEngineState.ts`) to stay under file-size gates.

### File List

New:

- src/database/migrations/20260719000000-add-sync-status-quarantine.ts
- src/services/kg/sync/syncEngineState.ts
- src/plugins/apple-contacts/sync/AppleWriteBackTap.ts
- src/plugins/apple-contacts/sync/AppleSyncTrigger.ts
- tests/unit/services/kg/sync/SyncEngine.quarantine.test.ts
- tests/unit/services/kg/sync/SyncStatusRepository.test.ts
- tests/unit/plugins/apple-contacts/services/AppleContactsWriteBack.test.ts
- tests/unit/plugins/apple-contacts/sync/AppleWriteBackTap.test.ts
- tests/unit/plugins/apple-contacts/sync/AppleSyncTrigger.test.ts
- tests/unit/plugins/apple-contacts/sync/composeAppleSyncEngine.policySink.test.ts
- tests/integration/apple-sync-full-loop.test.ts

New (wave 2):

- src/renderer/src/components/settings/panels/SyncHealthSection.tsx
- tests/unit/plugins/apple-contacts/services/AppleContactsSyncService.quarantine.test.ts
- tests/unit/plugins/apple-contacts/services/appleContactsSync/SyncStateOperations.test.ts
- tests/unit/plugins/apple-contacts/services/appleContactsSync/StatusOperations.test.ts

Modified (wave 2):

- src/plugins/apple-contacts/services/AppleContactsSyncService.ts
- src/plugins/apple-contacts/services/appleContactsSync/SyncStateOperations.ts
- src/plugins/apple-contacts/services/appleContactsSync/StatusOperations.ts
- src/plugins/apple-contacts/handlers/macContactHandlers.ts
- src/electron/validation/integrationSchemas.ts
- src/electron/validation/schemas.ts
- src/renderer/src/ipc/operations/appleSyncOperations.ts
- src/renderer/src/components/settings/panels/hooks/useAppleSync.ts
- src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx
- src/renderer/src/i18n/locales/en.json
- src/renderer/src/i18n/locales/fr.json
- tests/setup/i18n-setup.ts
- tests/unit (macContactHandlers tests trimmed; writeback test extended; IPC contract snapshot regenerated)
- tests/e2e/settings/settings-integrations-apple-contacts.spec.ts

Modified:

- src/services/kg/sync/SyncEngine.ts
- src/services/kg/sync/SyncConnector.types.ts
- src/services/kg/sync/SyncStatusRepository.ts
- src/plugins/apple-contacts/services/AppleContactsWriteBack.ts
- src/plugins/apple-contacts/native/MacContactsBridge.ts
- src/plugins/apple-contacts/native/MockAppleChangeHistoryBridge.ts
- src/plugins/apple-contacts/sync/composeAppleSyncEngine.ts
- src/plugins/apple-contacts/index.ts
- src/plugins/core/types.ts
- src/plugins/core/PluginContextFactory.ts
- src/services/kg/EntityServiceFacade.ts (deleted-event emit)
- native/mac/ContactsHelper/Sources/main.swift
- tests/unit/services/kg/sync/fakes/FakeStatusStore.ts
- tests/unit/services/kg/sync/contract/graph-delta.contract.test.ts
- tests/unit/services/kg/sync/contract/apple-change-history.contract.test.ts
- tests/unit/plugins/core/PluginContextFactory.test.ts
- tests/unit/plugins/apple-contacts/AppleContactsPlugin.test.ts
- (EntityServiceFacade test file — deleted-event coverage)
