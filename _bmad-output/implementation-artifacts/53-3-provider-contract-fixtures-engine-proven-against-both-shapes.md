# Story 53.3: Provider Contract Fixtures — Engine Proven Against Both Shapes

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a maintainer about to build two connectors on this engine,
I want the engine exercised against realistic Apple and Graph event streams,
so that Epic 54 never needs to reopen core files.

**Epic context:** This is the **ADR-E2 risk guard**. Stories 53.1 (engine) and 53.2 (conflicts) built the shared core against generic in-memory fakes. Story 53.3 hardens it against the two _real_ provider shapes — Microsoft Graph per-folder delta and Apple `CNChangeHistory` — as **fake connector fixtures**, and proves every hard scenario converges: idempotent replays, `@removed` / tombstone propagation, `410 Gone` mid-stream, `DropEverythingEvent`, expired token → resync-from-empty producing **zero duplicates and zero data loss** (FR-AR23). Initial sync and post-410/post-drop resync must execute the **same code path** (resync-first design). These contract tests run in the **blocking CI suite**. The payoff: Epic 54 (Outlook) and Stories 53.4/53.5 (Apple) drop in real connectors without editing `SyncEngine.ts`.

**Audience:** Test/maintainer story. No production runtime behavior changes except any small engine adjustments the fixtures expose (which is the point — find them now, not in Epic 54). No native code, no renderer.

## Acceptance Criteria

1. **AC1 — Fake Graph-delta connector fixture.** A `FakeGraphDeltaConnector` implements `SyncConnector` (53.1) and models Microsoft Graph delta semantics: **per-folder deltas**, entities that **repeat / replay** across pages (no ordering guarantee), `@removed` **tombstones**, and a `410 Gone` / `syncStateNotFound` raised **mid-stream** that hands back a fresh empty-token URL. It walks `nextLink` pages and exposes a final `deltaLink`-style token. Scriptable per test.

2. **AC2 — Fake Apple change-history connector fixture.** A `FakeAppleChangeHistoryConnector` implements `SyncConnector` and models `CNChangeHistory` semantics: **coalesced** add/update/delete events (the system collapses redundant events), delete = **identifier-only tombstone**, a `DropEverythingEvent` (empty/expired token) that means "full enumeration follows", and an **expired-token error** (`changeHistoryExpired` / `changeHistoryInvalidAnchor`). Emits `{ events[], newToken }` shaped translation into the engine's `(created|updated|deleted, ident, payload)` stream.

3. **AC3 — Full sync loops converge for every scenario (FR-AR23).** The engine, run against each fixture through complete sync loops, converges to the correct final state for: (a) **idempotent replays** — the same/duplicated events applied twice yield identical state with no extra writes; (b) **tombstone propagation** — `@removed` / Apple delete removes the item on the other side and GCs the status row; (c) **resync-from-empty-token** — after token loss, a full re-enumeration produces **zero duplicate entities and zero data loss** (local-only KG data survives; upsert-by-stable-id + guarded mark-and-sweep, never wipe-and-reimport).

4. **AC4 — Resync-first: initial sync == post-410 == post-drop, same code path.** The test suite asserts that the code path taken for an **initial sync** (empty token) is byte-for-byte the same as the path taken after a Graph `410` and after an Apple `DropEverything`. There is no separate "reimport" routine. Assert via a shared spy/counter that the same `run()` reconciliation branch executes in all three cases.

5. **AC5 — StorageEmpty rail is NOT tripped by a legitimate resync.** A resync-from-empty-token (which transiently looks like "one side has a fresh full list") must be distinguishable from the StorageEmpty glitch (NFR-AR4, 53.1 AC7). The fixtures prove: a real drop/410 → full enumeration proceeds; a genuine "side went empty while status non-empty and NO resync signal" → aborts. If the engine cannot currently tell these apart, 53.3 surfaces the gap and the engine gains a resync-signal input (small, provider-agnostic).

6. **AC6 — Both-changed-different still produces conflicts under provider replay.** Feed each fixture a both-sides-changed scenario interleaved with replays/tombstones; assert exactly ONE open `sync_conflicts` row results (53.2 idempotency holds under replay), not N duplicates.

7. **AC7 — Contract tests run in the blocking CI suite.** These tests are placed in the standard blocking unit/integration path (not the separate non-blocking coverage job), are native-module-free, and gate merges. Name/locate them so a maintainer immediately recognizes them as the ADR-E2 contract guard.

8. **AC8 — Fixtures are the Epic 54 / 53.5 contract, documented as such.** A short header comment (and a one-line pointer in the sync module) states these fixtures are the provider contract: any real connector (Apple 53.5, Outlook 54) MUST pass the same scenario matrix, and Epic 54 MUST NOT modify `SyncEngine.ts` to make its connector pass.

## Tasks / Subtasks

- [ ] **Task 1 — Graph-delta fixture** (AC: 1, 3, 4, 5, 6)
  - [ ] 1.1 `tests/unit/services/kg/sync/fixtures/FakeGraphDeltaConnector.ts` implementing `SyncConnector`. Model per-folder deltas (multiple logical folders → merged `ident` stream), paged `nextLink` walking, duplicate/replayed entities, `@removed` tombstones, and a mid-stream `410` that resets to an empty token. Provide a fluent script API (`.folder('a').page([...]).removed(id).throw410After(n)`).
  - [ ] 1.2 Translate Graph shapes into `ConnectorEvent` (`kind`, `ident`, `remoteRef`, `remoteVersion`, `payload`) — deletes carry only `ident`.

- [ ] **Task 2 — Apple change-history fixture** (AC: 2, 3, 4, 5, 6)
  - [ ] 2.1 `tests/unit/services/kg/sync/fixtures/FakeAppleChangeHistoryConnector.ts` implementing `SyncConnector`. Model coalesced add/update/delete events, identifier-only delete tombstones, `DropEverythingEvent` (empty/expired token → full enumeration), and `changeHistoryExpired`/`invalidAnchor` errors. Emit `{ events[], newToken }` and translate into `ConnectorEvent`.
  - [ ] 2.2 Mirror the real bridge output shape (`ChangeEvent { type: 'add'|'update'|'delete', contact_id, contact }` from `native/mac/ContactsHelper/Sources/main.swift`) so the fixture is faithful to what 53.5 will actually receive.

- [ ] **Task 3 — Scenario matrix tests** (AC: 3, 4, 5, 6, 7)
  - [ ] 3.1 `tests/unit/services/kg/sync/contract/graph-delta.contract.test.ts` — replays, tombstone propagation, `410` mid-stream → resync, resync produces zero duplicates / zero data loss, StorageEmpty distinction, one-conflict-under-replay.
  - [ ] 3.2 `tests/unit/services/kg/sync/contract/apple-change-history.contract.test.ts` — coalesced events, identifier-only deletes, `DropEverything` → full enumeration, expired token → resync, zero-dup/zero-loss, StorageEmpty distinction, one-conflict-under-replay.
  - [ ] 3.3 `tests/unit/services/kg/sync/contract/resync-first.contract.test.ts` — assert initial == post-410 == post-drop take the same reconciliation branch (shared spy).
  - [ ] 3.4 Preserve local-only KG data across resync (guarded mark-and-sweep, not wipe): seed a local-only item with no remote counterpart; assert it survives a resync.

- [ ] **Task 4 — Engine adjustments the fixtures expose** (AC: 4, 5)
  - [ ] 4.1 If AC4 (single reconciliation path) or AC5 (resync vs StorageEmpty) reveals the engine can't satisfy the contract, make the **minimal provider-agnostic** change to `SyncEngine.ts` (e.g. accept a `resyncSignal`/`dropEverything` flag on the event stream). Keep it provider-neutral — this is exactly the "find it now" purpose of ADR-E2.
  - [ ] 4.2 Any engine change ships with its own unit test and is reflected back into the generic 53.1 fakes.

- [ ] **Task 5 — Contract documentation pointer** (AC: 8)
  - [ ] 5.1 Header docblock on each fixture: "Provider contract fixture (ADR-E2). Real connectors (Apple 53.5, Outlook Epic 54) must pass this scenario matrix without modifying SyncEngine.ts."
  - [ ] 5.2 One-line pointer comment in `src/services/kg/sync/SyncEngine.ts` referencing the contract test directory. Do NOT create new markdown docs proactively (project guideline) — a code comment suffices.

## Dev Notes

### This is a test story, but it can change the engine — on purpose

53.3 is the ADR-E2 guarantee that Epic 54 will not reopen core files. The right outcome is either "engine already satisfies both shapes" (great) or "engine needed one small provider-agnostic seam, added now." Both are success. What is NOT allowed: making a fixture pass by teaching the engine an Apple-specific or Graph-specific trick — that defeats the contract. Keep every engine change provider-neutral.

### Faithfulness to the real shapes

- **Graph** (reference doc §2 "Outlook: Microsoft Graph delta query"): per-folder `contacts/delta`, `@odata.nextLink` paging → final `@odata.deltaLink`; creates = full resource, updates = id + changed props, deletes = `@removed`; **no ordering, entities repeat → "must be prepared for replays"**; `410 Gone`/`syncStateNotFound` guaranteed, with an empty-token URL in `Location`; **initial sync == resync**. Model all of these.
- **Apple** (reference doc §2 "Apple: CNChangeHistoryFetchRequest"; real output in `native/mac/ContactsHelper/Sources/main.swift` `handleGetChanges`/`ChangeEvent`/`ChangeResult`): empty token → `DropEverything` + full enumeration; Add/Update/Delete (delete = identifier-only); system coalesces; `changeHistoryExpired`/`invalidAnchor` → clear token + resync. The current Swift returns `{ token, full_sync, changes[], contacts[] }` — shape the fixture's translation layer to match so 53.5's real connector reuses it.

### Reuse the 53.1 fakes' scripting design

53.1 built `FakeConnector`/`FakeLocalStore` with a scriptable event API and TODO hooks for these exact vocabularies. Extend that design rather than inventing a parallel harness. The `FakeGraph*` and `FakeApple*` connectors are specializations that emit the same `ConnectorEvent` stream the engine already consumes.

### Zero duplicates / zero data loss — the assertions that matter most

Resync is "pure reconciliation — upsert by stable source id + guarded mark-and-sweep — never wipe-and-reimport" (FR-AR23, reference doc invariant #3). The killer test: seed local state (including a local-only item with no remote match), trigger token loss, run resync, assert (a) no entity is duplicated, (b) no remote-matched entity is lost, (c) the local-only item survives (mark-and-sweep is guarded by StorageEmpty + only sweeps items the source claims to own). This is where wipe-and-reimport implementations destroy user data — prove we don't.

### Testing strategy / CI placement

- Native-module-free; mock the db handle; pure fixtures. These are **blocking** CI tests (AC7) — put them in the standard unit/integration path, not the non-blocking coverage job (project-context: never `--coverage` on blocking suites; keep these deterministic).
- Explicit `.sort()` comparators (S2871). No wall clocks anywhere.
- Name the directory `contract/` and the files `*.contract.test.ts` so their role is unmistakable.

### What this story does NOT do

- ❌ No real Apple/Outlook connector, no native addon — 53.4/53.5, Epic 54.
- ❌ No renderer, no IPC.
- ❌ No provider-specific engine branches — only provider-neutral seams if needed.
- ❌ No new markdown docs — code comments only.

### Project Structure Notes

Files to CREATE:

- `tests/unit/services/kg/sync/fixtures/FakeGraphDeltaConnector.ts`
- `tests/unit/services/kg/sync/fixtures/FakeAppleChangeHistoryConnector.ts`
- `tests/unit/services/kg/sync/contract/graph-delta.contract.test.ts`
- `tests/unit/services/kg/sync/contract/apple-change-history.contract.test.ts`
- `tests/unit/services/kg/sync/contract/resync-first.contract.test.ts`

Files to UPDATE (only if the contract exposes a gap):

- `src/services/kg/sync/SyncEngine.ts` — minimal provider-agnostic seam for resync-signal / drop-everything (AC4/AC5), with a test.
- `src/services/kg/sync/SyncConnector.types.ts` — a provider-neutral resync/drop flag on `ConnectorEvent` or the connector capabilities, if needed.
- `tests/unit/services/kg/sync/fakes/*` — reflect any new seam back into the generic fakes.

### References

- Epic source: `_bmad-output/planning-artifacts/epics.md` § "Story 53.3" (lines 644–656), ADR-E2 (line 252), FR-AR23 (line 69).
- Provider semantics: `docs/05-implementation/2026-07-02-reference-implementations-contact-sync.md` §2 (Graph delta; Apple CNChangeHistory; cross-cutting invariant #3 resync-first).
- Real Apple change output to mirror: `native/mac/ContactsHelper/Sources/main.swift` (`handleGetChanges`, `ChangeEvent`, `ChangeResult`).
- Engine + generic fakes: `_bmad-output/implementation-artifacts/53-1-...md` (Task 6 fakes with TODO hooks for these vocabularies).
- Conflict idempotency under replay: `_bmad-output/implementation-artifacts/53-2-conflicts-as-first-class-data.md` (AC2).

## Previous Story Intelligence (from 53.1 + 53.2)

- **Fakes were built to grow into this.** 53.1 Task 6 explicitly designed `FakeConnector`/`FakeLocalStore` with a scriptable API and TODO hooks for Graph-delta and Apple-change-history vocabularies. 53.3 is the cash-out — specialize, don't rebuild.
- **`ConnectorEvent` is the single translation target.** Everything (Graph `@removed`, Apple delete tombstone, coalesced updates) becomes `{ kind, ident, remoteRef?, remoteVersion?, payload? }`. If a provider shape doesn't map cleanly, that's an engine-seam finding (AC4/AC5), not a per-provider engine branch.
- **Conflict recording is idempotent under replay (53.2 AC2).** AC6 here re-verifies it end-to-end through the provider fixtures — one open conflict, not N.
- **Base-snapshot advance + supersession (53.2).** Resync scenarios must not orphan open conflicts; assert supersession fires when resync converges an item.
- **No-wall-clock + per-item-commit discipline (53.1).** Carry into every contract test; frozen-clock assertions still hold.
- **StorageEmpty rail (53.1 AC7) needs a resync exception (AC5 here).** This is the most likely engine seam 53.3 will surface — a legitimate drop/410 resync must not read as a mass-delete glitch.

## Open Questions for Architect (resolve before merging the story PR)

1. **Resync signal representation.** If AC4/AC5 require an engine seam, should "this is a resync / drop-everything, full enumeration follows" be (a) a flag on the event stream, (b) a connector capability + a sentinel event, or (c) inferred from an empty starting token? (Recommended: an explicit `dropEverything` sentinel event in the stream — matches both Apple `DropEverythingEvent` and Graph `410`-then-empty-token, keeps the engine provider-neutral.)
2. **Blocking-suite runtime budget.** The scenario matrix is large; confirm these belong in the unit blocking suite vs. a tagged integration project (`vitest` named-project includes — MEMORY.md). (Recommended: unit blocking; they are pure and fast.)
3. **Folder merging semantics for Graph.** Confirm the engine treats per-folder deltas as one flat `(source, ident)` space (folder id folded into `remoteRef`) rather than per-folder status partitions — this affects how Epic 54 persists `deltaLink` per folder. (Recommended: flat ident space; folder is connector-side bookkeeping.)

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
