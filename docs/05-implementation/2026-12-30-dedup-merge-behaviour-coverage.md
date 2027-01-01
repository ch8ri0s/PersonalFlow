# Dedup, conflicts and merge suggestions: expected behaviour vs tests

Date: 2026-12-30. Scope: contact deduplication (detection, bands, review queue, sweep), merge conflicts (which value wins), merge suggestions and merge execution (lifecycle, N-way merge, undo).

Sources for the expected behaviour: specs `002-dedup-merge-optimization`, `003-group-dedup-backend`, `004-merge-field-selection`, Epic 52, AD-23, `src/services/kg/CLAUDE.md`, `docs/05-implementation/2026-07-07-aggregation-rules-design.md`, and the code (canonical where a spec disagrees). The deferred-work ledger was checked for every finding.

## How to read it

- **Covered**: an integration test on real SQLite pins it (or a pure unit test, for pure scoring logic).
- **Weak**: only a mocked unit test, or an integration test whose assertion does not reach the behaviour.
- **Not covered**: no test.
- **Added**: closed by this change. New tests run on the production composition (`CoreServiceRegistry` over a temp database, full migration chain; `tests/helpers/dedupRealWiring.ts`), in:
  - `tests/integration/deduplication/dedup-review-lifecycle.real-wiring.integration.test.ts` (**R**)
  - `tests/integration/deduplication/merge-undo.real-wiring.integration.test.ts` (**M**)
- **Known failure**: a test that fails because of a real bug, marked `it.fails` with a ledger entry. It turns CI red when the bug is fixed, so the marker goes with the fix.

Most older dedup suites (`dedup-suggestions-conflicts`, `deduplication-merge`, `merge-field-selection`, `scan-duplicates-e2e`, `corpus-migration-sweep`) build a hand-written schema and wire services by hand. That is why several "covered" rows were re-checked on the production wiring.

## A. Deduplication

| ID  | Expected behaviour                                                                                      | Before          | Now / tests                                                                |
| --- | ------------------------------------------------------------------------------------------------------- | --------------- | -------------------------------------------------------------------------- |
| A1  | One threshold config: auto ≥ 0.93, review 0.65–0.93, no match < 0.65                                    | Covered (unit)  | `thresholdSingleSource`, `DeduplicationConfig` tests                       |
| A2  | Callers with no threshold use the review threshold (no literal 0.7/0.8/0.85)                            | Covered (unit)  | same                                                                       |
| A3  | A keep_separate rule always gives no match                                                              | Covered         | `FellegiSunterMatcher` unit, dismissal tests                               |
| A4  | Same-source pairs never auto-merge (downgraded to review)                                               | Covered         | `corpus-migration-sweep`, `dedup-path-parity`                              |
| A5  | Same-source = shared live connector; tombstones don't count; strings only as fallback                   | Covered         | `dedup-path-parity`, `dedup-edited-and-new-contacts`                       |
| A6  | Auto band needs an identity key or two agreeing fields                                                  | Weak (unit)     | **Added** R: sweep never auto-merges a names-only pair                     |
| A7  | A disagreeing identity key caps the band at review                                                      | Weak (unit)     | **Added** R: same name + email, different phone → queued, not merged       |
| A8  | Phonetic bands 1.0 / 0.8 / 0.7                                                                          | Covered (unit)  | phonetic corpus test                                                       |
| A9  | Each scored pair carries a per-field breakdown                                                          | Covered (unit)  |                                                                            |
| A10 | The scan skips keep_separate pairs and stores only pairs above threshold                                | Covered         | scan unit tests, `scan-duplicates-e2e`                                     |
| A11 | Re-scanning a stored scan pair never resets its status                                                  | Not covered     | Left: `duplicate_suggestions` has no UI consumer any more                  |
| A12 | The scan stores no pair naming a contact deleted meanwhile                                              | Covered         | `duplicate-scan-deleted-contacts`                                          |
| A13 | Detection drops a cluster only when every pair is dismissed                                             | Covered         | `dedup-suggestions-conflicts`; design question **DW-1320**                 |
| A14 | Clean slate: detection replaces pending groups; none found → kept                                       | Covered         | `dedup-suggestions-conflicts`; decision **DW-1319** (wipes manual groups)  |
| A15 | Group confidence = real pair score; priority = confidence × 100                                         | Covered         |                                                                            |
| A16 | Queue sorted by confidence, then newest                                                                 | Covered (unit)  | `DuplicateGroupRepository` tests                                           |
| A17 | Clustering is transitive (A~B, B~C → one group)                                                         | Covered         | `dedup-suggestions-conflicts`                                              |
| A18 | Dismiss → status dismissed + keep_separate for every pair; pair not suggested again                     | Covered         | **Added** R on production wiring; merge + undo case fixed and passing M (**DW-24**, 2026-12-30) |
| A19 | "Not duplicate" writes keep_separate; "skip" writes nothing                                             | Weak (unit)     | **Added** R                                                                |
| A20 | keep_separate is ignored when the pair has keep_together                                                | Covered         | (this rule is what turns DW-24 into a user-visible bug)                    |
| A21 | One rule per unordered pair                                                                             | Covered         |                                                                            |
| A22 | Manual group: confidence 1, priority 100, deduped by members; bad ids/types refused                     | Weak (unit)     | **Added** R                                                                |
| A23 | Sweep auto-merges only auto band, cross-source, both sides sourced; skips keep_separate                 | Partly          | same/disjoint/unknown source were covered; **Added** R: identity disagree, names only, dismissed pair, positive control |
| A24 | A failed sweep auto-merge is queued for review, not lost                                                | Not covered     | **Added** R                                                                |
| A25 | Sweep auto-merge only fills empty survivor fields                                                       | Weak            | **Added** R                                                                |
| A26 | Re-running the sweep is idempotent                                                                      | Covered         | `corpus-migration-sweep`                                                   |
| A27 | Creation, hash path: exact key match is reported as a duplicate                                         | Covered         | `ThresholdDetection`; latent ungated auto-merge **DW-1321**                |
| A28 | Creation, similarity path: auto-merge only on auto band; all emails/phones scored                       | Covered         | `dedup-path-parity`                                                        |
| A29 | Creation-time auto-merge fills only; conflicts are warned                                               | Not covered     | Left: only reachable with `auto_merge: true`, which no caller passes (DW-1321) |
| A30 | Background check after save queues review groups, never merges, never fails the save                    | Covered         | `dedup-edited-and-new-contacts`, `announceQueuedDuplicates`                |
| A31 | Dedup jobs run one at a time; cancel returns CANCELLED                                                  | Covered (unit)  |                                                                            |
| A32 | `find-for-entity` returns the groups a contact is in                                                    | Not covered     | Fixed, passing R (**DW-1318**; spec 002 response shape)                                          |

## B. Conflicts (which value wins)

| ID  | Expected behaviour                                                                     | Before         | Now / tests                                                     |
| --- | -------------------------------------------------------------------------------------- | -------------- | --------------------------------------------------------------- |
| B1  | `properties`: duplicate value fills only empty survivor fields                         | Covered        | `dedup-suggestions-conflicts`                                   |
| B2  | `manual`: primary kept unless overridden (by entity id or literal)                     | Covered        | `dedup-suggestions-conflicts`                                   |
| B3  | `confidence`: duplicate wins only with strictly higher confidence                      | Weak (unit)    | Left: no user path uses it (UI and sweep use the other two)     |
| B4  | A merge pins the fields it changed                                                     | Weak (unit)    | **Added** M                                                     |
| B5  | Disagreeing free text is `needs_manual` unless pinned                                  | Covered (unit) | The flag has no consumer (no manual-resolve UI); noted, not tested |
| B6  | Pin/unpin from the review panel persists and wins                                      | Weak (unit)    | Left                                                            |
| B7  | Provenance is written by the path that decided the stored values                       | Covered        | provenance tests (DW-363/365/366)                               |

## C. Merge execution, history and undo

| ID  | Expected behaviour                                                                                  | Before         | Now / tests                                                                  |
| --- | --------------------------------------------------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------- |
| C1  | A merge is all-or-nothing                                                                           | Covered        | `dedup-suggestions-conflicts` (atomic failed merge)                          |
| C2  | Self-merge and Contact↔Company merge refused; missing ids dropped                                   | Covered        |                                                                              |
| C3  | One history row + one snapshot per entity                                                           | Covered        |                                                                              |
| C4  | Losers' interactions move to the survivor and back on undo                                          | Covered        | `merge-interactions`                                                         |
| C5  | Losers are soft-deleted; their source records move to the survivor                                  | Weak (unit)    | **Added** M (and back on undo)                                               |
| C6  | Sensitivity carries to the survivor; undo never lowers privacy                                      | Covered        | `merge-sensitivity`                                                          |
| C7  | N-way merge: one contact left with exactly the selected emails/phones; any proposed group mergeable | Weak           | **Added** M controls; fixed, passing M (**DW-1317** representative's unselected email kept, **DW-1316** groups of 11+) |
| C8  | A transferred relation is never duplicated                                                          | Covered        |                                                                              |
| C9  | Names required; empty email/phone selections valid                                                  | Covered (unit) |                                                                              |
| C10 | A merge records keep_together survivor ↔ each loser; a failed merge records nothing                 | Not covered    | **Added** M                                                                  |
| C11 | Blocking keys recomputed after merge and undo                                                       | Covered        | `dedup-edited-and-new-contacts`                                              |
| C12 | `kg:change` after commit only (survivor updated, losers deleted; undo re-creates)                   | Covered        | `graph-change-workflow-writes`                                               |
| C13 | Undo restores losers (same ids), survivor properties, relations, pins (keeping user pins), sources  | Covered (partly) | **Added** M: merge pins removed, user pin kept, source records given back  |
| C14 | Double undo refused; undoing one merge never changes another                                        | Weak           | **Added** M newest-first control; fixed, passing M: out-of-order undo is refused (**DW-1315**)         |
| C15 | Snapshots never expire                                                                              | Not covered    | **Added** M                                                                  |
| C16 | Undo eligibility reports post-merge edits                                                           | Weak (unit)    | **Added** M (UTC); fixed, passing M in Los Angeles and Tokyo (**DW-1314**)             |
| C17 | History newest first, paginated                                                                     | Covered        |                                                                              |
| C18 | "Merge into existing" on a proposal applies only ticked fields                                      | Covered        | `suggestion-merge-into-existing`                                             |
| C19 | A review group reaches `merged` / `skipped`                                                         | Not covered    | Left (renderer orchestration); **DW-1322**                                   |

## Update 2026-12-30: the six bugs are fixed

The owner chose to fix DW-24 and DW-1314 to DW-1318. Every known-failure test above is now a plain passing test, with the same or stricter assertions; the ledger entries carry the resolution. Spec 002 FR-034 was settled on 2026-12-31: the owner decided there is no limit on group size, so detection stays uncapped. Open decisions left: DW-1319 to DW-1322, which are unchanged.

## Summary (as first mapped)

58 behaviours: 38 covered before, 13 weak or partly covered, 7 not covered. This change adds 19 passing tests and 7 known-failure tests (26 in total) on the production wiring. Rows that got new tests: A6, A7, A18, A19, A22, A23, A24, A25, B4, C5, C7, C10, C13, C14, C15, C16 (16); rows with a known failure: A18, A32, C7, C14, C16. Five rows are left uncovered on purpose, with the reason in the table (A11, A29, B3, B6, C19).

The bugs found are DW-24 (symptom now verified), DW-1314, DW-1315, DW-1316, DW-1317 and DW-1318. Four entries are decision-needed or latent with no failing test: DW-1319, DW-1320, DW-1321 and DW-1322.

## Mutation checks run on the new tests

Each guard below was disabled by hand (then restored) to confirm that a new test fails without it:

- the identity-disagreement cap and the corroboration rule in `FellegiSunterMatcher.applyEvidenceGate`;
- the sweep's keep_separate skip and its review fallback after a failed auto-merge;
- the survivorship revert in `executeUndoMerge`.
