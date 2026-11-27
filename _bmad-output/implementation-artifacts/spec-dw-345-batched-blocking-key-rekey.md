---
title: 'Lot V: re-key blocking keys in batches, not one contact at a time (DW-345)'
type: 'refactor'
created: '2026-11-26'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'b5c3506fa68d74621bf3b57c921ce72fc03cb4b1'
context:
  - '{project-root}/src/services/kg/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Two paths recompute blocking keys one contact at a time. Each contact costs three reads (properties, Email/Phone relations, live source records) plus a transaction that rewrites the parent and child key rows:

- the full sweep's backfill (`HistoricalDedupSweep.backfillBlockingKeys`);
- `rekeyContacts`, used by the startup re-key job, merge re-key and Apple re-key.

On the 5,006-contact corpus the sweep went from ~210 ms before Lot P to ~690 ms.

**Approach:**

- Add a batched `BlockingKeyService.recomputeForEntities(ids)`:
  - one `loadStoredFieldsBatch` read for the page;
  - one repository `upsertMany` that writes every resolved contact's parent and child rows in a single transaction;
  - removal of the key rows of ids that are no longer current Contacts, as `rekeyContacts` does today.
- Use it from the sweep backfill (per page) and from `rekeyContacts` (per chunk).

## Boundaries & Constraints

**Always:**

- **Identical results:** after a batch, every key row (parent and child) equals what `recomputeForEntity` would have written for that contact. A parity test over mixed contacts proves it, covering:
  - properties only;
  - a primary Email entity;
  - several primaries;
  - a source-record-only contact;
  - a tombstoned source record;
  - a non-current id.
- **Per-contact isolation:**
  - If the batched write throws, fall back to the existing per-contact path for that batch, so one bad contact never drops the others.
  - `rekeyContacts` keeps its return value and its `failedIds` contract.
  - The sweep keeps its skip-and-continue behaviour.
- **Transaction safety:**
  - Batch writes are synchronous inside one `withTransaction`.
  - A failure inside the batch must not leave the transaction open. The fallback runs after the failed batch's rollback.
- **Corpus gate:** `corpus-migration-sweep.integration.test.ts` keeps `autoMerged === 1`, `queued >= 2` and `truncatedCandidates === 0`. Report the sweep duration before and after. If any number moves, stop and report.

**Never:**

- Do not change key computation, precedence, normalisation, candidate lookup or scoring.
- Do not change the startup job's seal or failure-threshold behaviour.

</frozen-after-approval>

## Code Map

- `src/services/kg/workflows/deduplication/blocking/BlockingKeyService.ts`
  - `upsertForEntity` :170, `loadStoredFieldsBatch` :204, `recomputeForEntity` :236, `removeForEntity` :249.
  - Add `recomputeForEntities(ids): { rekeyed: string[]; removed: string[] }`, or a shape the callers need.
- `src/repositories/BlockingKeyRepository.ts`
  - `upsert` :74 (transaction replacing the parent row and child rows); the other `withTransaction` uses are at :207 and :237.
  - Add `upsertMany(entries)` reusing the same prepared statements in one transaction. Prepared statements are already cached by `IDatabaseAccess`.
- `src/services/kg/workflows/deduplication/blocking/rekeyContacts.ts:28-45` -- the per-id loop: `recomputeForEntity`, else `removeForEntity`, with per-id try/catch and `failedIds`. Switch it to the batched call with the per-id fallback.
- `src/services/kg/workflows/deduplication/HistoricalDedupSweep.ts`
  - Backfill loop: `backfillBlockingKeys` :309-340 (`BACKFILL_BATCH_SQL` :186), per-row `recomputeForEntity` at :332; targeted mode at :288.
  - Batch the backfill page. Targeted mode may stay per-contact (small sets).
- `src/electron/initialization/blocking-key-rekey.ts:116` -- calls `rekeyContacts` per chunk. It benefits automatically; adjust only if needed.
- Tests:
  - `BlockingKeyService.test.ts`, `BlockingKeyRepository.test.ts`, `HistoricalDedupSweep.test.ts` (backfill describe), `blocking-key-rekey.test.ts`, the `rekeyContacts` test.
  - `tests/integration/deduplication/corpus-migration-sweep.integration.test.ts` (gate and duration).

## Tasks & Acceptance

**Execution:**

- [x] Repository `upsertMany` and its tests
- [x] Service `recomputeForEntities`, with the parity test against `recomputeForEntity` over mixed contacts
- [x] `rekeyContacts` on the batched path, with the per-id fallback; its existing tests still pass, plus one where the batch throws and the fallback still re-keys the others
- [x] Sweep backfill batched per page; existing backfill tests pass
- [x] Corpus gate; record the durations in Implementation Notes
- [x] Ledger: close DW-345 (new DW ids are DW-355 or higher)

**Acceptance Criteria:**

- **Parity:** given mixed contacts, the batched path's parent and child key rows equal those of the per-contact path.
- **Fallback:** given one contact whose write throws inside a batch, every other contact in the batch is still re-keyed, and `failedIds` names only the bad one.
- **Gate:** the corpus test's numbers are unchanged and the sweep duration drops measurably.

## Verification

**Commands:**

- `npm run typecheck`, `npm run lint` -- expected: clean
- `npx vitest run tests/unit/services/kg/workflows/deduplication tests/unit/repositories tests/unit/electron/initialization` -- expected: all pass
- `npx vitest run --project node-db tests/integration/deduplication tests/integration/kg/dedup-edited-and-new-contacts.test.ts` -- expected: all pass; record the corpus numbers and duration

## Implementation Notes

- `BlockingKeyRepository.upsertMany(entries, removedEntityIds = [])`: one `withTransaction` that runs the same parent upsert and child replace as `upsert` for every entry (no savepoint per contact, no try/catch inside), then deletes the parent and child rows of `removedEntityIds`. An empty call opens no transaction. `deleteByEntity` now shares a private `deleteRows` with it.
- `BlockingKeyService.recomputeForEntities(ids): { rekeyed, removed }`: dedupes the ids, one `loadStoredFieldsBatch` read, computes the keys before the transaction, then a single `upsertMany`. Ids that are not current Contacts go to `removed` and their rows are deleted in the same transaction.
- `rekeyContacts`: tries `recomputeForEntities` over the deduplicated ids. If it throws (read or write), the transaction has already rolled back; it logs one warn (`<op>: batched blocking-key re-key failed; retrying per contact`) and runs the old per-id loop. The return value and `failedIds` behave as before. `BlockingKeyRekeyer` now also picks `recomputeForEntities`, and every production caller passes a real `BlockingKeyService`.
- Sweep backfill: each page goes to the new `backfillPage(ids)`, which calls `recomputeForEntities`. If that throws, it warns and falls back to the per-row `recomputeForEntity` loop with its own per-row try/catch. Targeted mode stays per contact.
- One small semantic shift in the sweep backfill, which I think is harmless. If a selected contact stops being current between the page select and the recompute, the batch now deletes its key rows. The old per-row path left them alone, because `recomputeForEntity` returned false. The new behaviour matches DW-301 and `rekeyContacts`.
- Tests:
  - Repository: parity against per-contact `upsert`, removal, full rollback with `inTransaction === false`, and no transaction for an empty batch.
  - Service: a mock-level test, plus a real-SQLite parity test in `createStoredStateBlockingKeyService.test.ts`. The parity test seeds properties only, a primary Email entity with a stale properties email, several primaries, two live source records, a tombstoned source record next to a live one, a non-current id and a missing id. Both runs start from the same stale rows, and the comparison ignores `updated_at`.
  - Real-SQLite `rekeyContacts` fallback test: a trigger rejects one contact's child insert. `failedIds` is `['bad']`, the others are keyed, and no transaction is left open.
  - The same fallback against the production `MainDatabaseService.withTransaction` (`rekeyContacts.mainDatabaseService.test.ts`): `getTransactionDepth() === 0` and the connection is not in a transaction after the failed batch.
  - Repository removal-only batch (`upsertMany([], ids)`).
- None of the touched source files is on the Stryker `mutate` allowlist (`stryker.config.json`), so `mutation:diff` has nothing to mutate.
- `blocking-key-rekey.ts` needed no change; only its header comment now mentions the batching.
  - Existing mocks updated so the batch path is the one exercised: the HistoricalDedupSweep fake and its real-SQLite repair block (now spying on `upsertMany`), plus contactDedupWiring, EntityMergeService re-key, blocking-key-rekey, workflow-services wiring and merge-sensitivity. New sweep test: the batch throws and per-row isolation still holds.
- Corpus gate (`corpus-migration-sweep.integration.test.ts`). The fixture has no key rows, so the backfill re-keys all 5,006 contacts.
  - The gate numbers did not move: autoMerged=1, queued=2, truncatedCandidates=0, skippedKeepSeparate=0.
  - Before (baseline b5c3506fa, sandboxed): 542, 636, 590 ms.
  - After (same conditions): 343, 327, 337 ms. Further runs outside the sandbox: 397, 381, 349, 387 ms. A full-suite run: 359 ms.
- Verification:
  - `npm run typecheck` and `npm run lint` are clean.
  - Unit (deduplication, repositories, electron/initialization, core/composition, EntityMergeService re-key): 121 files, 2201 tests passed.
  - Integration (`--project node-db`, deduplication + dedup-edited-and-new-contacts + merge-sensitivity): 10 files, 130 passed, 6 skipped.

- After review:
  - The sweep's `backfillPage` now delegates to `rekeyContacts(service, ids, 'HistoricalDedupSweep backfill', failedIds)` and logs `failedIds`, so its fallback also removes the key rows of non-current ids. It still never throws.
  - `ContactSourceRecordRepository.getLiveByEntities` orders by `entity_id, created_at, id`, so the single-id and multi-id reads return the same per-contact order.
  - `upsertMany`: removal wins over an entry for the same id (documented and tested).
  - New tests:
    - the sweep removes the rows of a page contact that went non-current, in both the batch and the fallback path;
    - contactDedupWiring removal, in both the batch and the fallback path;
    - source-record order.
  - Cleanup:
    - the `BlockingKeyService.test` mock repo now has `upsertMany` and `findCurrentContactPropertiesBatch`, so no `(repo as any)` patches remain;
    - spies in the new tests are restored in `finally` / `afterEach`;
    - the `_db` injection carries a comment;
    - prettier was run over the touched files.
  - Ledger: DW-345 is `done` in the house format; DW-355 is opened (no batch split or bisect).

## Spec Change Log

## Review Triage Log

| #   | Finding                                                                | Verdict | Evidence                                                                              | Route                                               |
| --- | ---------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------- | --------------------------------------------------- |
| 1   | Sweep fallback does not remove key rows of no-longer-current ids       | medium  | `backfillPage` fallback called only `recomputeForEntity`; the batch path deletes them | patch (delegates to `rekeyContacts`)                |
| 2   | Batch/fallback logic duplicated between the sweep and `rekeyContacts`  | low     | Two copies of try-batch-then-loop                                                     | patch (same fix as #1)                              |
| 3   | `getLiveByEntities` has no `ORDER BY`; parity rests on implicit order  | low     | Single-id and multi-id reads share the query, but row order was SQLite's choice       | patch (`ORDER BY entity_id, created_at, id` + test) |
| 4   | No test for the sweep's deletion of non-current ids                    | medium  | Only the batch path was covered                                                       | patch (batch + forced-fallback tests)               |
| 5   | Wiring test no longer asserts removal                                  | low     | contactDedupWiring removal test lost its assertion                                    | patch                                               |
| 6   | `upsertMany` accepts an id in both lists                               | low     | Ambiguous outcome                                                                     | patch (removal wins, documented, tested)            |
| 7   | Poison row / systemic error falls back per contact on every run        | low     | No batch split or bisect                                                              | defer (DW-355)                                      |
| 8   | Spec status and ledger format mismatch                                 | low     | Ledger used `status: closed` / `resolved:`                                            | patch                                               |
| 9   | Test hygiene (`as any` mocks, spies not restored, `_db` access, style) | low     | Mock factory lacked batch methods                                                     | patch                                               |
