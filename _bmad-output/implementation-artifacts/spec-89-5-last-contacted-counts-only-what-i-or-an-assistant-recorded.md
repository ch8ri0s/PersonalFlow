---
title: '"Last contacted" counts only what I or an assistant recorded'
type: 'feature'
created: '2026-12-10'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '797afaab8b8d567ce9be7ab15e2f392e99878c97'
story_key: '89-5-last-contacted-counts-only-what-i-or-an-assistant-recorded'
context:
  - '{project-root}/src/database/CLAUDE.md'
  - '{project-root}/src/services/kg/CLAUDE.md'
final_revision: '0d9afb27aa810ca986f7f602ea3bf2a8ef09d3e0'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `entities.last_interaction_at` / `last_interaction_type` ("Last contacted") and the raw `contact_interactions` reads behind gap analysis are fed by Gmail and calendar rows, sources this release hides (AD-31). Users see stale dates from a source the app no longer reads (FR-L11).

**Approach:** A forward migration recomputes both columns from non-hidden rows only (null where none). Every runtime writer and recency reader excludes `HIDDEN_SOURCES` through one helper derived from `src/shared/hiddenSources.ts`. Hidden-source rows stay in `contact_interactions` and in the contact's history.

## Boundaries & Constraints

**Always:**

- Runtime code derives the excluded sources from `HIDDEN_SOURCES` (no second list). The migration is self-contained native ESM, so it inlines a frozen, commented snapshot (`gmail`, `linkedin`, `calendar`, `outlook`).
- Same newest-row pick as the 55.5 backfill: `ORDER BY occurred_at DESC, source DESC, id DESC`.
- Hidden-source rows are still INSERTed (history, idempotency); only the `entities` bump is skipped.
- **Decision (assistant writes):** `record-interaction` stores a hidden `source` (`gmail`/`calendar`, still allowed by the shipped vocabulary and the `triage-inbox` prompt) as `'agent'` and echoes the stored value, so an assistant-recorded interaction always counts (AC2). Historical assistant rows stored as `gmail` cannot be told apart from Gmail-scan rows; the migration excludes them (AC1 literal) — logged as DW-1120.
- Migration recomputes every contact row with `last_interaction_at IS NOT NULL` or a non-hidden row, regardless of `is_current` (a restored contact must not resurrect a Gmail date). `down()` is a documented no-op.

**Never:**

- Edit the catalog vocabulary, tool descriptions, Skill or prompt text (Story 89.4; 92.7 is in that area), or a shipped migration.
- Filter `RecordTimelineRepository.listInteractions` (AC3).
- Touch relationship-strength scoring (shows only a score/band, not a date) — logged as DW-1121.

## I/O & Edge-Case Matrix

| Scenario              | Input / State                                      | Expected Output / Behavior                                               | Error Handling |
| --------------------- | -------------------------------------------------- | ------------------------------------------------------------------------ | -------------- |
| Only hidden rows      | contact has gmail + calendar rows                  | migration → both columns null                                            | N/A            |
| Mixed                 | newer gmail row, older agent row                   | columns = agent row's date/type                                          | N/A            |
| No rows               | contact with no interactions                       | stays null                                                               | N/A            |
| Non-current contact   | soft-deleted contact with gmail row + stale column | recomputed to null                                                       | N/A            |
| Assistant gmail write | `record-interaction` `source:'gmail'`              | row stored as `agent`, column bumped, response `recorded.source:'agent'` | N/A            |
| Hidden ingest write   | calendar sync records a meeting                    | row inserted, column unchanged                                           | N/A            |
| History               | contact with gmail row                             | timeline still lists it with its date                                    | N/A            |

</frozen-after-approval>

## Code Map

- `src/shared/hiddenSources.ts` -- `HIDDEN_SOURCES`, `isHiddenSource` (reuse; add nothing that duplicates the list).
- `src/repositories/ContactInteractionRepository.ts` -- single choke point. `recordInteraction` (bump), `recomputeLastInteraction` (merge/undo/calendar-cancel), `getLatestInteraction` (gap-analysis reader + record-interaction response). All three get the exclusion.
- `src/repositories/GapRollupRepository.ts` `getLatestInteractions` -- raw MAX per contact for What to Fix rollup; add exclusion.
- `src/services/kg/intelligence/GapAnalysisService.ts` ~L497-530 -- max of column, reader, notes; covered via the column + reader.
- `src/mcp/plugins/contacts/tools/recordInteraction.ts` -- map hidden source → `'agent'`.
- `src/services/kg/intelligence/NLQueryExecutor.ts` `applyPostProcessingFilters` -- **broken today**: reads `properties.last_interaction_date`, which nothing writes, so `last_interaction_before_days` always returns nothing. Read `last_interaction_at` carried from the entity column instead; the search/batch mappers (`src/services/kg/search/helpers/RowTransformers.ts`, `EntityQueryHelper.rowToEntity`, `src/services/kg/relationship/helpers/EntityBatchFetcher.ts` caller mapper, `src/repositories/helpers/EntityMapperHelper.ts`) whitelist columns and drop it; FTS, semantic and graph paths all need it. Keep "no date → excluded".
- Readers covered by the column (no change): `src/services/transformers/entityToContact.ts` → ContactTable "Last contacted"; `EngagementSuggestionService` (recency via `computeRecencyScore` on `last_interaction_at` = suggestion recency for contacts); `gapReview.ts`; MCP `gap-analysis`; `EntityQueryBuilder` sort; `FilterCompiler`/`RecordQueryRepository`.
- Not readers: `SuggestionScoringService.last_seen_at` (fed by the hidden Gmail pipeline or an assistant's own `propose-contact` value); `contact_list_cache`/`EntityCacheService`/`ContactListService` (dead path per 55.5).
- `src/repositories/RecordTimelineRepository.ts` -- unchanged (AC3).
- `src/database/migrations/` -- new `20261210000000-last-interaction-recorded-sources-only.ts`; renumber if dev moves.

## Tasks & Acceptance

**Execution:**

- [x] `src/repositories/ContactInteractionRepository.ts` -- add a `RECORDED_SOURCE_FILTER` SQL fragment `source NOT IN (SELECT value FROM json_each(?))` bound to `JSON.stringify(HIDDEN_SOURCES)`; skip bump when `isHiddenSource(source)`; filter recompute and `getLatestInteraction` -- one choke point.
- [x] `src/repositories/GapRollupRepository.ts` -- same filter in `getLatestInteractions`.
- [x] `src/mcp/plugins/contacts/tools/recordInteraction.ts` -- store hidden source as `'agent'`.
- [x] `src/services/kg/intelligence/NLQueryExecutor.ts` + mappers -- carry and read `last_interaction_at`.
- [x] `src/database/migrations/20261210000000-last-interaction-recorded-sources-only.ts` -- recompute.
- [x] Tests: repository unit/integration (bump skip, recompute, latest), migration on real SQLite (matrix rows 1-4), record-interaction handler mapping, NL filter on real SQLite, timeline still lists gmail row, gap rollup exclusion.
- [x] `deferred-work.md` -- DW-1120 (historical assistant `gmail` rows), DW-1121 (relationship strength recency still counts hidden rows).

**Acceptance Criteria:**

- Given gmail/calendar rows, when the migration runs, then both columns come only from non-hidden rows and are null where none exist.
- Given `record-interaction` by an assistant, when saved, then "Last contacted", engagement suggestions, gap-analysis recency, the NL filter `last_interaction_before_days` and suggestion recency use it.
- Given a contact's history, when it renders, then hidden-source interactions still show with dates.

## Implementation Notes

- The spec runs past the 1600-token target; kept whole (no human gate in this run).
- The shared filter lives in `src/repositories/helpers/recordedSources.ts` (`recordedSourceSql`, `HIDDEN_SOURCES_JSON`): it compares `lower(trim(source))`, matching `isHiddenSource`. The migration uses the same comparison on its frozen snapshot.
- Mappers changed to carry `last_interaction_at`: `RowTransformers.rowToEntity` (FTS), `EntityMapperHelper.mapRowToEntity` (semantic via `EntityQueryRepository.batchGetByIds`, also CRUD reads), `relationship/helpers/EntityTransformer.rowToEntity` (graph). `EntityQueryHelper` / `EntityBatchFetcher` needed no change. The `Entity` type already declared the field.
- Merge/calendar-cancel/gap tests reseeded with recorded sources, since hidden rows no longer move the column; hidden-row behaviour has its own block in `ContactInteractionRepository.test.ts`.
- DW-1120..DW-1125 logged. DW-1125: no in-app path lets the user record an interaction that moves the column ("Log an interaction" opens Notes; notes count only for gap-analysis recency). AC2's user half is therefore not met by this story; the assistant half is.
- Added unit tests for `RowTransformers.rowToEntity` / `EntityTransformer.rowToEntity` (diff coverage counts unit lcov only); migration `down()` takes no parameter.

## Spec Change Log

## Review Triage Log

| Finding                                                                                | Verdict | Evidence / route                                                                                                              |
| -------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------- |
| JS `isHiddenSource` trims/lowercases, SQL filter compared exact strings (blind + edge) | low     | Real split; no writer emits mixed case today. Direct fix: `lower(trim())` in the helper and the migration, plus a test. patch |
| Single-helper claim vs two predicates (edge, claim)                                    | low     | Same root cause as above; resolved by the patch.                                                                              |
| Gmail-only contacts drop out of engagement suggestions (blind)                         | false   | Intended: FR-L11 says these signals are empty where only hidden-source interactions exist.                                    |
| NL filter excludes never-contacted contacts (blind)                                    | low     | Pre-existing rule kept; product decision. defer DW-1122                                                                       |
| Requested hidden source discarded on remap (blind)                                     | low     | Rejected: low, fix adds a provenance field; DW-1120 covers the ambiguity.                                                     |
| Retry of a pre-89.5 `gmail` ref adds a duplicate history row (blind + edge)            | low     | Real, cosmetic (MAX unaffected). Header comment corrected (patch); fix defer DW-1123                                          |
| `gmail` then `calendar` same ref collapse to one `agent` row (edge)                    | low     | Rare; fix adds branches. Rejected.                                                                                            |
| `HIDDEN_SOURCES` change needs recompute (edge)                                         | low     | Future trap, not this change's defect. defer DW-1124                                                                          |
| No end-to-end handler + real repo test (blind)                                         | low     | Covered compositionally (handler mapping unit + repo bump on `agent`). Rejected.                                              |
| AC2 readers engagement/sort untested on SQLite (blind)                                 | low     | They read the column whose writes are tested. Rejected.                                                                       |
| Merge suite lost hidden-row cases (blind)                                              | false   | Recompute with hidden rows is tested in `ContactInteractionRepository.test.ts`.                                               |
| `manual` placeholder fixture (blind)                                                   | low     | Documented in the test header. Rejected (cosmetic).                                                                           |
| Filter helper lived in a repository, imported by another repository (blind)            | low     | Moved to `src/repositories/helpers/recordedSources.ts`. patch                                                                 |
| `mapRowToEntity` exposes the column more widely (blind + verification)                 | false   | `Entity` already declares it; no strict output schema; gap analysis reads it filtered.                                        |
| Code Map does not match changed mappers (blind)                                        | low     | Spec edit; rejected, noted in Implementation Notes.                                                                           |
| Tracking status mismatch / empty notes (blind)                                         | false   | Row and spec set to done in this PR; notes filled.                                                                            |
| Migration OR-scan over all entities (blind)                                            | low     | One-off migration. Rejected.                                                                                                  |
| Migration idempotency / snapshot-direction tests (blind)                               | low     | Rejected (cosmetic).                                                                                                          |
| Semantic NL path: `mapRowToEntity` change untested (verification)                      | medium  | Added `batchGetByIds` assertion in `EntityRepository.test.ts`. patch                                                          |

## Verification

**Commands:**

- `npm run typecheck` -- no errors
- `npm run lint` -- no errors
- `npx vitest run <touched unit tests>` and the integration project for repository/migration/NL tests -- pass
