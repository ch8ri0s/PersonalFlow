---
title: 'Lot O: dedup blocking keys stay fresh on every write path (DW-301, 302, 303, 304, 305)'
type: 'bugfix'
created: '2026-11-25'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'e65ba9893c7d48352028d086d3e12a9966d7c289'
context:
  - '{project-root}/src/services/kg/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** After DW-282, creating or editing a contact through the facade keeps its blocking keys in `contact_blocking_keys` current. Five other paths leave them stale or skip the duplicate check:

- **DW-301:** a merge (review queue, field-selection merge, or sweep auto-merge) and its undo do not re-key the survivor or the restored contacts.
- **DW-302:** an Apple engine run that updates or tombstones an existing contact's source record does not re-key it.
- **DW-303:** a group queued by the background check after a facade create is not announced to the renderer.
- **DW-304:** the headless MCP server never runs the automatic duplicate check.
- **DW-305:** Apple-created ids drained before `setContactDedupChecker` runs at startup are dropped.

**Approach:** Add the missing re-key, announcement and wiring calls, reusing the existing best-effort pattern `ContactWorkflowFacade.recordBlockingKeys` and the stored-state `BlockingKeyService`.

Split decision (user, 2026-11-25): DW-298, DW-299 and DW-300 move to a later lot, because they depend on two decisions now recorded in the ledger:

- The primary Email/Phone entity wins over properties.
- The full sweep switches to stored state, validated by `merge-sensitivity`.

This lot does not change how keys are computed.

## Boundaries & Constraints

**Always:**

- **DW-301:**
  - After a successful `mergeEntities` and `mergeWithFieldSelections` commit, call `recomputeForEntity(survivorId)`. After a successful `undoMerge`, re-key the survivor and every restored id.
  - Each call is best-effort: log, never throw, never inside an open transaction.
  - The merged-away (soft-deleted) loser must stop matching as a candidate. Remove its `contact_blocking_keys` row on merge (and recompute it on undo), unless the candidate path already excludes non-current entities. Verify this and record it in Implementation Notes.
  - The stored-state `BlockingKeyService` is an optional dependency of `EntityMergeService`, given through its options or deps object. Every construction site passes it where a database is available.
- **DW-302:**
  - When `AppleLocalStore.write` updates an existing contact, and when `tombstone` changes one, its entity id is collected. After the run, those ids are re-keyed through a new `ContactDedupPort.rekeyContacts(ids)`.
  - Re-key only; no duplicate check for updated contacts.
  - Each id is isolated, so one failure does not drop the others.
- **DW-303:**
  - When `runBackgroundDuplicateCheck` queues a group (`queued > 0`), it emits the same graph-change event the Apple port emits (`contactDedupWiring.ts:89-97`), through an optional `graphChangePort`. It emits only after the queue write has committed.
  - Verify that the renderer consumer the Apple event reaches does refetch the Duplicates queue or badge. If it does not, record it as a finding; do not invent a new event.
- **DW-304:** `headlessInit` builds a `HistoricalDedupSweep` the way `workflow-services.ts` does, sets it on its `DuplicateDetectionService`, and calls `contactWorkflowService.setDuplicateDetectionService(...)`, but only when the database is writable. Headless has no graph-change port, so headless-queued groups appear on the app's next fetch. That limit is accepted.
- **DW-305:**
  - While the checker is null, the Apple dedup port buffers the drained ids instead of discarding them, deduplicated and with a size cap.
  - `setContactDedupChecker` flushes the buffer once.
  - A test reproduces the startup gap.
- Tests cover every item. Ledger:
  - Close DW-301 to DW-305.
  - Add `decision:` lines to DW-298 and DW-300 with the user's 2026-11-25 answers.
  - Tag DW-299 as dependent on DW-298.
  - Use DW-338 or higher for any new entry.

**Never:**

- Do not change `loadStoredFields`, key normalisation, `DeduplicationConfig` thresholds or merge semantics in `MergeOperationsService`.
- Do not route Apple-updated ids through `checkNewContacts`.
- Do not wire the check on a read-only headless database.

</frozen-after-approval>

## Code Map

- `src/services/kg/workflows/EntityMergeService.ts` -- `mergeEntities` (commit :275, post-commit tap :284), `mergeWithFieldSelections` (commit ~:593, tap :599), `undoMerge` (:402). Re-key goes next to the taps, after commit.
  - `HistoricalDedupSweep.attemptAutoMerge` (:515-540) calls `mergeEntities` outside any outer transaction (no `withTransaction` in that file), so the post-commit position holds.
- `src/services/kg/workflows/contactWorkflow/ContactWorkflowFacade.ts:238-253` `recordBlockingKeys` -- the best-effort pattern to copy.
- `createStoredStateBlockingKeyService(db, sourceRecordRepo)` -- the factory to inject.
  - Construction sites of `EntityMergeService`: `workflow-services.ts`, `CoreServiceRegistry`, headless, and tests. Enumerate them with grep.
- `src/repositories/BlockingKeyRepository.ts` -- the candidate query at :122 has no `is_current` filter. The delete at :98 already exists; check who calls it.
- `src/plugins/apple-contacts/sync/AppleLocalStore.ts:134-169` (`write`, `existing.entityId`, upsert :162) and `:171-199` (`tombstone`).
  - `composeAppleSyncEngine.ts:318,403,466-470` (`createdIds`, `drainCreatedEntityIds`).
  - `src/plugins/apple-contacts/index.ts:454-456` (where the drained ids go to `ctx.contactDedup`).
  - `src/plugins/core/types.ts:405` (`ContactDedupPort`).
- `src/electron/initialization/contactDedupWiring.ts:64-70` (null-checker skip, DW-305), `:89-97` (graph-change emit to copy, DW-303), and the `setContactDedupChecker` site (`ElectronAdapter.ts:221`).
- `src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow.ts:711-756` (`runBackgroundDuplicateCheck`, queued log :735-740).
  - `workflow-services.ts:51,124` already has a `graphChangePort`.
- `src/mcp/headlessInit.ts:90-96,107` (the `DuplicateDetectionService` build and the read-only flag).
  - `workflow-services.ts:185-196` (how the sweep is built).
  - `ElectronAdapter.ts:201-221` (the reference wiring).
- Tests to extend:
  - `tests/unit/electron/initialization/contactDedupWiring.test.ts`
  - `tests/unit/plugins/apple-contacts/sync/composeAppleSyncEngine.test.ts`
  - `tests/unit/plugins/apple-contacts/AppleContactsPlugin.test.ts`
  - `tests/integration/ContactWorkflowService.blocking-key-tap.test.ts`
  - the `EntityMergeService` tests (no blocking-key re-key test exists yet)
  - `tests/integration/kg/dedup-edited-and-new-contacts.test.ts`

## Tasks & Acceptance

**Execution:**

- [x] `EntityMergeService` and its construction sites -- inject the stored-state key service; re-key after merge and undo; stop the loser from matching -- DW-301
- [x] Apple local store, composition, port types and wiring -- collect updated/tombstoned ids; add `rekeyContacts` -- DW-302
- [x] `ContactCreationWorkflow` and the facade wiring -- optional `graphChangePort`; emit on `queued > 0` -- DW-303
- [x] `headlessInit` -- sweep and duplicate-detection wiring when the database is writable -- DW-304
- [x] `contactDedupWiring` -- buffer and flush ids around the null checker -- DW-305
- [x] Tests for each item; ledger updates

**Acceptance Criteria:**

- **Merge:** given contacts A and B where the loser B holds an email A lacks, when B is merged into A, then A's `contact_blocking_keys` row carries B's email key. A new contact with that email finds A as a candidate and does not find B.
- **Undo:** after undo, both A and B are re-keyed from their restored state.
- **Apple update:** given an Apple run that adds an email to an existing contact's source record, then after the run that contact's key row holds the new email, and no duplicate check was triggered for it.
- **Announcement:** given a facade create whose background check queues a group, then a graph-change event in the Apple event's shape is emitted after the queue write.
- **Headless:** given headless init on a writable database, `contactWorkflowService` has a duplicate-detection service and the sweep is set. On a read-only database, neither is wired.
- **Startup gap:** given the Apple port receives created ids before the checker is set, when `setContactDedupChecker` runs, then `checkNewContacts` receives exactly those ids, once.

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: clean
- `npx vitest run tests/unit/electron/initialization tests/unit/plugins/apple-contacts tests/unit/services/kg/workflows tests/unit/mcp` -- expected: all pass
- `npm run test:integration -- tests/integration/ContactWorkflowService.blocking-key-tap.test.ts tests/integration/kg/dedup-edited-and-new-contacts.test.ts tests/integration/kg/merge-sensitivity.test.ts` -- expected: all pass
- `npm run check:repo-coverage && npm run check:circular` -- expected: clean

## Implementation Notes

- (Moved out of the frozen block during review: the implementer had appended these two notes to the Problem list.) **DW-302, no hold on the engine run:** the port's `rekeyContacts` yields with `setImmediate` before its synchronous SQLite work. The plugin's `void` hand-off therefore never holds the single-flight pass, even when a full resync touches every contact.
- **Ledger:** `depends_on:` (on DW-299) is not a field defined in `deferred-work-format.md`. No dependency field exists there, so it is informational only.

- **Shared re-key helper:** `deduplication/blocking/rekeyContacts.ts` re-keys each id from stored state and, when the id is no longer a current Contact, removes its key row through the new `BlockingKeyService.removeForEntity` (a thin wrapper over the existing, previously uncalled `BlockingKeyRepository.deleteByEntity`). Each id runs in its own try/catch: logged, never thrown. Both the merge service (DW-301) and the Apple port (DW-302) use it.
- **DW-301, loser exclusion verified:** `BlockingKeyRepository.getCandidates` has no `is_current` filter. `HistoricalDedupSweep` drops a non-current candidate only in `processPair` (`getContactRow`), after the per-contact `maxCandidates` cap, so stale loser rows could push real candidates out of the cap. The loser's row is therefore removed on merge. Undo recomputes every restored id, which writes its row back. `deleted_entity_id` in the undo result is the survivor (legacy field name).
- **DW-301, post-commit position:** the re-key runs after `safeExecute(withTransaction(...))` resolves successfully, in `mergeEntities`, `mergeWithFieldSelections` and `undoMerge`. None of their callers (IPC merge handlers, duplicates facade, `HistoricalDedupSweep.attemptAutoMerge`) wraps them in an outer transaction.
- **DW-301, wiring:** `workflow-services.ts` now builds one stored-state key service before the merge service and shares it with the sweep. `CoreServiceRegistry` builds its own, so headless inherits it. Test sites: `dedup-edited-and-new-contacts.test.ts` and `corpus-migration-sweep.integration.test.ts` pass it, and so does the new unit file `EntityMergeService.blockingKeyRekey.test.ts`. Some test sites do not pass it, since the re-key is optional and those suites don't assert keys: `kg-test-setup.ts` (its `dbService` lacks `prepare`), `DuplicateDetectionMerge.e2e`, `deduplication-merge.integration`, `merge-field-selection.integration`, `gapDisposition` and the existing `EntityMergeService*` unit mocks.
- **Line budget:** `findMergeCandidates`'s body moved unchanged to `merge/findMergeCandidates.ts`. The DW-303 announcement lives in `creation/announceQueuedDuplicates.ts`. Both moves keep `EntityMergeService.ts` and `ContactCreationWorkflow.ts` within `max-lines` (500).
- **DW-302:** `AppleLocalStore` takes an optional touched-id set. `write` adds every entity it writes to. `tombstone` adds the entity only when the row was not already tombstoned. `drainUpdatedEntityIds()` returns the touched ids minus the created ones, which `checkNewContacts` re-keys anyway. This also covers the resolver's reuse and natural-key paths, which attach a new source record to an existing contact. Tombstone caveat: `getByEntity` still returns the tombstoned row, so the recompute keeps the deleted card's values. Logged as DW-339, since `loadStoredFields` is out of bounds here.
- **DW-303:** the facade background check emits `{ entity_type: 'Contact', operation: 'updated', entity_ids: ['contact-create-dedup-check'] }`. `checkContacts` resolves only after `HistoricalDedupSweep.run` has written `duplicate_groups` synchronously, with no outer transaction. Renderer check: `useDuplicateCount` (rail badge) fetches once on mount, and `useDuplicateListState` (queue) has no `kg:change` subscription. Neither refetches on the event, which holds for the Apple event too. Recorded as finding DW-338, with no new event invented.
- **DW-304:** `isReadOnly()` is read once in `toServiceContainer` and gates both the check wiring and the audit sink.
- **DW-305:** confirmed by load order: plugins load in `ElectronAdapter` Phase 6, and the checker is set after Phase 7. The buffer is per port, deduplicated and capped at `MAX_PENDING_CONTACT_IDS` (10,000), with overflow logged. A non-null `setContactDedupChecker` flushes each buffer once. `null` never flushes.

## Spec Change Log

## Review Triage Log

| #   | Source                   | Finding                                                                                             | Verdict | Evidence                                                                                                                                                                    | Route                                                     |
| --- | ------------------------ | --------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1   | verification-gap         | composition roots never pin `blockingKeyService` / `graphChangePort` / the Apple port's key service | medium  | All three deps are optional; `ElectronAdapter.test` mocks `workflow-services`, `CoreServiceRegistry.test` ignores ctor args, no test re-keys through `buildElectronContext` | patch (wiring tests)                                      |
| 2   | edge-case + blind        | port `rekeyContacts` re-keys every id in one macrotask                                              | medium  | One `setImmediate` then a synchronous loop; a full resync blocks the main process                                                                                           | patch (chunked yields)                                    |
| 3   | edge-case + blind        | ids past the 10k cap dropped; failed/throwing check leaves created ids unkeyed                      | low     | Overflow only counted; created ids are excluded from the re-key set as "keyed by the check"                                                                                 | patch (fallback re-key)                                   |
| 4   | blind                    | throwing `emit` logged as a failed duplicate check                                                  | low     | Emit runs inside the check's `.then`/`try`                                                                                                                                  | patch (own try/catch)                                     |
| 5   | blind                    | null-checker test cannot fail                                                                       | low     | A null flush would re-buffer and still pass                                                                                                                                 | patch                                                     |
| 6   | blind + verification-gap | tombstone re-key untested; drain-order comment misleading, exclusion branch untested                | low     | No tombstone test; filter is a no-op after the created drain                                                                                                                | patch                                                     |
| 7   | blind                    | export inside the import block of `EntityMergeService.types.ts`                                     | low     | Direct move                                                                                                                                                                 | patch                                                     |
| 8   | blind                    | `depends_on:` not read by sweep tooling; DW-303 closed though no consumer refetches                 | low     | Field absent from `deferred-work-format.md`; DW-338 records the missing refetch                                                                                             | patch (ledger text)                                       |
| 9   | blind                    | keys hold one email per contact, so the DW-301 AC holds only when the survivor has no email         | low     | `loadStoredFields` fills with `??=`; keying-rule change is out of scope here                                                                                                | defer (DW-340)                                            |
| 10  | blind                    | implementer edited the frozen Problem list                                                          | high    | Two notes appended inside `<frozen-after-approval>`                                                                                                                         | fixed by the orchestrator (moved to Implementation Notes) |
| 11  | edge-case                | re-key may join another open async transaction                                                      | low     | Known shared-connection limitation, already tracked as DW-222                                                                                                               | reject                                                    |
| 12  | edge-case                | real-db test setups build `EntityMergeService` without the key service                              | false   | The rule targets production construction sites; those suites do not assert keys                                                                                             | reject                                                    |
| 13  | blind                    | `pendingFlushes` module-global outlives rebuilt ports                                               | low     | Needs a plugin reload before the checker is set; rarely met                                                                                                                 | reject                                                    |
| 14  | blind                    | every plugin context builds a key service                                                           | low     | Three repository objects, negligible cost                                                                                                                                   | reject                                                    |
| 15  | blind                    | non-Contact merges run the re-key                                                                   | low     | One cheap query + no-op delete per id; log wording only                                                                                                                     | reject                                                    |
| 16  | blind                    | ledger closed before review                                                                         | false   | Closures land in the commit after review                                                                                                                                    | reject                                                    |
| 17  | blind                    | `as never` casts and `expect.anything()` in tests                                                   | low     | Style; typecheck covers production shapes                                                                                                                                   | reject                                                    |

**Superseded by review pass 1 patches:** the port's `rekeyContacts` now works in chunks of 200 with a `setImmediate` yield before each chunk (no longer a single yield); DW-299 carries its dependency as "Blocked on DW-298" text in `reason:` instead of a `depends_on:` line.
