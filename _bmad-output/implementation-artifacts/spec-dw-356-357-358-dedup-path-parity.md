---
title: 'Lot X: one pair builder and live-record same-source on every dedup path; golden view ignores tombstones; one more full re-key (DW-356, 357, 358)'
type: 'bugfix'
created: '2026-11-27'
status: 'in-review'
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

**Deviation.** An agent-scoped scan (`runFullScan` with `agent_scope`) stays on the properties fallback and does not read stored state. The stored-state reader pulls Email/Phone entity values and source-record payloads with no agent-scope filter, and the scan's `match_reasons.details` carry the compared values, so reading it could surface an address that Story 72.5 hides. Agent scans still use the shared builder with full property email/phone lists. Follow-up: DW-360.

**Verification.**

- `npm run typecheck`: clean.
- `npm run lint`: clean.
- `npx vitest run tests/unit/services/kg tests/unit/repositories tests/unit/electron/initialization`: 349 files, 5859 tests passed.
- `npx vitest run --project node-db tests/integration/deduplication tests/integration/kg`: 46 files, 792 passed, 13 skipped.
- Also green: `tests/unit/handlers`, `tests/unit/architecture`, `tests/unit/plugins/apple-contacts`, `WriteBackQueueService.test.ts`, `tests/integration/{embedding,mcp}`, `ContactWorkflowService.source-record-tap`, `apple-sync-cutover`, and `npm run check:circular`.

## Spec Change Log

## Review Triage Log
