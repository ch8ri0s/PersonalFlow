---
title: '49-2 Graph-wide gap rollup'
type: 'feature'
created: '2026-10-15'
status: 'done'
baseline_commit: 'fe948f6fce609e0019d94a73dd66a1ca87ede8b0'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/49-2-graph-wide-gap-rollup.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-49-context.md'
  - '{project-root}/src/repositories/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** There is no graph-wide count of the seven gap types, so 49.5 and the MCP `weekly-review` have nothing to render, and `crm-summary` reports 0 orphans and 0 missing-info contacts on every base because it queries a nonexistent `e.entity_type` column (archived Beads `PersonalFlow-tk8`).

**Approach:** Add `gapRollup()` returning `{ total, open }` per `gap_type`. Extract 49.1's per-contact rules into one pure evaluator that `analyze` keeps using; the rollup bulk-loads every contact's inputs in a constant number of queries and runs the same evaluator in memory, so parity holds by construction. Fix the `crm-summary` column and make it report errors instead of 0.

## Boundaries & Constraints

**Always:**

- One rule definition: `analyze` and `gapRollup` both call the extracted evaluator; `gapPresence.ts` stays the only presence definition.
- Constant number of queries, independent of contact count; no per-contact query and no `analyze` call per contact.
- `open === total` for every type (no disposition store until 49.4).
- `RECENCY_HALF_LIFE_DAYS` only; `gapRollup()` takes no options.
- Repository: extends `BaseRepository`, no try/catch, `.all(...)[0]` for single rows, registered and exported, with its own test.
- Interaction recency mirrors the shipped bounded read: newest `occurred_at` at or before `now + window` (#958).

**Never:**

- Change `analyze` output for any input (existing 49.1 suites must pass unchanged, except refactor-internal mocks).
- MCP tools importing a repository (only container wiring does); `crm-summary` keeps its own orphan SQL, held equal by a test.
- A migration, IPC, renderer, MCP tool registration, or an Epic 48 probe (`relation_provenance` stays omitted).

## I/O & Edge-Case Matrix

| Scenario       | Input / State                                                     | Expected Output / Behavior                                                            | Error Handling                                     |
| -------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Mixed base     | Contacts covering every 49.1 branch                               | Each `total` equals the count of contacts whose `analyze` includes that type          | N/A                                                |
| Empty base     | No current contacts                                               | `{ total: 0, open: 0 }` for all seven types                                           | N/A                                                |
| Soft-deleted   | Deleted contact; deleted Note; relation to a deleted endpoint     | Contact excluded; note ignored; relation still counts for orphan                      | N/A                                                |
| Far-future row | Newest `contact_interactions` row beyond horizon, older valid row | Older row used, as in `analyze`                                                       | N/A                                                |
| Query failure  | Missing table / SQL error                                         | `success: false`, never zeros                                                         | `safeExecute`                                      |
| crm-summary    | Same base                                                         | `orphan_contacts` equals rollup `orphan.total`; tags and missing-info are real values | Tool returns its error response on a query failure |

</frozen-after-approval>

## Code Map

- `src/services/kg/intelligence/GapAnalysisService.ts` -- `analyze` (rules at ~165-195), `toMs`, `isCurrentEmployment`, `latestInteractionMs`, `checkX` methods: extract a pure synchronous `evaluateGaps({ entityId, entity, properties, relations, relationCount, lastMs, stalenessDays, now })` plus a pure `latestOf(candidates, horizon)`; `analyze` loads and delegates.
- `src/services/kg/intelligence/gapPresence.ts` -- reuse as-is; takes `(entityId, properties, relations)`.
- `src/repositories/ContactInteractionRepository.ts` -- `getLatestInteraction(id, notAfter)`: rollup's grouped equivalent is `MAX(occurred_at) WHERE occurred_at <= ? GROUP BY contact_id`.
- `src/services/kg/crud/EntityReadService.ts:45` -- `getEntity` filters `deleted_at IS NULL` (not `is_current`): Notes join on `deleted_at IS NULL` to match. Contact population: `type = 'Contact' AND is_current = 1 AND deleted_at IS NULL`.
- `src/repositories/relation/RelationQueryRepository.ts:46` -- relations filtered `is_current = 1`. Either-direction lookups use two indexed queries (`UNION`), not `OR` across columns.
- `src/services/kg/intelligence/InsightsService.ts` -- holds `db`; `gapAnalysis` wraps in `safeExecute` (line ~64): mirror for `gapRollup`.
- `src/services/kg/IntelligenceServiceFacade.ts:429` -- add delegate beside `gapAnalysis`.
- `src/services/kg/IntelligenceService.types.ts` -- add `GapRollupCount`, `GapRollup`, interface method.
- `src/repositories/RepositoryManager.ts`, `src/repositories/index.ts` -- register/export like `ContactInteractionRepository` (line 216).
- `src/mcp/plugins/maintenance/tools/crmSummary.ts` -- `e.entity_type` in three helpers; all four helpers swallow to 0/`[]`. `tests/unit/mcp/plugins/maintenance/tools/crmSummary.test.ts:91` pins the swallow.
- `tests/integration/kg/gapAnalysisRecency.test.ts` -- seeding helpers and 10k-entity setup to reuse.

## Tasks & Acceptance

**Execution:**

- [x] `src/services/kg/intelligence/GapAnalysisService.ts` -- extract `evaluateGaps` and `latestOf` (exported, pure); `analyze` delegates -- one rule definition for both callers.
- [x] `src/repositories/GapRollupRepository.ts` -- bulk reads: contacts; presence-relevant outgoing relations (`has_email`, `has_phone`, `has_social_profile`, `works_at`, `has_note`); ids with any current relation (both directions); latest interaction per contact at or before a bound; Note `created_at` per owning contact -- constant query count.
- [x] `src/services/kg/IntelligenceService.types.ts`, `InsightsService.ts`, `IntelligenceServiceFacade.ts` -- `gapRollup()`: one `now`, group rows by contact, run `evaluateGaps`, tally all seven keys, `open = total`, `safeExecute`.
- [x] `RepositoryManager.ts`, `index.ts` -- register and export.
- [x] `crmSummary.ts` -- `e.type` in three helpers; remove the four try/catch swallows so errors reach the tool's error response; docblock: `orphan` is shared with the rollup, `contacts_missing_info` is a separate predicate.
- [x] `tests/unit/repositories/GapRollupRepository.test.ts` -- each read on real SQLite, plus an SQL error that propagates.
- [x] `tests/integration/kg/gapRollupParity.test.ts` -- every branch in story Task 4.1; per-type parity with `analyze`; orphan equals real-SQLite `crm-summary`; empty base; failure; 1k < 500 ms and 10k < 2 s.
- [x] `crmSummary.test.ts` -- replace the swallow test with error-propagation; add a real-SQLite test that is red with the old column.
- [x] `sprint-status.yaml` -- `49-2-graph-wide-gap-rollup: done` inside the PR.

**Acceptance Criteria:**

- Given the existing 49.1 unit and integration suites, when run after the refactor, then they pass without assertion changes.
- Given `check:repo-coverage`, `typecheck`, `lint`, when run, then they pass.

## Design Notes

Why not hand-port presence to SQL: `hasMeaningfulValue` recurses into arrays and nested objects and trims with JS whitespace semantics; SQL `TRIM` and `json_tree` diverge on tabs, NBSP and nesting. Bulk-load plus the shared evaluator keeps one definition and a constant query count. If the 10k budget is missed, profile first; porting presence to SQL behind the parity suite is the fallback, recorded in Implementation Notes.

## Verification

**Commands:**

- `SKIP_REBUILD=true npx vitest run tests/integration/kg/gapRollupParity.test.ts tests/integration/kg/gapAnalysisRecency.test.ts tests/unit/repositories/GapRollupRepository.test.ts tests/unit/services/kg/intelligence/ tests/unit/mcp/plugins/maintenance/` -- expected: all pass
- `npm run typecheck && npm run lint && npm run check:repo-coverage` -- expected: exit 0

## Implementation Notes

- **Presence in JS (Open Question 2):** bulk-load plus the shared `evaluateGaps`, as the Design Notes recommend. Five queries per rollup (contacts, connected ids, presence relations, note timestamps, latest interactions). Measured locally: 1k contacts in ~5 ms, 10k in ~40 ms, so no SQL port was needed. Profiling first found the Note join seeking `idx_entities_deleted` (scanning every live entity per note, ~740 ms at 10k); `+n.deleted_at` forces the primary-key seek.
- **Rollup body lives in `src/services/kg/intelligence/gapRollup.ts`** (`computeGapRollup(repo, now)`), not inline in `InsightsService`: inlining pushed `InsightsService.ts` past the 500-line `max-lines` limit. `InsightsService.gapRollup` passes one `Date.now()` and wraps it in `safeExecute`.
- `GAP_ORDER`, `toMs`, `parseProperties`, `latestOf` and `evaluateGaps` are exported from `GapAnalysisService.ts`; the rule bodies moved from private methods to module functions unchanged. `GapEvaluationInput.entity` is `{ created_at?: string | Date | null }` so a raw row (NULL `created_at`) fits.
- Relation properties that are not valid JSON read as `{}` in the rollup. `gapAnalysis` throws for such a contact, so there is no per-contact answer to match, and one corrupt row should not fail the whole rollup.
- `crm-summary` orphan SQL keeps `e.is_current = 1` without `deleted_at IS NULL`. Soft delete sets both, so the counts agree; a row with `is_current = 1` and `deleted_at` set would diverge.
- Shared minimal real-SQLite schema for the unit tests: `tests/helpers/gapRollupTestDb.ts`. Unit coverage for the rollup service path: `tests/unit/services/kg/intelligence/InsightsService.gapRollup.test.ts`.
- Mutation-checked: dropping the deleted-note filter or the interaction bound turns the parity test red; the old `e.entity_type` column turns the real-SQLite `crm-summary` test red.

## Spec Change Log

## Review Triage Log

| #   | Layer                   | Finding                                                                                                                              | Verdict | Evidence                                                                                                                                                                        | Route                          |
| --- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| 1   | blind, edge             | `crm-summary` orphan SQL lacks `deleted_at IS NULL`; rollup requires it                                                              | low     | Soft delete sets both today, so counts agree; a row with only one flag diverges. One-line correction                                                                            | patch                          |
| 2   | edge                    | `getMissingInfoCount`: string `emails`/`phones` makes `json_array_length` raise, failing the whole tool now that the swallow is gone | medium  | `entityToContact.ts:14-25` handles bare-string and JSON-string values, so the state exists in production data                                                                   | patch                          |
| 3   | edge                    | `getTopTags`: string `tags` makes `json_each` raise                                                                                  | medium  | Same evidence as #2                                                                                                                                                             | patch                          |
| 4   | edge                    | Invalid `properties` JSON on any contact raises in missing-info and tags                                                             | medium  | Same root cause as #2 (malformed shapes now fail the tool); guard with `json_valid`                                                                                             | patch                          |
| 5   | verification-gap        | Only `getRelationshipCount`'s error path is tested; the other three helpers could re-swallow undetected                              | medium  | Pre-verified: `mock_get` throws on the first call, so later helpers never run                                                                                                   | patch                          |
| 6   | blind, edge             | Parity is claimed "by construction", but invalid relation JSON reads `{}` in the rollup while `analyze` throws                       | low     | `parseRelationProperties` vs `mapRowToRelation`; the docs overstate parity                                                                                                      | patch (document the exception) |
| 7   | blind                   | `relationCount` receives 0/1 from the rollup though documented as a count                                                            | low     | `gapRollup.ts` passes `connected.has(id) ? 1 : 0`; a future count-based rule would diverge. Rename is a direct correction                                                       | patch                          |
| 8   | blind                   | `getNoteTimestamps` comment ambiguous on which plan was slow                                                                         | low     | Reads "with it" where "it" can mean the `+`; direct correction                                                                                                                  | patch                          |
| 9   | blind                   | Story file `Status: done` before review; story tasks unticked                                                                        | low     | Status flips to done in the PR anyway; add a pointer to this spec as the record                                                                                                 | patch                          |
| 10  | blind                   | Spec `context:` paths are absolute into a temporary worktree                                                                         | low     | Introduced by this run; restore `{project-root}/`                                                                                                                               | patch                          |
| 11  | blind                   | `epic-49-context.md` and story 49-4 still say the rollup is set-based SQL and 49.4 owns an `open` SQL                                | medium  | The rollup now evaluates in JS; 49.4 would be specced against a design that does not exist                                                                                      | patch (planning docs)          |
| 12  | blind                   | No exhaustiveness check that `GAP_ORDER` covers `GapType`                                                                            | low     | Taxonomy is closed; `analyze` ordering has the same dependency since 49.1; fix adds type machinery                                                                              | reject                         |
| 13  | blind                   | Wall-clock perf assertions may flake                                                                                                 | low     | Measured 5 ms / 40 ms against 500 ms / 2 s budgets; the spec requires timed budgets                                                                                             | reject                         |
| 14  | blind                   | Seed lacks `is_current = 0` with `deleted_at IS NULL`, self-relation, incoming `has_note`                                            | false   | Updates are in place and soft delete sets both flags; both paths read only outgoing `has_note` (`r.from_entity_id`), and self-relations count as connected in both              | reject                         |
| 15  | blind                   | `getLatestInteractions` aggregates rows of non-live contacts                                                                         | low     | Extra rows are dropped in JS; no measured cost                                                                                                                                  | reject                         |
| 16  | blind, verification-gap | `RepositoryManager.getGapRollupRepository()` has no production caller                                                                | low     | Same pattern as `ContactInteractionRepository`, also registered and constructed directly by `InsightsService`                                                                   | reject                         |
| 17  | blind                   | Test helper hand-writes schema DDL                                                                                                   | low     | Precedent across repository tests; the parity suite runs on migrations                                                                                                          | reject                         |
| 18  | edge                    | Five reads are not one snapshot                                                                                                      | low     | Reads are synchronous on one connection; only a cross-process write between statements shifts a dashboard count                                                                 | reject                         |
| 19  | edge                    | Cached `last_interaction_at` in `analyze` vs live read in rollup                                                                     | false   | `analyze` also reads `contact_interactions` live, and every writer of `last_interaction_at` writes that row in the same call (`ContactInteractionRepository.recordInteraction`) | reject                         |
