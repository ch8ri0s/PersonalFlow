---
title: 'Story 95.1: One person-to-person vocabulary'
type: 'feature'
created: '2026-12-16'
status: 'done'
baseline_commit: '1fb26cdd3'
route: 'dispatch'
review_loop_iteration: 0
story_key: '95-1-one-person-to-person-vocabulary'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-95-context.md'
  - '{project-root}/src/database/CLAUDE.md'
final_revision: 'b9187439e95be4e9b9c8417a691da82653ccb30c'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The app's IPC accepts only `reports_to` / `manages` / `colleagues` between people, while MCP `link-contacts` uses `knows`, `colleague_of`, `family_of`, … — the two cannot read each other's relations. Nothing stops the same fact being stored twice (A knows B and B knows A; A reports_to B and B manages A).

**Approach:** One shared module of ten person-to-person types (symmetric set, inverse map, en/fr wording keys) feeds the IPC schema, the MCP vocabulary and the `RelationType` union. The validator enforces Contact↔Contact and refuses reverse/inverse duplicates with a message that names the existing relation; a forward migration renames legacy `colleagues` to `colleague_of`.

## Boundaries & Constraints

**Always:**

- Types (decided by Olivier 2026-12-15): symmetric `knows`, `colleague_of`, `classmate_of`, `neighbor_of`, `family_of`; directed `reports_to`↔`manages` (inverse pair), `mentored_by`, `referred_by`, `introduced_by`.
- One row per relation. A create is refused when a current (`is_current = 1`, `deleted_at IS NULL`) relation already holds the same fact: same `(from,to,type)`; or `(to,from,type)` for a symmetric type; or `(to,from,inverse)` for `reports_to`/`manages`.
- Person types are valid only between two `Contact` entities (the entity type for people).
- The check lives in `RelationshipValidator`, so IPC `kg:relation:create` and MCP `link-contacts` both hit it.
- Migration is self-contained (`import type` only), sync `up`, idempotent, fix-forward.

**Never:**

- No CHECK constraint on `relation_type`; no new tables; no UI beyond translated labels (95.2 owns the profile card).
- Do not delete or merge existing reverse pairs already stored — the rule applies to new creates only.
- Do not change MCP served tools (95.7) or path finding (95.4/95.6).
- Keep `met_at`, `works_at`, `formerly_at` in `LINK_RELATION_TYPES`.

## I/O & Edge-Case Matrix

| Scenario              | Input / State                                          | Expected Output / Behavior                       | Error Handling                                                                                 |
| --------------------- | ------------------------------------------------------ | ------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| New relation          | create A `knows` B, nothing stored                     | saved                                            | N/A                                                                                            |
| Symmetric reverse     | B `knows` A current; create A `knows` B                | refused                                          | `ServiceResult` error: "Ana Ruiz and Ben Ortiz are already recorded: Ben Ortiz knows Ana Ruiz" |
| Inverse pair          | B `manages` A current; create A `reports_to` B         | refused                                          | same message form, naming the stored relation                                                  |
| Ended reverse         | B `knows` A with `is_current = 0`                      | create A `knows` B saved                         | N/A                                                                                            |
| Directed, not inverse | B `mentored_by` A current; create A `mentored_by` B    | saved (different fact)                           | N/A                                                                                            |
| Wrong endpoint        | A `knows` Company X                                    | refused                                          | "knows links two people"                                                                       |
| Legacy row            | `colleagues` A→B                                       | becomes `colleague_of`, same id/props/dates      | N/A                                                                                            |
| Legacy conflict       | `colleagues` A→B and `colleague_of` A→B or B→A current | `colleagues` row soft-deleted (`deleted_at` set) | N/A; second run no-op                                                                          |

</frozen-after-approval>

## Code Map

- `src/shared/relations/personRelationTypes.ts` -- NEW: `PERSON_RELATION_TYPES` (as const), `SYMMETRIC_PERSON_RELATION_TYPES`, `INVERSE_PERSON_RELATION` (`reports_to`↔`manages`), `isPersonRelationType()`, `personRelationLabelKey(type, side: 'from'|'to')` → i18n key. Pure, no imports from services (plugin/shared purity).
- `src/electron/validation/relationSchemas.ts:8-25` -- z.enum: replace `reports_to, manages, colleagues` with spread of `PERSON_RELATION_TYPES`.
- `src/mcp/catalog/vocabularies.ts:47-60` -- `LINK_RELATION_TYPES` = `[...PERSON_RELATION_TYPES, 'met_at', 'works_at', 'formerly_at']` (adds `manages`). Consumer: `relationshipEntries.ts:51`.
- `src/services/kg/RelationshipService.types.ts:12-41` -- union gains `PersonRelationType` (reports_to/manages already there); leave `| string` use-sites (AD-15 legacy).
- `src/services/kg/intelligence/nl-query-types.ts:27` -- `'reported_to'` is not a type anywhere; fix to `'reports_to'` (broken window).
- `src/services/kg/validation/RelationshipValidator.ts` -- `registerDefaultRules` (`:475-560`): for each person type `typeCompatibilityRules.set(t, {from_types:['Contact'], to_types:['Contact']})` and a custom validator `no_duplicate_person_fact` (pattern: `tagged_with` `:598-615`) that queries `relations` via `this.db.all` (pattern `fetchExistingRelations` `:668`) for the three duplicate shapes and names the stored relation using `context.from_entity.name`/`to_entity.name`. Errors surface via `RelationValidationHelper.ts:43` as `Relationship validation failed:
…`.
- `src/database/migrations/20261216000000-person-relation-colleagues-to-colleague-of.ts` -- NEW. Copy shape of `20261210000000-last-interaction-recorded-sources-only.ts`; conflict handling like `20260706000000-fix-participated-in-direction.ts:27` (unique index `idx_relations_unique_active` on `(from,to,type) WHERE deleted_at IS NULL`). Soft-delete conflicting rows first, then UPDATE the rest.
- `src/renderer/src/hooks/domain/useGraphModel.seedEdges.ts:262` -- edge `label` = translated wording for person types (fallback: current underscore-replace). Edge labels are not rendered today (`renderEdgeLabels:false`); this keeps the attribute correct for 95.2+.
- `src/renderer/src/i18n/locales/{en,fr}.json` -- new `relationTypes.<type>.from` / `.to` (e.g. `reports_to.from` "reports to", `.to` "manages"; symmetric: same text). Remove unused `graph.legend.colleagues/reportsTo/manages` only if grep confirms no reader.
- `src/renderer/src/utils/relationshipTransformers.ts` -- dead in production (only its test and a mock import it). Do not extend it; labels come from `relationTypes.*`. Leave it untouched (removal is out of scope; ledger a DW entry).
- Test fixtures using `'colleagues'`: `tests/unit/components/RelationshipGraph/sigmaReducers.test.ts:183-224`, `tests/unit/hooks/useGraphModel.seedEdges.test.ts:194-258`, `src/renderer/src/hooks/domain/__tests__/useGraphModel.test.ts:653` -- they are arbitrary edge types; leave unless they break.

## Tasks & Acceptance

**Execution:**

- [x] `tests/unit/shared/relations/personRelationTypes.test.ts` -- red first: list of 10, symmetric set, inverse map round-trip, every type has en+fr `.from`/`.to` keys -- locks the vocabulary.
- [x] `src/shared/relations/personRelationTypes.ts` -- create module.
- [x] `tests/unit/validation/relationSchemas.test.ts`, new `tests/unit/mcp/catalog/vocabularies.test.ts` -- drift tests: every person type accepted by the IPC enum and in `LINK_RELATION_TYPES`; `colleagues` rejected; no person-like type outside the module.
- [x] `relationSchemas.ts`, `vocabularies.ts`, `RelationshipService.types.ts`, `nl-query-types.ts` -- derive from the module.
- [x] `tests/unit/services/kg/validation/RelationshipValidator.test.ts` -- I/O matrix rows 1-6.
- [x] `RelationshipValidator.ts` -- type rules + duplicate validator.
- [x] `tests/unit/database/migrations/20261216000000-person-relation-colleagues-to-colleague-of.test.ts` -- rows 7-8, idempotent second run, unrelated rows untouched.
- [x] migration file.
- [x] `useGraphModel.seedEdges.ts` + `en.json`/`fr.json` -- translated label; extend `useGraphModel.seedEdges.test.ts` for one person type.
- [x] `tests/unit/mcp/plugins/relationships/tools/linkContacts.test.ts` -- `manages` accepted by the tool schema.

**Acceptance Criteria:**

- Given the module, when any of the three consumers lists a person type the module lacks (or vice versa), then a unit test fails.
- Given an MCP `link-contacts` call creating a duplicate reverse fact, when it runs, then the assistant receives the naming error, not a raw `UNIQUE constraint failed`.
- Given `npm run mcp:snapshot:gen` / `mcp:skill:gen` parity tests, when run, then they pass (regenerate only if they fail).

## Implementation Notes

- Person rules live in `src/services/kg/validation/personRelationRules.ts` (endpoint message, `no_duplicate_person_fact`), registered from `RelationshipValidator.registerDefaultRules`; the validator's interfaces moved to `RelationshipValidator.types.ts` (re-exported) to keep the file under max-lines without a madge cycle.
- Main-process messages use English phrases from `PERSON_RELATION_PHRASES` (no i18n in main); UI wording is `relationTypes.<type>.<side>` in en/fr.
- Migration renames every `colleagues` row (soft-deleted ones too) after tombstoning live conflicts; same-direction conflict ignores `is_current` because the unique index does.
- `link-contacts` naming error pinned end to end in `tests/integration/person-relation-duplicate.integration.test.ts`. Catalog snapshot regenerated (`manages` added, order follows the module); proxy/skill parity tests passed unchanged.
- Two integration tests that wrote both directions of `knows` now use `related_to`; `createSymmetricRelation` with a person type is pinned as refused + rolled back.
- `eval/nl-query/cases.json` expectation `reported_to` → `reports_to` (follows the nl-query-types fix).
- Review fixes: the duplicate check's same-direction leg matches any undeleted row (ended too, like `idx_relations_unique_active`; DW-1307 resolved); merge `transferEntityRelations` treats a current reverse/inverse person row as existing (fills it, drops the source edge) so merges no longer roll back on the new rule (`tests/integration/merge-person-relation-reverse.integration.test.ts`).
- Follow-ups: DW-1308..DW-1311.

## Spec Change Log

## Review Triage Log

Iteration 0 — layers: blind-hunter, edge-case-hunter, verification-gap.

| #   | Finding                                                                                                                                                              | Verdict     | Route  | Evidence                                                                                                                                                                                                                                                                |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Same-direction ended relation (is_current=0, not deleted) passes the duplicate check, then the INSERT hits the raw `UNIQUE` error (blind, edge)                      | medium      | patch  | `idx_relations_unique_active` is `WHERE deleted_at IS NULL` and ignores `is_current`; the same-direction leg filtered `is_current = 1`. Resolves DW-1307.                                                                                                               |
| 2   | Contact merge rolls back when the duplicate holds the reverse or inverse of a survivor's person relation (verification-gap, pre-verified)                            | high        | patch  | `transferEntityRelations` checks `relationExists` in the same direction only and re-creates through the validated `createRelation`, so the new rule throws and the merge rolls back. Reproduced on real SQLite.                                                         |
| 3   | Stale `colleagues` comments in `useGraphModel.seedEdges.ts:60` and `useGraphNodeModePersistence.ts:151` (blind)                                                      | low         | patch  | Direct correction of the comment text.                                                                                                                                                                                                                                  |
| 4   | Check-then-insert race: two concurrent reverse creates both pass (blind, edge)                                                                                       | low         | reject | Single-user desktop app; two reverse creates within one await gap are unlikely, and a fix needs a transaction or a new index.                                                                                                                                           |
| 5   | Migration keeps legacy A→B / B→A pairs as two `colleague_of` rows (blind)                                                                                            | false       | reject | The intent's Never section says not to delete or merge existing reverse pairs.                                                                                                                                                                                          |
| 6   | Self-relation `knows(A,A)` accepted (blind, edge)                                                                                                                    | low         | reject | Not reachable from the UI picker. Before this story any relation type allowed it. A guard adds a branch.                                                                                                                                                                |
| 7   | NL-query allowlist not derived from the module; `reports_to` filter misses stored `manages` (blind, edge)                                                            | medium      | defer  | Already true before this story (only the typo was in scope); widening changes the prompt and needs an eval → DW-1312.                                                                                                                                                   |
| 8   | `relationshipTransformers.ts` not on the vocabulary (blind)                                                                                                          | false       | reject | Dead in production (only its test imports it); the Code Map excludes it; DW-1308.                                                                                                                                                                                       |
| 9   | `createSymmetricRelation` should refuse person types up front (blind)                                                                                                | low         | reject | No production caller; DW-1311 covers it.                                                                                                                                                                                                                                |
| 10  | `colleagues` test fixtures and a hand-built table in the migration test (blind)                                                                                      | low         | reject | Fixtures use arbitrary edge types (Code Map: leave unless they break); a hand-built table is the repo's usual migration-test pattern.                                                                                                                                   |
| 11  | English wording appears twice (`PERSON_RELATION_PHRASES` and en.json) (blind)                                                                                        | low         | reject | Deliberate: main has no i18n (module comment says so). The test checks every type has both.                                                                                                                                                                             |
| 12  | Edge label stays in the old language after a language change (blind, edge)                                                                                           | low         | reject | Edge labels are not rendered (`renderEdgeLabels: false`).                                                                                                                                                                                                               |
| 13  | French labels use the masculine form (blind)                                                                                                                         | low         | reject | Generic masculine is the convention throughout fr.json; 95.2 owns the visible wording.                                                                                                                                                                                  |
| 14  | A legacy `colleagues` row with a non-Contact endpoint is renamed (edge)                                                                                              | low         | reject | No code writes `colleagues`; the old IPC flow linked contacts only.                                                                                                                                                                                                     |
| 15  | The drift guards' stem list misses a new type such as `friend_of` (edge)                                                                                             | low         | reject | No test can spot an unknown new type; the guard catches renames and copies of known types.                                                                                                                                                                              |
| 16  | Restore, `updateRelation` and merge undo bypass the one-row-per-fact rule (blind, verification-gap)                                                                  | maybe-false | defer  | Only create runs the rule; the undo path catches failures as warnings. Not traced → DW-1313 (medium, unverified).                                                                                                                                                       |
| 17  | Post-commit security review: the person-relation refusal names both contacts and was thrown into `BaseService.handleError`, which logs `error.message` (PII in logs) | medium      | patch  | `createRelation` now gets the refusal from `RelationValidationHelper.findValidationRefusal` before the generic error path and returns it; the log line holds only the relation type and the ids. Pinned in `RelationshipCRUDService.test.ts` (no name in any log call). |

## Design Notes

Duplicate query (one statement):

```sql
SELECT from_entity_id, to_entity_id, relation_type FROM relations
WHERE deleted_at IS NULL AND is_current = 1 AND (
  (from_entity_id = :from AND to_entity_id = :to AND relation_type = :type)
  OR (from_entity_id = :to AND to_entity_id = :from AND relation_type = :reverseType)
) LIMIT 1
```

`reverseType` = `type` when symmetric, the inverse for `reports_to`/`manages`; for other directed types only the first clause applies. The message names the stored row in its own direction.

## Verification

**Commands:**

- `npx vitest run tests/unit/shared/relations tests/unit/validation/relationSchemas.test.ts tests/unit/mcp/catalog tests/unit/services/kg/validation tests/unit/database/migrations tests/unit/mcp/plugins/relationships tests/unit/hooks/useGraphModel.seedEdges.test.ts tests/unit/mcp/proxy tests/unit/mcp/skill` -- expected: all pass
- `npm run typecheck` and `npm run lint` -- expected: 0 errors
