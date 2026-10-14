---
status: done
baseline_revision: 29c43d9e9c2a16a021f610e84630faa451e556c0
review_loop_iteration: 0
followup_review_recommended: true
final_revision: bcfb3245a52f21782dcb48c654503105e3e03ace
---

# Story 53.3: Provider Contract Fixtures — Engine Proven Against Both Shapes

Status: Done
baseline_revision: 29c43d9e9c2a16a021f610e84630faa451e556c0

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

- [x] **Task 1 — Graph-delta fixture** (AC: 1, 3, 4, 5, 6)
  - [x] 1.1 `tests/unit/services/kg/sync/fixtures/FakeGraphDeltaConnector.ts` implementing `SyncConnector`. Model per-folder deltas (multiple logical folders → merged `ident` stream), paged `nextLink` walking, duplicate/replayed entities, `@removed` tombstones, and a mid-stream `410` that resets to an empty token. Provide a fluent script API (`.folder('a').page([...]).removed(id).throw410After(n)`).
  - [x] 1.2 Translate Graph shapes into `ConnectorEvent` (`kind`, `ident`, `remoteRef`, `remoteVersion`, `payload`) — deletes carry only `ident`.

- [x] **Task 2 — Apple change-history fixture** (AC: 2, 3, 4, 5, 6)
  - [x] 2.1 `tests/unit/services/kg/sync/fixtures/FakeAppleChangeHistoryConnector.ts` implementing `SyncConnector`. Model coalesced add/update/delete events, identifier-only delete tombstones, `DropEverythingEvent` (empty/expired token → full enumeration), and `changeHistoryExpired`/`invalidAnchor` errors. Emit `{ events[], newToken }` and translate into `ConnectorEvent`.
  - [x] 2.2 Mirror the real bridge output shape (`ChangeEvent { type: 'add'|'update'|'delete', contact_id, contact }` from `native/mac/ContactsHelper/Sources/main.swift`) so the fixture is faithful to what 53.5 will actually receive.

- [x] **Task 3 — Scenario matrix tests** (AC: 3, 4, 5, 6, 7)
  - [x] 3.1 `tests/unit/services/kg/sync/contract/graph-delta.contract.test.ts` — replays, tombstone propagation, `410` mid-stream → resync, resync produces zero duplicates / zero data loss, StorageEmpty distinction, one-conflict-under-replay.
  - [x] 3.2 `tests/unit/services/kg/sync/contract/apple-change-history.contract.test.ts` — coalesced events, identifier-only deletes, `DropEverything` → full enumeration, expired token → resync, zero-dup/zero-loss, StorageEmpty distinction, one-conflict-under-replay.
  - [x] 3.3 `tests/unit/services/kg/sync/contract/resync-first.contract.test.ts` — assert initial == post-410 == post-drop take the same reconciliation branch (shared spy).
  - [x] 3.4 Preserve local-only KG data across resync (guarded mark-and-sweep, not wipe): seed a local-only item with no remote counterpart; assert it survives a resync.

- [x] **Task 4 — Engine adjustments the fixtures expose** (AC: 4, 5)
  - [x] 4.1 If AC4 (single reconciliation path) or AC5 (resync vs StorageEmpty) reveals the engine can't satisfy the contract, make the **minimal provider-agnostic** change to `SyncEngine.ts` (e.g. accept a `resyncSignal`/`dropEverything` flag on the event stream). Keep it provider-neutral — this is exactly the "find it now" purpose of ADR-E2.
  - [x] 4.2 Any engine change ships with its own unit test and is reflected back into the generic 53.1 fakes.

- [x] **Task 5 — Contract documentation pointer** (AC: 8)
  - [x] 5.1 Header docblock on each fixture: "Provider contract fixture (ADR-E2). Real connectors (Apple 53.5, Outlook Epic 54) must pass this scenario matrix without modifying SyncEngine.ts."
  - [x] 5.2 One-line pointer comment in `src/services/kg/sync/SyncEngine.ts` referencing the contract test directory. Do NOT create new markdown docs proactively (project guideline) — a code comment suffices.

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

- Epic source: `_bmad-output/planning-artifacts/epics/epic-53-shared-sync-core-apple-delta.md` § "Story 53.3" (lines 644–656), ADR-E2 (line 252), FR-AR23 (line 69).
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

   **Resolved (review pass, post-AC1-AC6 hardening):** option (a), implemented as `SyncConnector.isFullResync(): boolean` (`src/services/kg/sync/SyncConnector.types.ts`), not a sentinel event. Both Graph `410 Gone`/`syncStateNotFound` and Apple `changeHistoryExpired`/`changeHistoryInvalidAnchor`/`DropEverythingEvent` are modeled uniformly as: the connector THROWS (or, for Apple `DropEverything`, silently switches mode) out of/around `listChanges()`, the caller RE-RUNS the engine, and `isFullResync()` reports `true` on that re-run — initial sync and resync are the SAME code path (no separate "reimport" branch), confirmed by `tests/unit/services/kg/sync/contract/resync-first.contract.test.ts`'s non-trivial three-trigger equivalence test (initial empty-token / post-410 / post-DropEverything all produce an identical reconciliation trace, including the guarded sweep of an omitted item). This is documented in both fixtures' docblocks (`FakeGraphDeltaConnector.ts`, `FakeAppleChangeHistoryConnector.ts`) as the recovery contract Story 53.5/Epic 54's real connectors must follow.

2. **Blocking-suite runtime budget.** The scenario matrix is large; confirm these belong in the unit blocking suite vs. a tagged integration project (`vitest` named-project includes — MEMORY.md). (Recommended: unit blocking; they are pure and fast.)
3. **Folder merging semantics for Graph.** Confirm the engine treats per-folder deltas as one flat `(source, ident)` space (folder id folded into `remoteRef`) rather than per-folder status partitions — this affects how Epic 54 persists `deltaLink` per folder. (Recommended: flat ident space; folder is connector-side bookkeeping.)

## Dev Agent Record

### Agent Model Used

claude-sonnet-5 (via personalflow-backend)

### Debug Log References

- `npx vitest run tests/unit/services/kg/sync` — 14 test files / 94 tests passed (see Completion Notes).
- `npx tsc --noEmit -p tsconfig.json` — no errors.
- `npx eslint src/services/kg/sync --max-warnings=0` — clean (note: `tests/` is globally ignored by `eslint.config.js`'s `ignores` list, so the fixtures/contract tests are not separately lintable; ran anyway on the untouched `src/services/kg/sync` scope to confirm no regressions).

### Completion Notes List

- Task 4 (the `isFullResync()` provider-neutral seam on `SyncConnector`/`SyncEngine`) was already complete in the working tree before this pass (per the story brief); it was left untouched and reused as-is — no additional engine changes were needed. The fixtures/contract-test matrix confirmed the existing seam is sufficient for both provider shapes (AC4/AC5) without any Graph- or Apple-specific engine branching.
- `FakeGraphDeltaConnector` (Task 1): fluent `.folder(name).page(entries).removed(id).throw410After(n).finalToken(token)` API. Starts in full-resync mode (mirrors "initial sync == resync with empty deltaLink"). Maintains a `remoteTruth` map (the account's current state) updated at _script time_, decoupled from the per-run incremental `drainQueue` — so a post-410 full enumeration always reflects the CURRENT truth, never merely "whatever didn't get drained yet." `throw410After` throws `Graph410Error` mid-page-walk and flips the connector into full-resync mode for the _next_ `listChanges()` call; the engine's own `drainRemote` (unchanged) propagates the exception so nothing commits on the failed run.
- `FakeAppleChangeHistoryConnector` (Task 2): fluent `.change({type,contact_id,contact}).delete(id).dropEverything().expireToken(code).finalToken(token)` API. Exports a standalone, pure `translateAppleChangeResult()` mirroring the _exact_ Swift `ChangeResult`/`ChangeEvent` shape from `native/mac/ContactsHelper/Sources/main.swift` (`token`, `full_sync`, `changes[]`, `contacts[]`; `type: 'add'|'update'|'delete'`, `contact_id`, `contact`), so Story 53.5's real connector can import and reuse this translator verbatim instead of re-deriving it. Since Apple has no per-contact revision stamp (unlike Graph's `changeKey`), `remoteVersion` is derived from `contentHash(payload)` — `isChanged()` then reduces to "did the content actually change," matching what `CNChangeHistory` already guarantees. Two distinct resync triggers are modeled, deliberately different from Graph's exception-based 410: `dropEverything()` succeeds (no throw) and performs the full enumeration on the very next call; `expireToken()` throws `AppleChangeHistoryError` immediately (before any enumeration), with the full enumeration deferred to the call _after_ that — proving AC4's "same branch regardless of provider mechanic" claim needs to hold across both a throwing and a non-throwing trigger.
- Contract tests (Task 3): `graph-delta.contract.test.ts` and `apple-change-history.contract.test.ts` each cover idempotent replays, tombstone propagation + status-row GC (a 3rd engine run is needed to actually GC the row, since tombstoning and GC are separate decision-table branches), the 410/expired-token → resync path with zero duplicate writes and zero data loss (a seeded local-only item survives and gets _uploaded_, never swept), the StorageEmpty-vs-legitimate-resync distinction (a real 410/DropEverything proceeds; a same-shape "everything reports gone" with NO resync signal still aborts, reusing a second isolated engine/store pair per test to avoid interference), and AC6 (both-changed-different recorded once, refreshed — never duplicated — across a provider replay). `resync-first.contract.test.ts` proves AC4 by capturing a `ReconciliationTrace` (applied/skipped/conflicts/aborted counts + `vi.spyOn`-captured write/tombstone idents on the connector-agnostic `LocalStore`) for: (a) a Graph initial sync vs. an Apple initial sync (both empty-token full-resyncs) — asserted structurally identical; (b) a Graph post-410 resync vs. an Apple post-DropEverything resync vs. a plain 53.1 `FakeConnector`'s ordinary no-op repeat run with NO resync signal at all — all three asserted structurally identical, which is the concrete proof that "resync" is not a separate reimport routine but literally the same decision table an everyday unchanged run takes.
- All contract-test scenarios drive the engine through sequential `run()` calls against organically-built base snapshots (never hand-seeded `SyncStatusRow`s) so the tests exercise real end-to-end convergence rather than isolated per-branch unit assertions (that isolated-branch style is already covered by the pre-existing `SyncEngine.decision-table.test.ts` etc.).
- `tests/` is a global ESLint ignore in this repo (`eslint.config.js`), so the new fixtures/contract tests are not independently lintable; they were still written to the same conventions as the neighboring lintable `src/services/kg/sync/*` files (SPDX header, explicit `.sort()` comparators, no wall clocks).

### File List

**Created:**

- `tests/unit/services/kg/sync/fixtures/FakeGraphDeltaConnector.ts`
- `tests/unit/services/kg/sync/fixtures/FakeAppleChangeHistoryConnector.ts`
- `tests/unit/services/kg/sync/contract/graph-delta.contract.test.ts`
- `tests/unit/services/kg/sync/contract/apple-change-history.contract.test.ts`
- `tests/unit/services/kg/sync/contract/resync-first.contract.test.ts`

**Pre-existing, unmodified by this pass (Task 4, already done):**

- `src/services/kg/sync/SyncEngine.ts`
- `src/services/kg/sync/SyncConnector.types.ts`
- `tests/unit/services/kg/sync/fakes/FakeConnector.ts`
- `tests/unit/services/kg/sync/SyncEngine.resync-seam.test.ts`

## Review Triage Log

### 2026-07-13 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 7: (high 3, medium 3, low 1)
- defer: 2
- reject: 1
- addressed_findings:
  - `[high]` `[patch]` AC4 "same code path" test was degenerate (resync re-enumerated only unchanged content, so the guarded-sweep branch was never taken — passed even with the sweep deleted). Rewrote `resync-first.contract.test.ts` to drive a non-trivial resync (a dropped item that must be swept→tombstoned + an unchanged item + a local-only survivor) across all three triggers (initial / post-410 / post-DropEverything). Mutation-proven: commenting the engine sweep branch now fails this test.
  - `[high]` `[patch]` Mislabeled false-green in `SyncEngine.resync-seam.test.ts` (a test named for "still trips the StorageEmpty rail with no resync signal" asserted `aborted === null`). Rewrote to actually drive `now.remote → 0` with `isFullResync:false` and assert `aborted.reason === 'storage-empty'`, plus an honest positive counterpart proving the same drop is swept when `isFullResync:true` — so the seam is the sole distinguishing signal.
  - `[high]` `[patch]` Production null-deref: the exported `translateAppleChangeEvent`/`translateAppleChangeResult` (imported verbatim by Story 53.5's real connector) dereferenced `event.contact` on add/update. Added a null-contact guard + a regression test (a null-payload add no longer throws).
  - `[medium]` `[patch]` AC6 "exactly ONE open conflict" only asserted `recordCalls.length === 2` (raw invocation count), never the open-row count — a real sink that INSERTed per call would have passed while producing N duplicates. Added `FakeConflictSink.countOpen(source)` and asserted it equals 1 in both provider contract tests.
  - `[medium]` `[patch]` Token round-trip / cursor-hold was never asserted. Added assertions that `summary.newToken` equals the scripted `finalToken` after a clean run and is withheld after a 410/expired rejection or StorageEmpty abort (the engine only advances the token when `failed === 0`).
  - `[medium]` `[patch]` Graph fixture paging/folder-merge fidelity: the fixture started in full-resync mode so per-folder `nextLink` paging + replay + flat-ident merge were only ever hit on incremental runs. Added an incremental multi-folder/multi-page test with an id repeated across pages and folders asserting last-write-wins; made `throw410After` fireable mid full-resync and reject `n < 1`.
  - `[low]` `[patch]` Documented the token-expiry recovery contract in both fixture docblocks (expiry throws out of `listChanges`; caller re-runs; `isFullResync()` true on the re-run — initial-sync == resync, same path) and a note that Graph incremental events are emitted `kind:'updated'` because the engine is kind-agnostic. Resolved Open Question 1 in the spec accordingly.

## Auto Run Result

Status: done

**Summary.** Completed Story 53.3 — the ADR-E2 provider contract guard. Built two faithful fake connector fixtures (Microsoft Graph per-folder delta; Apple `CNChangeHistory`) implementing the Story-53.1 `SyncConnector`, and three blocking contract test suites proving the shared engine converges for idempotent replays, tombstone propagation + status-row GC, resync-from-empty (zero duplicates / zero data loss, local-only survivors preserved), the StorageEmpty-vs-legitimate-resync distinction, resync-first single-code-path equivalence, and exactly-one-open-conflict under provider replay. The engine's provider-neutral `isFullResync` seam (built in a prior pass) satisfied the full matrix — no provider-specific engine branches were introduced. A review pass then hardened the suite from "green" to "actually guards" (see Triage Log), verified by a sweep-branch mutation that now fails 4 tests.

**Files changed (relative to worktree root):**

- `tests/unit/services/kg/sync/fixtures/FakeGraphDeltaConnector.ts` — new: scriptable Graph delta fixture (folders, pages, replays, `@removed`, mid-stream 410 → empty token).
- `tests/unit/services/kg/sync/fixtures/FakeAppleChangeHistoryConnector.ts` — new: scriptable Apple change-history fixture + exported `translateAppleChangeResult` mirroring the real Swift bridge shape (now null-safe).
- `tests/unit/services/kg/sync/contract/graph-delta.contract.test.ts` — new: Graph scenario matrix.
- `tests/unit/services/kg/sync/contract/apple-change-history.contract.test.ts` — new: Apple scenario matrix.
- `tests/unit/services/kg/sync/contract/resync-first.contract.test.ts` — new: initial == post-410 == post-drop equivalence via a non-trivial resync.
- `tests/unit/services/kg/sync/SyncEngine.resync-seam.test.ts` — engine-seam unit proof (glitch-aborts vs legitimate-resync-sweeps).
- `tests/unit/services/kg/sync/fakes/FakeConnector.ts` / `FakeConflictSink.ts` — generic fakes reflect the `isFullResync` seam; `countOpen()` helper.
- `src/services/kg/sync/SyncEngine.ts` / `SyncConnector.types.ts` — provider-neutral `isFullResync` seam + contract-pointer docblock (from the prior implement pass; unchanged by review).

**Review findings breakdown:** 7 patches applied (3 high, 3 medium, 1 low), 2 deferred (engine hardening against a lying/transient-empty resync connector; Apple empty-token→full_sync fixture round-trip), 1 rejected as noise.

**Verification:** `npx vitest run tests/unit/services/kg/sync` → 14 files, 99 tests passing. `npx tsc --noEmit -p tsconfig.json` → no errors. `eslint src/services/kg/sync --max-warnings=0` → clean (`tests/` is globally ESLint-ignored per project config; test files follow the same conventions). Mutation proof: disabling the engine sweep branch fails 4 tests including the AC4 and seam guards, confirming they are non-degenerate.

**Follow-up review recommended:** true — the pass rewrote two safety-critical guard tests and touched production-bound translator code; an independent read is warranted.

**Residual risks:** (1) The engine trusts the `isFullResync` signal unconditionally — a mis-behaving connector that reports a full resync while transiently returning empty would mass-sweep with the StorageEmpty rail intentionally disabled (deferred: needs an explicit `confirmsGenuineEmpty`/guard, out of this story's spec'd scope). (2) Fixtures are fidelity models, not the real Graph/Apple wire; Stories 53.5 / Epic 54 must run their real connectors against this same matrix (that is the AC8 contract).
