---
title: 'Lot X: one pair builder and live-record same-source on every dedup path; golden view ignores tombstones; one more full re-key (DW-356, 357, 358)'
type: 'bugfix'
created: '2026-11-27'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'def9911704518dc01e8532421f3787097ed88afe'
context:
  - '{project-root}/src/services/kg/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Lot W left three follow-ups.

- **DW-358:** shared-address scoring (DW-347) and live-record same-source (DW-348) exist only in the full sweep (`HistoricalDedupSweep`). The other two paths still score each side's precedence email/phone, read from properties:
  - the background / manual scan, `DuplicateScanService.scoreContactPair` with `entityToFsRecord`;
  - the creation-time check, `creationTimeDedupRouting.scoreBestMatchCandidate` with `contactDataToFsRecord`.

  They also pass `aSource`/`bSource` strings, so `UnifiedDedupMatcher.resolveSameSource` takes its string-compare step and never consults live source records. The same pair can get different field scores or bands depending on the path.

- **DW-357:** the golden-view and provenance readers still read `getByEntity`, which returns tombstoned records, so a deleted Apple card can still win a field. These readers feed `SurvivorshipService.computeGoldenView`:
  - `EntityProjectionService.applySurvivorship`;
  - `AggregateRecomputeService`;
  - `mergeSurvivorshipTap.pinReassignedSourceConflicts`;
  - `mergeProvenanceHelpers.tryWriteProvenanceFromSurvivorship`;
  - `manualEditSourceRecordTap.writeFieldProvenance`;
  - `ContactWorkflowFacade.recordFieldProvenance`.
- **DW-356:** the startup re-key is sealed at `dedup.blockingKeyRekey.v1`. Contacts keyed before Lot W lack source-only company/LinkedIn keys, and keys written from since-tombstoned records stay stale.

**Approach:**

- **DW-358, one pair builder:**
  - Move the sweep's `toFsRecord` + `extractSharedEmail`/`extractSharedPhone` pairing into one exported helper in the dedup scoring/blocking layer, e.g. `buildFsPair(a, b)`. Each side is `{ id, fields: BlockingKeyComputeInput, embedding }`.
  - The sweep, the scan and the creation-time check all use it.
- **DW-358, field sources:**
  - **The scan** scores stored-state fields, the same reader the sweep uses (`createStoredStateBlockingKeyService(db).loadStoredFieldsBatch`, loaded once for the contacts a scan scores). If a contact has no stored row it falls back to its properties via `extractContactFields` + `extractAllEmails`/`extractAllPhones`.
  - **The creation-time check** has no persisted new contact. It builds both sides from properties the same way, so the full email/phone lists of `contactData` and of the candidate's properties count.
- **DW-358, same-source:** `resolveSameSource` uses the live source-record connector intersection whenever a repo is wired, both ids are known and both sides have at least one live record. Otherwise it falls back to the `aSource`/`bSource` string compare, as today. The sweep is unchanged; it already passes ids only. Creation-time has no new-contact id, so it stays on the string compare.
- **DW-357:** the six golden-view/provenance readers listed above read `getLiveByEntity`. The Apple write-back and sync-state paths, and `ConflictResolutionService` (which locates the record it rewrites), keep `getByEntity`.
- **DW-356:**
  - Bump the seal to `dedup.blockingKeyRekey.v2`, so every install runs one more batched full re-key on next launch.
  - The v1 seal is ignored, not deleted.
  - The failure threshold and the seal-last behaviour are unchanged.
- **Ledger:** close DW-356, DW-357 and DW-358. New DW ids are DW-360 or higher.

## Boundaries & Constraints

**Always:**

- **Corpus gate:** `corpus-migration-sweep.integration.test.ts` reports `autoMerged`, `queued`, `truncatedCandidates` and `skippedKeepSeparate` before and after. If a number moves, stop and report before going on.
- **Scan regression:** the existing `DuplicateScanService` and creation-time routing suites pass. Any changed expectation must be named, with the reason, in Implementation Notes.
- **Tests (real SQLite):**
  - the scan scores a pair sharing only A's non-precedence email as an email match;
  - the scan treats two contacts whose only shared connector is tombstoned as not same-source, and two with a live shared connector as same-source, even when their `properties.source` strings differ;
  - the creation-time check scores a new contact whose second email equals the candidate's only email as an email match;
  - the golden view ignores a tombstoned record's value (a live record's value, or the stored property, wins);
  - the re-key job runs once when only the v1 seal is set, then seals v2.

**Never:**

- Do not change thresholds, weights, bands, normalisers, candidate lookup, blocking-key computation or the merge path.
- Do not change `getByEntity` itself, nor the Apple write-back, sync-state or `ConflictResolutionService` reads.
- Do not import plugin code into services.

</frozen-after-approval>

## Code Map

- `src/services/kg/workflows/deduplication/HistoricalDedupSweep.ts`: `toFsRecord` :182, `SharedIdentity` :177, `scorePair`.
- `src/services/kg/workflows/deduplication/blocking/contactKeyFields.ts`: `extractSharedEmail` / `extractSharedPhone` (per-side `{a, b}`), `extractContactFields`, `extractAllEmails` / `extractAllPhones`.
- `src/services/kg/workflows/DuplicateScanService.ts`: `scoreContactPair` :232 and its two callers (:307, :623); contact loading :348 / :354 / :603. It is built in `DuplicateDetectionService.ts:75` (`new DuplicateScanService(db, unifiedMatcher)`).
- `src/services/kg/workflows/duplicateMatchStrategies.ts`: `entityToFsRecord` :196. Retire it if nothing else uses it.
- `src/services/kg/workflows/contactWorkflow/creation/creationTimeDedupRouting.ts`: `contactDataToFsRecord` :33, `scoreBestMatchCandidate` :63.
- `src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher.ts`: `resolveSameSource` :215.
- `src/services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService.ts`: the stored-state reader.
- DW-357 readers:
  - `src/services/kg/EntityProjectionService.ts:81`;
  - `src/services/kg/workflows/deduplication/AggregateRecomputeService.ts:54`;
  - `src/services/kg/workflows/merge/mergeSurvivorshipTap.ts:94`;
  - `src/services/kg/workflows/merge/mergeProvenanceHelpers.ts:86`;
  - `src/services/kg/workflows/contactWorkflow/manualEditSourceRecordTap.ts:183`;
  - `src/services/kg/workflows/contactWorkflow/ContactWorkflowFacade.ts:200`.
- `src/electron/initialization/blocking-key-rekey.ts`: `BLOCKING_KEY_REKEY_SEAL_KEY` :36.
- `src/repositories/ContactSourceRecordRepository.ts`: the `getByEntity` / `getLiveByEntity` docstring lists the readers; update it.

## Tasks & Acceptance

**Execution:**

- [x] Shared pair builder; the sweep uses it, with no behaviour change (the corpus gate is unchanged)
- [x] The scan scores stored-state fields through the builder; tests
- [x] The creation-time check uses the builder with full property lists; tests
- [x] `resolveSameSource` prefers live source records when both sides have some; tests
- [x] The six golden-view/provenance readers on `getLiveByEntity`; tests
- [x] Seal v2; test
- [x] Corpus gate and the scan suites; record numbers
- [x] Ledger: close DW-356, DW-357, DW-358 (`status: done 2026-11-27` + `resolution:`)

**Acceptance Criteria:**

- **Parity:** given the same two persisted contacts, the sweep and the scan hand the matcher identical FS records.
- **Same-source:** given two contacts with live records from different connectors but equal `properties.source` strings, the scan does not mark them same-source. Given only a tombstoned shared connector, the scan does not mark them same-source either.
- **Golden view:** given a tombstoned Apple record holding the only differing organization, the projected contact does not show it.
- **Re-key:** given the v1 seal only, the next startup re-keys every contact once and writes the v2 seal.

## Verification

**Commands:**

- `npm run typecheck`, `npm run lint` -- expected: clean
- `npx vitest run tests/unit/services/kg tests/unit/repositories tests/unit/electron/initialization` -- expected: all pass
- `npx vitest run --project node-db tests/integration/deduplication tests/integration/kg` -- expected: all pass; record the corpus numbers

## Implementation Notes

**Corpus gate** (`corpus-migration-sweep.integration.test.ts`; autoMerged / queued / truncatedCandidates / skippedKeepSeparate). None moved at any step.

| Step                                        | autoMerged | queued | truncatedCandidates | skippedKeepSeparate |
| ------------------------------------------- | ---------- | ------ | ------------------- | ------------------- |
| Baseline (untouched `def991170`)            | 1          | 2      | 0                   | 0                   |
| 1. Shared pair builder (sweep only)         | 1          | 2      | 0                   | 0                   |
| 2. `resolveSameSource` prefers live records | 1          | 2      | 0                   | 0                   |
| 3. Scan on stored state through the builder | 1          | 2      | 0                   | 0                   |
| 4. Creation-time through the builder        | 1          | 2      | 0                   | 0                   |
| 5+6. DW-357 readers + seal v2 (final run)   | 1          | 2      | 0                   | 0                   |

`scanned` read 5005 or 5006 between runs. It is not a gate number: the test's own comment says it depends on UUID order against batch boundaries (the auto-merged loser may be soft-deleted before its page loads).

**DW-358, pair builder.**

- New `deduplication/scoring/buildFsPair.ts` holds `buildFsPair(a, b)`. Each side is `{ id, fields, embedding? }`. It moves the sweep's `toFsRecord` + `extractSharedEmail`/`extractSharedPhone` verbatim, including the null-tolerant `bufferToFloat32`.
- `HistoricalDedupSweep.scorePair` uses it. The sweep's own `toFsRecord`, `SharedIdentity` and `bufferToFloat32` are gone.
- After step 1, the corpus, `tests/integration/deduplication` and `HistoricalDedupSweep.test.ts` were unchanged.

**DW-358, field sources.**

- New `contactKeyFields.extractScoringFields(props)` returns `extractContactFields` + `emails: extractAllEmails` + `phones: extractAllPhones`.
- New `workflows/duplicateScanFields.ts`:
  - `createScanFieldsLoader(db, reader?)` builds `createStoredStateBlockingKeyService(db)` lazily, on first use, and does one `loadStoredFieldsBatch` per scan: over every scanned contact in `runFullScan`, and over the contact plus its recent contacts in `checkSingleContact`.
  - `scanSideOf` falls back to `extractScoringFields(properties)` when a contact has no stored row.
  - `scanPairOf` returns the builder's records plus the ids and `properties.source` strings.
- `DuplicateScanService` threads the `ScanFields` map through `processBlocks` (now an options object, to stay under `max-params`), `processBlockPairs`, `suggestionForPair` and `compareAgainstContacts`. It takes an optional third constructor argument (the reader) for tests. Blocking (`createBlocks`) is untouched.
- The creation-time check (`scoreBestMatchCandidate`) builds both sides with `extractScoringFields`. Embedding stays absent on both sides, as before. The candidate record now carries `candidate.id` as `entityId` (it was `''`); the matcher does not score `entityId`.
- `entityToFsRecord` (`duplicateMatchStrategies.ts`) and `contactDataToFsRecord` had no other users and are removed. `duplicateMatchStrategies`' own `bufferToFloat32` stays: the embedding strategy uses it.

**DW-358, same-source.**

- `UnifiedDedupMatcher.resolveSameSource` first calls `sameSourceFromLiveRecords`. When a repo is wired, both ids are given and both sides have at least one live record, it returns the connector intersection.
- Otherwise it falls back to the `aSource`/`bSource` string compare, as before, then `false`.
- The sweep passes ids only, so it is unchanged. Creation time has no new-contact id, so it stays on the string compare. `scoreNormalized` (ComparisonService) gets the same preference.

**DW-357.** The six readers named in the spec now read `getLiveByEntity`. The manual-edit tap's repo type now names `getLiveByEntity`. An all-tombstoned entity takes each reader's existing no-records path:

- `applySurvivorship` returns the entity unchanged.
- `pinReassignedSourceConflicts` returns early and pins nothing.
- `tryWriteProvenanceFromSurvivorship` returns false (GoldenRecordBuilder fallback) unless pins exist.
- `writeFieldProvenance` and `recordFieldProvenance` compute from the stored properties plus pins (upsert only, nothing deleted).
- `recomputeAggregate` returns no records (it has no production writer).

`getByEntity`, the Apple write-back, sync-state and `ConflictResolutionService` are unchanged. The `ContactSourceRecordRepository` docstring is updated.

**DW-356.**

- `BLOCKING_KEY_REKEY_SEAL_KEY` is now `dedup.blockingKeyRekey.v2`, and the module doc says why.
- The job reads the seal through `isSealed`, which counts only an explicit `true` on that one key. A v1 value is therefore ignored, and it is never deleted.
- Failure counter key, threshold and seal-last ordering are unchanged. Nothing else in `src`/`tests` reads the seal.

**Tests added.**

- `tests/integration/deduplication/dedup-path-parity.integration.test.ts` (real SQLite, 6 tests):
  - sweep/scan record parity (`toEqual` on the records captured from `scorePair`, including a source-record company/phone and an embedding);
  - the scan scores A's non-precedence email as an email match;
  - the scan ignores a tombstoned shared connector even with equal `properties.source`;
  - the scan marks a live shared connector same-source even with different `properties.source`;
  - a side without live records falls back to the string compare;
  - creation time scores the new contact's second email against the candidate's only email as a match.
- `tests/integration/kg/golden-view-ignores-tombstones.test.ts` (real SQLite, 2 tests): a tombstoned Apple record holding the only differing company does not show, and the stored property wins; a live record beats a tombstoned one. Each test first asserts that counting the tombstone would make it win.
- `tests/unit/electron/initialization/blocking-key-rekey.test.ts`: one new real-SQLite test. With only the v1 seal set, the job re-keys every contact once (a pre-DW-346 contact gains its `company_domain`), writes v2, keeps v1, and returns `already_sealed` on the next run.

**Changed test expectations: none.** No `DuplicateScanService`, creation-time routing or `UnifiedDedupMatcher` expectation changed. The following are setup or mock changes only:

- `tests/integration/embedding/embedding-similar-dedup.test.ts` creates the `contact_source_records` table (`ensureMigratedContactSourceRecordsTable`). Its hand-built schema lacked it, and the scan's stored-state read needs it.
- Source-record repo mocks renamed `getByEntity` → `getLiveByEntity` (the readers now call that method):
  - `EntityProjectionService.survivorship.test.ts`;
  - `manualEditSourceRecordTap.test.ts`;
  - `tests/unit/handlers/entityHandlers.test.ts`;
  - `tests/unit/handlers/contactWorkflowHandlers.test.ts`.
- `EntityProjectionService.survivorship.test.ts`'s `sourceRecord` helper now sets `source` (defaults to the connector). This fixes a TS2322 that was already there before this change.

**Deviation.** An agent-scoped scan (`runFullScan` with `agent_scope`) stays on the properties fallback and does not read stored state. The stored-state reader pulls Email/Phone entity values and source-record payloads with no agent-scope filter, and the scan's `match_reasons.details` carry the compared values, so reading it could surface an address that Story 72.5 hides. Agent scans still use the shared builder with full property email/phone lists. Follow-up: DW-364.

**Verification.**

- `npm run typecheck`: clean.
- `npm run lint`: clean.
- `npx vitest run tests/unit/services/kg tests/unit/repositories tests/unit/electron/initialization`: 349 files, 5859 tests passed.
- `npx vitest run --project node-db tests/integration/deduplication tests/integration/kg`: 46 files, 792 passed, 13 skipped.
- Also green: `tests/unit/handlers`, `tests/unit/architecture`, `tests/unit/plugins/apple-contacts`, `WriteBackQueueService.test.ts`, `tests/integration/{embedding,mcp}`, `ContactWorkflowService.source-record-tap`, `apple-sync-cutover`, and `npm run check:circular`.

**After review:**

1. The scan preloads live connectors once per scan (`getLiveByEntities`) and passes them to the matcher as the new optional `ScorePairIds.aConnectors`/`bConnectors`. `resolveSameSource` uses them when present, and reads the repo otherwise (the sweep, `ComparisonService`). There are no per-pair `getLiveByEntity` reads in the scan.
2. The scan's stored-state and connector load (`createScanStateLoader`) is wrapped in try/catch. On failure it logs a warning and returns an empty state: properties fields, and empty connector sets, so the string compare applies. Cancellation still throws.
3. The load runs after `createBlocks`, only for contacts in blocks of 2 or more (`contactsInPairs`). It works in chunks of 500, checks abort and the scan deadline before each chunk, and yields between chunks with `yieldToEventLoop`. The result is unchanged.
4. The agent-scoped flag uses `Boolean(agent_scope)`. A scoped scan skips the fields read but still preloads connectors; these are booleans only, so no values leave the matcher. `agentScopedRetrievers.test.ts` asserts that `loadStoredFieldsBatch` is not called on a scoped scan and is called on an unscoped one, and the test fails when the guard is removed. The service field was renamed `loadScanState` because `loadState` is a guarded identifier in `agent-host-grants-single-writer.test.ts`.
5. New `UnifiedDedupMatcher` unit tests:
   - live records win over equal strings;
   - with A empty and B live, it falls back to the strings;
   - preloaded sets are used without reading the repo.

   New integration tests in `dedup-path-parity`:
   - different live connectors with equal `properties.source`, with no tombstone, are not same-source;
   - only paired contacts are read, once, with no per-pair repo reads;
   - a throwing reader leaves the scan successful, on properties and the string compare.

6. `mergeSurvivorshipTap.test.ts` has real-SQLite tombstone tests for `pinReassignedSourceConflicts` (no pin) and `writeProvenanceFromMerge` (does not name the tombstoned source). Each fails when its reader is reverted to `getByEntity`; I checked both.
7. Yes, a v1-era counter would have tripped. An unsealed v1 install with threshold−1 failures would hit the marker and seal past its failures on the first failing v2 run. The counter key is now `dedup.blockingKeyRekey.v2.failureCount`. A test with a seeded v1 counter fails with the shared key and passes with the versioned one.
8. Cleanups:
   - The sweep's `scorePair` comment now gives the real reason for passing ids only.
   - There is one `bufferToFloat32`, in `scoring/bufferToFloat32.ts`, used by `buildFsPair`, `UnifiedDedupMatcher`, `duplicateMatchStrategies` and `DuplicationIntelligenceService`.
   - `sourceOf` is typed `string | null | undefined`, and `ScorePairIds.aSource`/`bSource` accept `null`; the test cast is dropped.
   - `NO_SCAN_FIELDS`, `loadScanFields`, `scanSideOf` and the chunk size are module-private.
   - The `await` on the synchronous migration in `blocking-key-rekey.test.ts` is removed.
9. Ledger:
   - DW-359 now covers all three paths.
   - New entries: DW-361 (sweep/scan same-source when one side has no live record), DW-362 (creation-time candidate built from properties) and DW-363 (upsert-only provenance).
   - The DW-358 resolution states its limits: candidate choice, DW-361 and DW-362. The `buildFsPair` module doc no longer overclaims.
   - The agent-scope entry was renumbered DW-360 → DW-364 (id collision with dev).
   - The DW-356 and DW-357 resolutions mention the counter versioning and the merge-tap tests.

The corpus gate is unchanged after review: autoMerged 1, queued 2, truncatedCandidates 0, skippedKeepSeparate 0.

## Spec Change Log

## Review Triage Log

| #   | Finding                                                                                        | Verdict | Evidence                                                                                                                                   | Route                                                           |
| --- | ---------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| 1   | The scan makes two unbatched `getLiveByEntity` queries per pair                                | medium  | Before, both `properties.source` strings short-circuited `resolveSameSource`; now the intersection runs first, inside the O(n²) block loop | patch (connectors preloaded once per scan)                      |
| 2   | A stored-state or connector read failure aborts the whole scan                                 | medium  | `createScanFieldsLoader` has no try/catch; the scan had no such dependency before                                                          | patch (warn and fall back to properties and the string compare) |
| 3   | The field load ignores timeout/abort, blocks the event loop and reads singleton-block contacts | medium  | `loadFields` runs over every contact before `processBlocks`                                                                                | patch (blocks of 2+ only, abort checks and yields)              |
| 4   | `agent_scope: null` takes the properties fallback                                              | low     | `getAllContacts` tests truthiness, the loader tests `!== undefined` (fails safe, loses parity)                                             | patch                                                           |
| 5   | The agent-scope "stay on properties" guard has no test that fails if it is removed             | medium  | Only scoped scan test has no in-scope hidden Email                                                                                         | patch (reader-spy test)                                         |
| 6   | New `resolveSameSource` order and the A-empty branch are untested                              | medium  | No unit case with a repo and conflicting strings; integration empties only side B                                                          | patch                                                           |
| 7   | The merge taps would pass their tests if reverted to `getByEntity`                             | medium  | No tombstone fixture on `pinReassignedSourceConflicts` / merge provenance                                                                  | patch                                                           |
| 8   | `recordFieldProvenance` and `AggregateRecomputeService` lack tombstone tests                   | low     | A new contact rarely has a tombstone; the aggregate has no production caller                                                               | reject (low value; the compiler-typed reader is shared)         |
| 9   | Upsert-only provenance keeps rows naming an all-tombstoned source                              | low     | Pre-existing upsert semantics                                                                                                              | defer (DW-363)                                                  |
| 10  | The sweep and the scan still differ on same-source when one side has no live record            | medium  | The sweep passes ids only, so it returns false; the scan falls back to the string compare                                                  | defer (DW-361, needs a user decision)                           |
| 11  | The creation-time candidate is built from properties, not stored state                         | low     | `scoreBestMatchCandidate` uses `candidate.properties`                                                                                      | defer (DW-362)                                                  |
| 12  | Creation-time email precedence silently changed                                                | false   | `extractContactFields` lets the singular `email` win when it is usable, as `props.email` did                                               | reject                                                          |
| 13  | Stale `scorePair` comment in the sweep                                                         | low     | Says the strings short-circuit the intersection; they no longer do                                                                         | patch                                                           |
| 14  | `bufferToFloat32` duplicated three times                                                       | low     | `buildFsPair.ts` adds a copy                                                                                                               | patch                                                           |
| 15  | DW-359 entry under-scoped                                                                      | low     | Still says sweep only                                                                                                                      | patch                                                           |
| 16  | Spec and ledger status disagree                                                                | false   | Finalized in this step                                                                                                                     | reject                                                          |
| 17  | `db as unknown as IDatabaseAccess` double cast                                                 | low     | The established `DatabaseService` → `IDatabaseAccess` bridge used across services                                                          | reject                                                          |
| 18  | `sourceOf` typed narrower than its runtime `null`                                              | low     | `entity.source` can be null                                                                                                                | patch                                                           |
| 19  | A v1-era failure counter may trip the v2 threshold                                             | low     | The counter key is shared across seal versions                                                                                             | patch (verify; version the key if so)                           |
| 20  | Plain different-connectors case not tested alone                                               | low     | Only test also adds a tombstone                                                                                                            | patch                                                           |
| 21  | `NO_SCAN_FIELDS` / `loadScanFields` exported for no reason                                     | low     | Only used inside the module                                                                                                                | patch                                                           |
| 22  | `checkSingleContact` on stored state untested                                                  | low     | No production caller                                                                                                                       | reject                                                          |
| 23  | Parity covers field scores, not candidate choice (`createBlocks` reads properties)             | low     | Blocking is out of scope by spec                                                                                                           | patch (stated in the DW-358 resolution and `buildFsPair` doc)   |
