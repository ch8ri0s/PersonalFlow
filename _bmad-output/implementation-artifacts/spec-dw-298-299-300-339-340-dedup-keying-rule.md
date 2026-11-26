---
title: 'Lot P: dedup keying rule — primary entity wins, every email/phone keyed, one-time re-key, full sweep on stored state (DW-298, 299, 300, 339, 340)'
type: 'bugfix'
created: '2026-11-25'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'b096709b0126e0988f1366b6caa0f2951f52cec1'
context:
  - '{project-root}/src/services/kg/CLAUDE.md'
  - '{project-root}/src/database/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Dedup blocking keys (`contact_blocking_keys`, one row per contact) disagree with what is stored, in five ways:

- **DW-298:** properties beat the Email/Phone entities, so an `update_emails/phones` edit keeps the old key.
- **DW-339:** tombstoned Apple source records still feed keys.
- **DW-340:** only one email and one phone per contact are keyed, so a merge survivor is never keyed on the loser's other address.
- **DW-299:** contacts keyed before DW-282 are never re-keyed from stored state.
- **DW-300:** the full sweep (first sync, manual "Find duplicates") blocks and scores on properties only, unlike the targeted check.

**Approach:** One PR, four ordered commits, as decided by the user on 2026-11-25:

1. **DW-339 + DW-298:**
   - Source-record reads for keys skip tombstoned records.
   - `loadStoredFields` precedence for the single email and phone becomes: the primary-flagged Email/Phone entity, else the only entity, else properties, else live source records.
2. **DW-340:** a migration adds a child table that holds every normalised email and phone of a contact (user decision: one key per email/phone). The upsert writes it, removal clears it, and candidate lookup matches through it.
3. **DW-299:** a sealed, one-shot, non-blocking startup job recomputes every current contact's keys (it also fills the child table).
4. **DW-300:** the full sweep blocks and scores on stored state, like the targeted check.

**Gate (user decision 2026-11-25):** the scoring gate is `tests/integration/deduplication/corpus-migration-sweep.integration.test.ts`, run with the full stored-state key service, plus `tests/integration/kg/dedup-edited-and-new-contacts.test.ts`. `merge-sensitivity` does not measure scoring. If the corpus numbers move (`autoMerged === 1`, `queued >= 2`), stop and report the new numbers to the user. Never change those expectations without the user's approval.

## Boundaries & Constraints

**Always:**

- **Tombstones:** filter them in core, through a `ContactSourceRecordRepository` method that reuses its `NOT_TOMBSTONED` fragment. Do not import the Apple plugin helper.
- **Precedence:** the early return when properties hold both email and phone is removed. The tests that pinned "properties win" are flipped.
- **Child table:**
  - Composite primary key on `(entity_id, kind, value)`, an index on `(kind, value)`, and an FK to `entities(id)` with `ON DELETE CASCADE`.
  - The migration is self-contained (only `import type`), forward-only and idempotent.
  - The upsert replaces a contact's child rows synchronously, in the same transaction as its main row.
  - `removeForEntity` clears both, because contacts are soft-deleted and CASCADE never fires.
  - The `email_norm`/`phone_e164` columns stay and hold the single precedence value.
  - Candidate lookup adds one UNION branch per email and phone value through the child table, with no OR across columns. An index-usage test covers it.
- **Fan-out cap:** the per-contact cap (`maxCandidatesPerContact`) must not drop strong matches for weak ones. Candidates are ordered so contacts sharing an email, phone or LinkedIn key come before name-only or company-only ones. The corpus test reports `truncatedCandidates`.
- **One-time job:**
  - It copies the consent-backfill pattern: a new seal key written last, fire-and-forget from `registerServiceHandlers`, never rejects, a failure counter, and idempotent.
  - It re-keys in yielding chunks (reuse `rekeyContacts`), on the stored-state key service built from its factory.
- **Full sweep:** it reads stored state with batched lookups per page, not one query per contact. Report the corpus test's duration before and after.
- **Tests:** every commit leaves typecheck, lint and its tests green. Add schema mirrors to `kg-test-setup.ts` and the `resetTestState` table coverage. Add a test for `rekeyContacts.ts`.
- **Ledger:**
  - Close DW-298, DW-299, DW-300, DW-339 and DW-340.
  - Correct DW-300's `decision:` gate.
  - New DW ids are DW-345 or higher.

**Never:**

- Do not change `DeduplicationConfig` thresholds, matcher weights or merge semantics.
- Do not edit an already-shipped migration.
- Do not edit the corpus expectations without the user's go-ahead.
- Do not block the main thread at startup.

</frozen-after-approval>

## Code Map

- `src/services/kg/workflows/deduplication/blocking/BlockingKeyService.ts`
  - `computeKeys` :121-129, `upsertForEntity` :131-134, `loadStoredFields` :143-158 (early return :147).
  - `relatedElements` :190-215 (`is_primary` from relation props), `sourceRecordElements` :217-229, `getCandidates` :185-188.
- `.../blocking/contactKeyFields.ts` -- `pickFromList` :107-121, `extractEmail/Phone` :124-133, `HAS_BLOCKABLE_*` SQL :235-256. JS/SQL parity is pinned by `contactKeyFields.test.ts:205+`.
- `src/repositories/BlockingKeyRepository.ts`
  - `BLOCKING_COLUMNS` :26-35, `upsert` :43-66, `findCurrentContactProperties` :85-94, `deleteByEntity` :96-101.
  - `getCandidates` :111-133 (UNION per key, no ORDER/LIMIT).
- `src/repositories/ContactSourceRecordRepository.ts` -- `getByEntity` :181-189 (no tombstone filter); `NOT_TOMBSTONED` :87-89.
- Migrations: `src/database/migrations/`, named `YYYYMMDDHHMMSS-name.ts`.
  - Latest: `20261125000000-widen-suggestion-kinds-and-audit-before-json.ts`.
  - Shapes to copy: `20260709000000-add-contact-blocking-keys.ts`, `20261018300000-add-relationship-scores.ts`.
- `src/services/kg/workflows/deduplication/HistoricalDedupSweep.ts`
  - Backfill: `BACKFILL_BATCH_SQL` :173-182, loop :287-323.
  - Candidates and cap: `sweepContact` :346-385 (`maxCandidatesPerContact` default 10, :84).
  - Scoring inputs: `fieldsOf` :392-398, `toFsRecord` :480-492.
- `createStoredStateBlockingKeyService.ts:17-28` -- the factory to use for the job.
- `src/electron/initialization/consent-backfill.ts` (:108-143, :189-194, :339-368) and `consent-backfill-wiring.ts:73-90`; called from `src/main/index.ts:409`. Seal keys are declared in `src/services/kg/privacy/consentInterlock.ts:24`.
- `rekeyContacts.ts` (Lot O; chunked re-key, no test yet).
- Tests to update or extend:
  - `BlockingKeyService.test.ts` (:359 and :452 flip), `createStoredStateBlockingKeyService.test.ts`, `BlockingKeyRepository.test.ts`.
  - `HistoricalDedupSweep.test.ts` (targeted :643, backfill :838-1095).
  - `blocking-keys-index-usage.test.ts:128`.
  - `corpus-migration-sweep.integration.test.ts` (:202 builds the service without relation or source-record repos; switch it to the factory).
  - `dedup-edited-and-new-contacts.test.ts`, `kg-test-setup.ts:152-171`, `resetTestState.tableCoverage.test.ts:74`.
  - A new migration test.

## Tasks & Acceptance

**Execution:**

- [x] Commit 1 -- live source-record read; new `loadStoredFields` precedence; flip and extend tests -- DW-339, DW-298
- [x] Commit 2 -- migration and child table; repo upsert, delete and candidates; candidate ordering for the cap; index-usage test; test-harness mirrors -- DW-340
- [x] Commit 3 -- sealed startup re-key job and its wiring; `rekeyContacts` test -- DW-299
- [x] Commit 4 -- full sweep on stored state (batched); corpus test on the full factory; report the numbers, truncations and duration -- DW-300
- [x] Ledger and spec notes

**Acceptance Criteria:**

- **Entity wins:** given a contact whose properties hold email A while its primary Email entity holds B, `loadStoredFields` returns B, and both A and B are child keys.
- **Tombstones:** given a tombstoned Apple record carrying email C, C is neither the precedence email nor a child key.
- **Merge survivor:** given a merge survivor holding emails A and B (B from the loser), a new contact with only B finds the survivor as a candidate.
- **One-time job:** given the job has run, every current contact has a key row built from stored state. A second launch does nothing, because the seal is set.
- **Full sweep:** a contact whose email lives only in an Email entity is paired on it by the full sweep.
- **Gate:** the corpus test still shows `autoMerged === 1` and `queued >= 2`. If not, work stops and the new numbers are reported.

## Verification

**Commands:**

- `npm run typecheck`, `npm run lint` -- expected: clean
- `npx vitest run tests/unit/services/kg/workflows/deduplication tests/unit/repositories tests/unit/electron/initialization tests/unit/database/migrations tests/unit/handlers/resetTestState.tableCoverage.test.ts` -- expected: all pass
- `npx vitest run --project node-db tests/integration/deduplication tests/integration/kg/dedup-edited-and-new-contacts.test.ts tests/integration/ContactWorkflowService.blocking-key-tap.test.ts` -- expected: all pass; record the corpus numbers, truncations and duration
- `npm run check:repo-coverage && npm run check:circular` -- expected: clean

## Implementation Notes

Branch `fix/dw-dedup-keying-rule`, four commits on `b096709b0`:

- `b84f37055`: DW-339, DW-298
- `abb4e73d7`: DW-340
- `bef1e078e`: DW-299
- `db781fec3`: DW-300

Two more commits follow them: the ledger and spec notes, and a fix for stale precedence comments.

**Gate (unchanged expectations).** `corpus-migration-sweep.integration.test.ts`, now built on `createStoredStateBlockingKeyService(dbWrapper, contactSourceRecordRepo)`, logs one `[corpus-sweep]` line per run. Every run below gave `autoMerged=1 queued=2 truncatedCandidates=0`. Durations are `HistoricalDedupSweep.run` on 5,006 contacts, 5 sequential runs each, on this machine:

| code                 | key service in the corpus test                       | sweep duration           |
| -------------------- | ---------------------------------------------------- | ------------------------ |
| before (`b096709b0`) | properties-only (`new BlockingKeyService({ repo })`) | 272-317 ms (median 301)  |
| before (`b096709b0`) | the production factory                               | 210-294 ms (median 212)  |
| after (commit 4)     | the production factory                               | 592-916 ms (median ~690) |

The gate held after every commit, and `dedup-edited-and-new-contacts.test.ts` passes (14 tests).

**Where the time went: the backfill phase, not the DW-300 scan.** No corpus contact has a key row, so the backfill re-keys all 5,006 one at a time. A temporary timer put the backfill at about 380-535 ms of a 545-780 ms sweep, which leaves about 170-240 ms for the batched stored-state scan. Each re-key now costs more for two reasons:

1. **DW-298.** Every corpus contact has an email and a phone in its properties. The removed early return used to skip the relation and source-record reads, so each contact now does two more reads.
2. **DW-340.** Each upsert is now a transaction that rewrites the parent row plus its child rows.

Logged as DW-345: batch the backfill like the scan.

**Decisions inside the frozen intent.**

- _Precedence fallback._ The literal four-tier chain gives no email to a contact that has several unflagged Email entities and nothing in its properties or live sources. A fifth tier, "the first of several unflagged entities", covers that case. Several entities that normalise to the same address count as "the only one".
- _Child keys._ `loadStoredFields` / `computeKeys` collect every email and phone from properties (singular and list), Email/Phone entities and live source records, normalised and deduplicated (`emailNorms` / `phoneE164s`, optional on `ContactBlockingKeys`). The precedence value is always a child key too. The parent row's column branches stay in `getCandidates`, so contacts not yet re-keyed are still found.
- _Ranking._ Each candidate branch carries a strength: 0 for email, phone, LinkedIn and child keys; 1 for name and company. The outer query is `GROUP BY entity_id ORDER BY MIN(strength), entity_id`, which replaces the old implicit id order. `buildCandidateQuery` is public so the index-usage test checks the real SQL. The plan scans only the `(subquery)`; every base-table branch is index-backed, and the 4 child branches use `idx_cbkv_kind_value`.
- _Tombstones._ `getLiveByEntity` / `getLiveByEntities` reuse `NOT_TOMBSTONED`. `getByEntity` stays unfiltered, because `hasSourceRecord`, `entitiesShareAConnector` and the matcher's same-source logic read it, and filtering it would move the gate.
- _Startup job._ `src/electron/initialization/blocking-key-rekey.ts` plus `-wiring.ts`, called right after `startConsentBackfill`.
  - Seal `dedup.blockingKeyRekey.v1`, counter `dedup.blockingKeyRekey.failureCount`, both in settings category `contacts`. The seal key is not in `consentInterlock.ts`, because it is not a privacy key.
  - It walks keyset pages of `REKEY_CHUNK_SIZE` (200) ids from the new `BlockingKeyRepository.findCurrentContactIdsAfter`, yielding with `setImmediate` before each page.
  - It seals only when every contact was re-keyed.
  - Soft-deleted contacts' stale key rows are not cleaned up; the sweep already skips them.
- _Full sweep._ The page cache is reset every page. An auto-merge drops both sides from the cache, so the survivor is re-read with what it gained. In the old code a survivor kept its pre-merge properties for its next pairs. The backfill selection SQL (`BACKFILL_BATCH_SQL`) is unchanged: entity- and source-only emails are covered by the startup job and the write taps.
- _Transactions._ Production `MainDatabaseService.withTransaction` nests through savepoints (`NestedTransactionStack`). Every key writer runs after its write commits: the facade taps, `EntityMergeService.rekeyAfterCommit`, the sweep and the startup job. Residual risk: a caller that opened a raw better-sqlite3 `db.transaction()` (outside the stack) around a key write would make the nested `BEGIN IMMEDIATE` throw, and the facade tap would swallow it. No such caller exists today.
- _Merge survivor AC._ `EntityMergeService` moves the loser's `has_email` relations to the survivor, so the survivor's stored state holds both addresses with no change to merge semantics.

**Verification.**

- `npm run typecheck` and `npm run lint` are clean.
- The unit set from the spec passes: 136 files, 2,414 tests.
- The node-db integration set from the spec passes: 10 files, 129 tests, 6 skipped.
- The full `tests/integration` run passes: 158 files. Its one failure, `merge-sensitivity`, used a hand-rolled key-service mock with no `loadStoredFieldsBatch`; the mock is fixed in the DW-300 commit.
- The full unit suite (`test:ci:unit` paths) passes except 3 tests in `SettingsService.getDatabaseInfo.test.ts`. They fail only under full-suite load and pass alone, on this branch and on `b096709b0` alike.
- `check:repo-coverage` and `check:circular` are clean.
- The DW-300 integration test (`the full sweep pairs a contact whose email lives only in an Email entity`) fails against the pre-commit-4 sweep and passes after it.

**Ledger.** DW-298, 299, 300, 339 and 340 are closed. DW-300's `decision:` gate now names the corpus test and `dedup-edited`. New entries: DW-345 (backfill not batched) and DW-346 (company/LinkedIn never keyed from source records, carried over from DW-299). `origin/dev` already holds DW-341..343 from other lots, so DW-345/346 could collide with an id another parallel lot mints. This branch's ledger is at `b096709b0`, and both sides appended at the end of `deferred-work.md`, so expect a textual merge conflict there.

## Spec Change Log

## Review Triage Log

| #   | Source            | Finding                                                                               | Verdict | Evidence                                                                                                                     | Route                                                      |
| --- | ----------------- | ------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 1   | blind             | pair found via a non-precedence child key is scored on each side's precedence address | medium  | `toFsRecord` reads single `email`/`phone`; not a regression (the pair was never found before) and fixing it moves auto-merge | defer (DW-347)                                             |
| 2   | blind             | stale key rows of pre-DW-301 soft-deleted contacts take cap slots first               | medium  | `getCandidates` has no `is_current` filter; strength-0 ranking puts them first                                               | patch (job purges non-current rows)                        |
| 3   | blind + edge-case | one permanently failing contact keeps the job from ever sealing                       | medium  | Seal only when `rekeyed === contacts`                                                                                        | patch (seal at the failure threshold, log the failing ids) |
| 4   | blind + edge-case | several primary relations resolved by hydration order                                 | medium  | `created_at DESC` lets the loser's address win; ties nondeterministic                                                        | patch (oldest primary, lowest normalised value)            |
| 5   | blind             | properties beat several unflagged entities                                            | false   | That is the frozen precedence ("else the only entity, else properties")                                                      | reject                                                     |
| 6   | blind             | corpus gate only logs truncations                                                     | low     | Assert-able in one line                                                                                                      | patch (asserts `truncatedCandidates === 0`)                |
| 7   | blind             | startup job has the per-contact re-key cost too                                       | low     | Same `recomputeForEntity` path                                                                                               | patch (DW-345 widened)                                     |
| 8   | blind             | redundant parent/child branches; no SQL LIMIT                                         | low     | Correct and index-backed; optimisation only                                                                                  | reject                                                     |
| 9   | blind             | `kind` interpolated into SQL                                                          | low     | Direct fix                                                                                                                   | patch (bound parameter)                                    |
| 10  | blind             | `getByEntity` stays tombstone-blind for same-source checks                            | low     | Deliberate (moving it shifts the gate)                                                                                       | defer (DW-348)                                             |
| 11  | blind             | no plan tests for the new paging/live queries; long comment line                      | low     | Comment fixed; queries are PK/indexed scans                                                                                  | patch (comment) / reject (plan tests)                      |
| 12  | edge-case         | job chunk may nest in another async transaction                                       | low     | Known shared-connection limitation, tracked as DW-222                                                                        | reject                                                     |
| 13  | edge-case         | `chunkSize <= 0` seals with nothing re-keyed                                          | low     | Direct guard                                                                                                                 | patch                                                      |
| 14  | edge-case         | >~495 addresses exceed SQLite's compound-SELECT limit                                 | low     | Direct cap                                                                                                                   | patch (200 per kind)                                       |
| 15  | edge-case         | a full sweep before the job seals misses child keys                                   | medium  | Backfill selected only rows without a parent key                                                                             | patch (also selects rows with keys but no child rows)      |
| 16  | edge-case         | stored-state preload still issues queries per swept contact                           | low     | Batched per page plus per-candidate cache misses; measured                                                                   | reject                                                     |
| 17  | verification-gap  | bootstrap call of the startup job untested                                            | low     | Same gap as the consent backfill it copies                                                                                   | defer (DW-349)                                             |
| 18  | verification-gap  | parent `email_norm`/`phone_e164` strength unpinned                                    | medium  | Child branch masked it in the ordering test                                                                                  | patch (parent-only candidates in the test)                 |

- Review fixes landed in commit `8d9bb1768`; re-verified after it: typecheck, lint, `check:repo-coverage`, `check:circular`, the spec's unit suites and the node-db integration suites (dedup, kg, blocking-key tap) — all pass; corpus gate held (`autoMerged=1`, `queued=2`, `truncatedCandidates=0`).
