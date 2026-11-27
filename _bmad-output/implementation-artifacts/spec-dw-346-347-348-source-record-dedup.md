---
title: 'Lot W: source records feed company/LinkedIn keys; sweep scores the shared address; same-source ignores tombstones (DW-346, 347, 348)'
type: 'bugfix'
created: '2026-11-26'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '707377f9160691cab4873844fdfa3cdd1d77f0d1'
context:
  - '{project-root}/src/services/kg/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Lot P left three gaps in how source records feed dedup.

- **DW-346:** stored-state keying (`BlockingKeyService.resolveStoredFields`) reads email/phone from Email/Phone entities, properties and live source records, but `company` and `linkedin_url` come from properties only. An Apple engine contact whose organization or LinkedIn profile lives only in its source record gets no company/LinkedIn key, and the sweep scores it with no company/LinkedIn value.
- **DW-347:** DW-340 made every email/phone a candidate key, but the sweep's `toFsRecord` still gives the matcher each side's single precedence email/phone. A pair found only through a non-precedence address (A's work address is B's only address) is scored against A's other address, so the email comparison reads as a mismatch.
- **DW-348:** same-source checks still read `getByEntity`, which counts tombstoned source records. These are the sweep's `hasSourceRecord` / `entitiesShareAConnector` and `UnifiedDedupMatcher.resolveSameSource`. A deleted Apple card still decides "same source" and still satisfies the "both sides have a source" auto-merge safety check.

**Approach:**

- **DW-346:** extend the stored-state precedence to `company` and `linkedin_url`. Properties win. Otherwise take the first live source record that has a usable value, in the deterministic `getLiveByEntities` order (oldest first). Recognised payload fields:
  - `company` / `organization` (creation shape and Apple engine shape);
  - `linkedin_url`, or an Apple `methods[]` entry with `method_type: 'social'` whose value normalises as a LinkedIn profile URL (`normalizeLinkedInUrl`).
  - The batch read (`loadStoredFieldsBatch`) and the single read stay in parity.
- **DW-347:** when the two sides share a normalised email (an intersection of their full email lists, normalised the way `emailNorms` is), the sweep's FS records carry that shared address on both sides. The same applies to phone, with E.164. With no shared value, each side keeps its precedence value as today. The scoring itself is not changed.
- **DW-348:** `hasSourceRecord`, `entitiesShareAConnector` and the matcher's source-record same-source resolution read live records only (`getLiveByEntity`). Every other `getByEntity` caller (Apple write-back, sync state) stays tombstone-blind.
- **Ledger:** close DW-346, DW-347 and DW-348. New DW ids are DW-356 or higher.

## Boundaries & Constraints

**Always:**

- **Corpus gate:** `corpus-migration-sweep.integration.test.ts` must report `autoMerged`, `queued`, `truncatedCandidates` and `skippedKeepSeparate` before and after. If a number moves, stop and report before going on, with the pairs that changed and why.
- **Precedence unchanged for email/phone:** DW-298 precedence and the child keys stay exactly as they are; DW-346 only adds company/LinkedIn below properties.
- **Tests:** each fix gets a real-SQLite test.
  - DW-346: an Apple-payload-only organization and LinkedIn social URL produce `company_domain` and `linkedin_url_norm` keys, batch and single path alike. A properties value beats the source value. A tombstoned record's values are ignored.
  - DW-347: a pair that shares only A's non-precedence email scores the email field as a match. A pair with no shared address scores as before.
  - DW-348: a tombstoned shared connector no longer marks same-source. A contact whose only source record is tombstoned fails the source-safety check, so it is queued, not auto-merged.

**Never:**

- Do not change thresholds, weights, bands, candidate lookup, normalisers or the merge path.
- Do not read LinkedIn DMA payload aliases (their ingest already writes properties). Do not import plugin code into services.
- Do not change the tombstone semantics of `getByEntity` itself.

</frozen-after-approval>

## Code Map

- `src/services/kg/workflows/deduplication/blocking/BlockingKeyService.ts`
  - `sourcePayloadElements` :94; `resolveStoredFields` :275; `sourceRecordElements` :355; `sourceRecordElementsBatch` :366.
  - `KeyElements` carries emails/phones. Add company/LinkedIn candidates.
- `src/services/kg/workflows/deduplication/blocking/contactKeyFields.ts` -- `BlockingKeyComputeInput`, `extractAllEmails` / `extractAllPhones`.
- `src/services/kg/workflows/deduplication/HistoricalDedupSweep.ts`
  - `scorePair` :506, `toFsRecord` :522, `fieldsOf` :428, `hasSourceRecord` :536, `entitiesShareAConnector` :545.
- `src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher.ts` -- `resolveSameSource` :215 (the repo branch at :231). Its `sourceRecordRepo` dep type must expose `getLiveByEntity`.
- `src/repositories/ContactSourceRecordRepository.ts` -- `getLiveByEntity` / `getLiveByEntities` (ordered since Lot V).
- Apple payload shape: `src/plugins/apple-contacts/sync/AppleSyncConnector.ts` `appleContactToRawRecord` (`organization`, `methods[]` with `social`). Read only, for the shape.
- Tests:
  - `createStoredStateBlockingKeyService.test.ts`, `BlockingKeyService.test.ts`, `HistoricalDedupSweep.test.ts`, `UnifiedDedupMatcher` tests;
  - `tests/integration/deduplication/corpus-migration-sweep.integration.test.ts` (the gate).

## Tasks & Acceptance

**Execution:**

- [x] DW-346: company/LinkedIn from live source records below properties; batch and single in parity; tests
- [x] DW-347: the sweep scores the shared normalised email/phone when one exists; tests
- [x] DW-348: same-source and source-safety checks read live records; tests
- [x] Corpus gate: record numbers and duration before and after
- [x] Ledger: close DW-346, DW-347, DW-348 (`status: done 2026-11-26` + `resolution:`)

**Acceptance Criteria:**

- **Keys:** given an Apple contact whose organization and LinkedIn social URL exist only in its live source record, its stored blocking keys have `company_domain` and `linkedin_url_norm`.
- **Shared address:** given A with emails [a@x, shared@y] (precedence a@x) and B with only shared@y, the sweep scores the email field as a match.
- **Tombstones:** given two contacts whose only shared connector is a tombstoned Apple record, the pair is not same-source. Given a contact whose only source record is tombstoned, an auto-band pair is queued, not auto-merged.
- **Gate:** the corpus numbers are reported. Any move stops the work for a user decision.

## Verification

**Commands:**

- `npm run typecheck`, `npm run lint` -- expected: clean
- `npx vitest run tests/unit/services/kg/workflows/deduplication tests/unit/repositories tests/unit/electron/initialization` -- expected: all pass
- `npx vitest run --project node-db tests/integration/deduplication tests/integration/kg/dedup-edited-and-new-contacts.test.ts tests/integration/kg/merge-sensitivity.test.ts` -- expected: all pass; record the corpus numbers

## Implementation Notes

Fixes landed one at a time, in the order DW-346, DW-348, DW-347, with the corpus gate re-run (twice) after each.

**Corpus gate** (`corpus-migration-sweep.integration.test.ts`, 5,006 contacts):

| run                  | autoMerged | queued | truncatedCandidates | skippedKeepSeparate | durationMs      |
| -------------------- | ---------- | ------ | ------------------- | ------------------- | --------------- |
| baseline (707377f91) | 1          | 2      | 0                   | 0                   | 313             |
| + DW-346             | 1          | 2      | 0                   | 0                   | 307 / 325       |
| + DW-348             | 1          | 2      | 0                   | 0                   | 313 / 303       |
| + DW-347 (final)     | 1          | 2      | 0                   | 0                   | 300 / 303 / 310 |

None of the four numbers moved. **Caveat:** the corpus cannot see any of the three fixes. Every contact has one email and one phone, so a shared address is always the precedence value (DW-347 is a no-op). There are no tombstoned records (DW-348 is a no-op), and no company or LinkedIn value lives only in a source record (DW-346 is a no-op). So "unchanged" means no regression on the corpus's data shape. It says nothing about production, where DW-347 can raise the email/phone agreement of multi-address pairs and move some review-band pairs into the auto band. Auto-merge still requires the source-safety and disjoint-connector guards. The test's own assertions pin the pairs: DISJOINT_SOURCE merged, both same-source pairs queued. `scanned` reads 5005 or 5006 from run to run, as the test documents (random UUIDs vs batch boundary); it is not a gate number.

**DW-346** — `BlockingKeyService`: `KeyElements` gains `companies` / `linkedinUrls`; one helper (`pushSourcePayload`) feeds both `sourceRecordElements` (single) and `sourceRecordElementsBatch`, so they stay in parity. Payload reads: `company` → `organization`; `linkedin_url` → first `methods[]` `social` entry for which `normalizeLinkedInUrlOrNull` (shared/linkedin) is non-null. A Twitter URL or a company page is not a profile, so it is skipped. `resolveStoredFields`: a usable properties value wins (company: non-empty `normalizeCompanyName`; LinkedIn: non-blank). Otherwise the first live record with a value is used, oldest first. An unusable properties value is kept only when no source has one, so properties-only contacts score exactly as before. Tests (real SQLite, `createStoredStateBlockingKeyService.test.ts`, 7 new): the Apple-only organization and social URL give `company_domain` and `linkedin_url_norm` in the single and batch paths (and `loadStoredFields` equals `loadStoredFieldsBatch`); the creation shape; a non-LinkedIn social URL is ignored; properties beat the source; a blank property falls through; a tombstoned record is ignored even when it is the oldest; the oldest live record wins.

**Why the oldest live record wins for company/LinkedIn:** it matches the email/phone source fallback (`extractEmail` over the same ordered source list), and keeps the batch and single paths deterministic, since both read in `getLiveByEntities` order. A known limit: after a job change, an older record's company can stay ahead of a newer one.

**DW-348** — `HistoricalDedupSweep.hasSourceRecord` / `entitiesShareAConnector` and `UnifiedDedupMatcher.resolveSameSource` use `getLiveByEntity`. Both `sourceRecordRepo` dep types are narrowed to `Pick<ContactSourceRecordRepository, 'getLiveByEntity'>`. All four production constructors pass the real repository, so typecheck is clean. The test fakes in `UnifiedDedupMatcher.test.ts` and `HistoricalDedupSweep.test.ts` now expose `getLiveByEntity`. The stale `getLiveByEntity` docstring in the repository is fixed. Tests (real SQLite, `tests/integration/kg/dedup-edited-and-new-contacts.test.ts`, 3 new): a tombstoned shared Apple connector is not same-source, and the sweep sends the auto-band pair to the merge; a live shared connector is still same-source; a contact whose only record is tombstoned is queued, not merged. The first and third fail on the old code.

**DW-347** — `contactKeyFields.ts`: `extractSharedEmail` / `extractSharedPhone` (via `pickSharedValue`) intersect the two sides' full lists (`extractAllEmails` / `extractAllPhones`) after the module's `EmailNormalizer` / `PhoneNormalizer`, the same classes `emailNorms` / `phoneE164s` go through. The pick: A's precedence value if shared, else B's, else the lowest normalised key. It returns one raw value, scored on both sides. `HistoricalDedupSweep.scorePair` builds both FS records with the shared value (`toFsRecord` is now a module function); the cached `run.fields` are not modified. Tests: 5 unit tests in `contactKeyFields.test.ts` (pick rule, determinism, E.164), and 2 real-SQLite sweep tests in the integration file. One checks that A's non-precedence email shared with B gives `field_scores.email = 1` (it fails on the old code with 0); the other checks that a pair with no shared address keeps `email = 0`.

**Ledger** — DW-346/347/348 are closed. DW-356 is opened: contacts keyed before this change gain company/LinkedIn keys only when re-keyed, because the startup re-key is sealed at v1.

**Verification** — `npm run typecheck`, `npm run lint` are clean. The unit set (`deduplication`, `repositories`, `electron/initialization`) passes: 115 files / 2119 tests. The node-db set (`integration/deduplication`, `dedup-edited-and-new-contacts`, `merge-sensitivity`) passes: 10 files, 135 passed / 6 skipped. Also run as a precaution: `tests/unit/services/kg/workflows` + `tests/unit/plugins/apple-contacts` (136 files) and `apple-sync-cutover` + both ContactWorkflowService tap integrations, all passing.
**After review:**

1. A real-SQLite sweep test checks that A's non-precedence phone, shared with B, scores `phone = 1`. It fails when `extractSharedPhone` is removed from `scorePair`.
2. `extractSharedEmail` / `extractSharedPhone` return `{ a, b }`, each side's own raw spelling of the shared key, so the matcher still compares the real strings (plus-alias and formatting differences stay visible). The pick rule is unchanged; unit tests updated.
3. A sweep test pins the guards: an auto-band shared-address pair (confidence >= 0.93) that shares a live Apple connector is queued, not merged.
4. One LinkedIn rule on every path, using `normalizeLinkedInUrlOrNull`. A direct payload `linkedin_url` counts only if it is a profile URL, else the reader falls through to `methods[]`. A properties `linkedin_url` wins only if it is a profile URL, else the first source profile URL is used, else the raw property as before. Two tests added: junk properties values (`n/a`, a company page) and a non-profile direct payload URL.
5. The source-record fakes in `HistoricalDedupSweep.test.ts` and `UnifiedDedupMatcher.test.ts` are typed `Pick<ContactSourceRecordRepository, 'getLiveByEntity'>` and build full records, with no double cast.
6. The `getLiveByEntity` docstring names every reader `getByEntity` still serves.
7. Ledger: DW-357, DW-358 and DW-359 opened; DW-356 extended; DW-347's resolution records the user's approval and the corpus caveat.

After review, the corpus gate still reads autoMerged 1, queued 2, truncatedCandidates 0, skippedKeepSeparate 0.

## Spec Change Log

## Review Triage Log

| #   | Finding                                                                                                                                 | Verdict | Evidence                                                                                            | Route                                                       |
| --- | --------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 1   | Shared-phone wiring has no sweep-level test                                                                                             | medium  | Both DW-347 sweep tests assert only `field_scores.email`; removing `extractSharedPhone` stays green | patch                                                       |
| 2   | One side's raw value is scored on both sides, hiding normaliser collapses from the matcher                                              | low     | `pickSharedValue` returns A's raw string for both records                                           | patch (per-side raw)                                        |
| 3   | No test that the guards still block a same-connector pair sharing a non-precedence address                                              | low     | Both DW-347 tests run with `autoMerge: false`                                                       | patch                                                       |
| 4   | LinkedIn validated differently on property / direct payload / `methods[]` paths                                                         | medium  | Direct `linkedin_url` and properties accepted when non-blank; `methods[]` needs a profile URL       | patch (one profile check, raw property kept when no source) |
| 5   | Fakes still double-cast past the narrowed `Pick` type                                                                                   | low     | `as unknown as ContactSourceRecordRepository` in two test files                                     | patch                                                       |
| 6   | `getByEntity` docstring calls its remaining callers "sync paths"                                                                        | low     | `AggregateRecomputeService`, `ContactWorkflowFacade.recordFieldProvenance` also read it             | patch (docstring)                                           |
| 7   | Survivorship and provenance still read tombstoned records                                                                               | low     | `AggregateRecomputeService.ts:54`                                                                   | defer (DW-357)                                              |
| 8   | DW-347/348 reach only the sweep; the background scan and creation-time routing still score precedence values and string-compare sources | medium  | `DuplicateScanService.entityToFsRecord`, `creationTimeDedupRouting.contactDataToFsRecord`           | defer (DW-358)                                              |
| 9   | Role or shared mailboxes score as an email match                                                                                        | medium  | No role-mailbox filter in dedup; pre-existing for precedence values, widened by DW-347              | defer (DW-359)                                              |
| 10  | DW-347 resolution does not cite the user decision                                                                                       | low     | The user approved at the spec checkpoint                                                            | patch (resolution)                                          |
| 11  | Corpus gate not extended to exercise the fixes                                                                                          | low     | Gate is a no-regression check; behaviour pinned by the real-SQLite integration tests                | reject                                                      |
| 12  | DW-346 breaks the frozen "do not change candidate lookup" rule                                                                          | false   | New company/LinkedIn keys are DW-346's intent; the lookup mechanism (`getCandidates`) is unchanged  | reject                                                      |
| 13  | Oldest live record wins for company/LinkedIn, unexplained                                                                               | low     | Matches the email/phone source fallback order                                                       | patch (note)                                                |
| 14  | Spec status contradicts the ledger                                                                                                      | false   | Finalized in this step                                                                              | reject                                                      |
| 15  | DW-356 misses keys stale from tombstoned or superseded data; the seal bump is undecided                                                 | low     | Startup re-key sealed at v1                                                                         | patch (ledger text); bump stays a user decision             |
