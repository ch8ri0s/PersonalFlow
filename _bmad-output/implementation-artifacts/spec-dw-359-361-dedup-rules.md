---
title: 'Lot Z: same-source from live records only; role mailboxes are not email evidence (DW-359, DW-361)'
type: 'bugfix'
created: '2026-11-28'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'c74b6555df48022bf948f37d456ca03dc684bfc5'
context:
  - '{project-root}/src/services/kg/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** two dedup rules the user settled on 2026-11-28.

- **DW-361:** when both contacts of a pair have live source records, every path uses the connector intersection. When one side has none, the paths disagree:
  - the sweep passes ids only, so `UnifiedDedupMatcher.resolveSameSource` returns false;
  - the scan also passes the `properties.source` strings, so it falls back to a string compare and can return true, which downgrades the band.
- **DW-359:** a shared role or family mailbox (info@, team@, …) counts as an email match on every path (`buildFsPair` + the shared-address pick, used by the sweep, the scan and the creation-time check). Two different people can then reach the auto band on name similarity plus that mailbox.

**Approach (user decisions):**

- **DW-361, live records only:** when a source-record repo (or preloaded connector sets) is available and both ids are known, same-source is decided by live source records alone:
  - both sides have live records → their connector sets intersect;
  - either side has none → not same-source.
  - The `aSource`/`bSource` strings are consulted only when an id is missing (the creation-time check, whose new contact has no id yet) or when no repo is wired.
- **DW-359, role addresses ignored:** a role address gives no email evidence when scoring, neither a match nor a mismatch.
  - A role address is an email whose local part, lower-cased and with any `+tag` removed, is in one shared role list.
  - The list lives in one shared module, built from `ContactClassifier`'s automated and role/list prefixes. `ContactClassifier` reads it from there, with its own matching behaviour unchanged.
  - In `buildFsPair`, each side's scoring email is: the shared value from the shared-address pick, ignoring role addresses on both sides, if any; else that side's precedence email if it is not a role address; else none.
  - Phones and blocking keys are unchanged: role addresses still find candidates; they just do not score as identity.
- **Ledger:** close DW-359 and DW-361. New DW ids go above the highest id on dev and in open PRs (DW-367 or higher).

## Boundaries & Constraints

**Always:**

- **Corpus gate:** `corpus-migration-sweep.integration.test.ts` reports `autoMerged`, `queued`, `truncatedCandidates` and `skippedKeepSeparate` before and after each fix. If a number moves, stop and report before going on, with the pairs that changed and why.
- **Tests:**
  - DW-361 (unit and scan integration): a side with no live records means not same-source, even when the `properties.source` strings are equal. The same pair gets the same `sameSource` in the sweep and in the scan. The creation-time check (no new-contact id) still uses the string compare.
  - DW-359:
    - unit: the role check (case, `+tag`, non-role, malformed address);
    - `buildFsPair`: two contacts sharing only `info@acme.com` score email as missing, not agree; a role precedence plus a shared personal address scores agree on the personal one; a contact whose only address is a role address gets no email.
    - Integration: a sweep pair sharing only a role mailbox, with matching names, does not reach the auto band through email.
  - `ContactClassifier`'s existing tests pass unchanged.

**Never:**

- Do not change thresholds, weights, bands, normalisers, blocking keys or candidate lookup, or the merge path.
- Do not change `ContactClassifier`'s classification results.

</frozen-after-approval>

## Code Map

- `src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher.ts`: `resolveSameSource`, `sameSourceFromLiveRecords` (the fallback to strings when a side is empty).
- `src/services/kg/workflows/deduplication/HistoricalDedupSweep.ts`: `scorePair` and its comment (it cites DW-361).
- `src/services/kg/workflows/duplicateScanFields.ts`: `scanPairOf` (passes the source strings and the connector sets).
- `src/services/kg/workflows/contactWorkflow/creation/creationTimeDedupRouting.ts`: `scoreBestMatchCandidate` (no `aId`).
- `src/services/kg/workflows/deduplication/scoring/buildFsPair.ts` and `blocking/contactKeyFields.ts` (`extractSharedEmail`, `pickSharedValue`).
- `src/services/kg/integrations/ContactClassifier.ts`: `AUTO_PREFIXES` :120, `LIST_PREFIXES` :147, and how they are matched.
- Tests:
  - `UnifiedDedupMatcher.test.ts`, `buildFsPair` tests, `contactKeyFields.test.ts`, `ContactClassifier` tests;
  - `tests/integration/deduplication/dedup-path-parity.integration.test.ts`, `dedup-edited-and-new-contacts.test.ts`;
  - `corpus-migration-sweep.integration.test.ts` (the gate).

## Tasks & Acceptance

**Execution:**

- [x] DW-361: live-records-only same-source; tests
- [x] DW-359: shared role list (classifier unchanged), role-aware scoring email in `buildFsPair`; tests
- [x] Corpus gate before and after each fix; record the numbers
- [x] Ledger: close DW-359 and DW-361 (`status: done 2026-11-28` + `resolution:`)

**Acceptance Criteria:**

- **Same source:** given two persisted contacts, A with live Apple records and B with none, with equal `properties.source` strings, the sweep and the scan both report not same-source.
- **Role mailbox:** given two contacts sharing only `info@acme.com` and similar names, the email field scores as missing on every path.
- **Gate:** the corpus numbers are reported; a move stops the work for a user decision.

## Verification

**Commands:**

- `npm run typecheck`, `npm run lint` -- expected: clean
- `npx vitest run tests/unit/services/kg tests/unit/plugins/gmail tests/unit/electron/initialization` -- expected: all pass
- `npx vitest run --project node-db tests/integration/deduplication tests/integration/kg` -- expected: all pass; record the corpus numbers

## Implementation Notes

**Corpus gate** (`corpus-migration-sweep.integration.test.ts`): baseline autoMerged 1, queued 2, truncatedCandidates 0, skippedKeepSeparate 0. After DW-361: 1 / 2 / 0 / 0. After DW-359: 1 / 2 / 0 / 0. No number moved. (`scanned` reads 5005 or 5006 from run to run, which the test documents: an auto-merged loser can drop out before its page loads.)

**DW-361.**

- `UnifiedDedupMatcher.sameSourceFromLiveRecords` returns `undefined` only when a side cannot be read: no preloaded set, and no repo or no id. It returns false when either side's set is empty, and intersects otherwise. It still short-circuits before reading B when A cannot be read (the creation-time path makes no extra repo read). The `resolveSameSource` doc is updated.
- Scan loader: `duplicateScanFields.loadChunkConnectors` gives every contact of a loaded chunk a set, empty when it has no live record. `scanPairOf` no longer defaults to an empty set, so a contact that was not loaded (failed load, past the deadline) passes no set. The matcher then reads it by id like the sweep does, or compares strings when no repo is wired. Without this, the new rule would have turned a failed load into "not same-source" for every pair.
- Comments updated in `HistoricalDedupSweep.scorePair`, `DuplicateScanService.scoreContactPair`, the `duplicateScanFields` module doc and the `buildFsPair` module doc.
- `scoreNormalized` resolves same-source the same way, but `sameSource` only changes the band and `scoreNormalized` returns no band, so the rule has no observable effect there.

**DW-359.**

- New leaf module `src/shared/matching/roleEmailAddresses.ts` (no imports, per the directory's README) holds `AUTOMATED_LOCAL_PARTS` (was `AUTO_PREFIXES`), `ROLE_LOCAL_PARTS` (was `LIST_PREFIXES`) and `isRoleEmailAddress`, which trims, lower-cases, removes a `+tag` and matches the exact local part. A malformed address returns false.
- `ContactClassifier` imports both lists. `PREFIX_RULES.patterns` and `matchesPrefix` are widened to `readonly string[]`; matching is unchanged (exact lower-cased local part, no `+tag` stripping).
- `contactKeyFields.extractSharedEmail` takes an optional `ignore`, which drops matching addresses from both sides' precedence value and list before the shared pick. Only `buildFsPair` passes it, so blocking is untouched.
- `buildFsPair` nulls a side's precedence fallback (`fields.email`) when it is a role address. A non-string value passes through as before.
- `emailParser.ts` `MACHINE_SENDER_PREFIXES` is left alone; its "see also" comment now points to `roleEmailAddresses.ts`.

**Tests.**

- New:
  - `tests/unit/shared/matching/roleEmailAddresses.test.ts`;
  - `tests/unit/services/kg/workflows/duplicateScanFields.test.ts` (loaded-empty vs unloaded sets).
- Added cases:
  - `UnifiedDedupMatcher.test.ts`: DW-361 empty side on A and on B, empty preloaded set, missing id uses the strings without a repo read, no repo uses the strings;
  - `contactKeyFields.test.ts`: `ignore`;
  - `creationTimeDedupRouting.test.ts`: the `buildFsPair` role cases, driven through `scoreBestMatchCandidate`: shared `info@` only → missing; role precedence plus a shared personal address → agree on the personal one; a role-only side → no email; personal addresses unchanged (the role-precedence fallback → disagree case was added after review);
  - `dedup-path-parity.integration.test.ts`: role-mailbox pair on the sweep and the scan: email missing, not auto (with the fix reverted the pair reaches the auto band, so the test pins it); the creation-time check, with a repo-wired matcher and a candidate holding a live record, still uses the string compare.
- Changed expectations:
  - `UnifiedDedupMatcher.test.ts` "a side with no live record falls back to the source strings": now expects false, renamed for DW-361. This is the rule change.
  - `dedup-path-parity` "a side with no live record falls back to the properties.source compare": now the acceptance test (A live Apple, B none, equal strings → not same-source on the sweep and the scan).
  - `dedup-path-parity` failed-load case: `sameSource` is now false, not true. With no preloaded sets, the matcher (repo wired) reads the live records by id (apple vs gmail) instead of comparing the equal strings.
- `ContactClassifier` suites pass unchanged.

**Deviation.** The `buildFsPair` cases are not in a `scoring/buildFsPair.test.ts` file. The ADR-009 gate (`tests/unit/architecture/dedup-test-surface.test.ts`) refuses new `scoring/` imports under `tests/unit/services/kg/workflows/deduplication/`. They run instead through the creation-time entry point, which uses the same builder, and through the sweep/scan integration case.

**After review:**

1. `scoreNormalized` (`UnifiedDedupMatcher.toFsRecord`) applies the role rule: a role address is no email evidence there either.
2. A role precedence email with nothing shared falls back to the side's first non-role address in the same precedence order (`contactKeyFields.extractEmailExcluding`), in `buildFsPair` and in `scoreNormalized`, so a real mismatch still scores disagree.
3. `isRoleEmailAddress` rejects an empty domain (`info@`).
4. DW-367 is fixed here: a throwing repo read in `liveConnectors` is logged and that side is unreadable (string fallback), so it never aborts a scan. The `duplicateScanFields` doc is corrected, and DW-367 is closed in the ledger.
5. A side known to have no live record (an empty preloaded set, or a repo read returning none) means not same-source, even when the other side is unreadable. Consequence: the creation-time check is not same-source when the candidate has no live record, and still compares strings when it has one.
6. The `scoreNormalized` same-source note is corrected (no band, so no observable effect).
7. Both lists are frozen (`Object.freeze([...] as const)`), and the stale `// Original entries` comment is dropped.
8. A `ContactClassifier` test pins that `info+x@acme.com` is not mailing_list, while `isRoleEmailAddress` says it is a role address.
9. The ledger gets DW-368 (medium: shared phones and legacy email+phone clustering), and the DW-359 resolution lists the same tests as these notes.

After-review tests:

- `UnifiedDedupMatcher.test.ts`:
  - `scoreNormalized`: shared `info@` only → email missing; role-precedence fallback → disagree, or agree on the same address;
  - missing id, other side live → strings;
  - missing id, other side known empty → false;
  - missing id plus preloaded `bConnectors` → strings;
  - A preloaded empty, B no set, no repo → false;
  - throwing repo → warning logged, strings decide, no throw;
- `creationTimeDedupRouting.test.ts`: role precedence plus `ada@x.ch` against `bob@y.ch` → disagree;
- `roleEmailAddresses.test.ts`: `info@`, frozen lists;
- `ContactClassifier.test.ts`: `+tag`.

Further changed expectation: the matcher test "a missing id still uses the source strings, without reading the repo for the other side" now expects false. Its repo returns no live record for the candidate, which is now "known empty". The string case is kept, with a candidate that has a live record.

Corpus gate after review: 1 / 2 / 0 / 0, no move.

## Spec Change Log

## Review Triage Log

| #   | Finding                                                                                      | Verdict | Evidence                                                                            | Route                                                   |
| --- | -------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 1   | Role rule missing on `scoreNormalized` (DeduplicationService / ComparisonService)            | medium  | `UnifiedDedupMatcher.toFsRecord` uses `normalizedFields.email` without a role check | patch                                                   |
| 2   | A role precedence email hides the side's personal address, losing a real mismatch            | medium  | `buildFsPair` nulls a role precedence value                                         | patch (first non-role fallback)                         |
| 3   | `info@` (no domain) counts as a role address                                                 | low     | Only `at <= 0` is rejected                                                          | patch                                                   |
| 4   | After a failed preload or past the deadline, a broken per-pair read aborts the scan (DW-367) | medium  | No per-pair catch in `processBlockPairs`                                            | patch (catch in the matcher's read; DW-367 closed here) |
| 5   | A known-empty side with an unreadable other side falls back to strings                       | low     | `sameSourceFromLiveRecords` returns undefined                                       | patch                                                   |
| 6   | The DW-361 note claims an effect on `scoreNormalized`                                        | low     | `sameSource` only changes the band, which `scoreNormalized` does not return         | patch (wording)                                         |
| 7   | Shared lists can change at runtime                                                           | low     | Plain arrays, Set built at load                                                     | patch (freeze)                                          |
| 8   | No test pins the classifier's lack of `+tag` stripping                                       | low     | List test is near-tautological                                                      | patch                                                   |
| 9   | Shared phones (switchboard) and legacy exact clustering still count as identity              | medium  | `extractSharedPhone`; `generatePrimaryDedupeKey`                                    | defer (DW-368)                                          |
| 10  | Stale `// Original entries` comment                                                          | low     | Leftover from the classifier                                                        | patch                                                   |
| 11  | Ledger and spec list the tests differently                                                   | low     | Three vs four `buildFsPair` cases                                                   | patch                                                   |
| 12  | Missing-id + preloaded `bConnectors` branch untested                                         | low     | No unit case                                                                        | patch                                                   |
| 13  | Spec note says the `emailParser.ts` comment is still stale                                   | low     | Already updated in this diff                                                        | patch (wording)                                         |
| 14  | Ledger closes items while the spec is under review                                           | false   | Spec is finalized in this step                                                      | reject                                                  |
