# Story 49.2: Graph-Wide Gap Rollup

Status: done

Delivered 2026-10-15 by `spec-49-2-graph-wide-gap-rollup.md`, which is the implementation record (tasks, Implementation Notes, Review Triage Log). It departs from this story in two recorded ways: presence and recency are evaluated in JS by the shared `evaluateGaps` over bulk reads instead of SQL predicates (Open Question 2), and `crm-summary` keeps its own orphan SQL instead of constructing the repository (Task 0.3), because MCP tools do not import repositories; a test holds the two counts equal.

Amended 2026-10-15: re-derived from the amended epic (`epics/epic-49-profile-gap-analysis.md` § "Story 49.2" and "49.1 as shipped") after the Epic 49 review (PR #955). The 2026-07-06 version is superseded. It required byte-for-byte `crm-summary` output, imported `SuggestionScoringService.HALF_LIFE_DAYS`, and left the recency source open. Beads `PersonalFlow-tk8` is folded in as Task 0.

## Story

As a user,
I want a single summary of how many contacts have each kind of gap,
so that I can see the overall health of my contact base at a glance.

**Epic context:** Story 49.1 shipped `InsightsService.gapAnalysis(entityId)` (delegating to `GapAnalysisService.analyze`). This story adds the graph-wide count of the same seven gap types (FR-GA4). Story 49.5 renders it, and Story 32.8's MCP `weekly-review` reads it.

**Audience:** Backend only. No IPC and no renderer (49.5 adds both). No migration. No writes.

**Binding rules:** "49.1 as shipped" in the epic is the definition of every gap type. This story re-implements those rules as set-based queries, and a parity test proves the two agree. It does not re-decide any of them.

## Acceptance Criteria

1. **AC1 — Contract.** `IntelligenceService.types.ts` gains `GapRollup` and `GapRollupCount { total: number; open: number }`. `GapRollup.counts` is a `Record<GapType, GapRollupCount>` that reuses 49.1's `GapType` union, with every key present (0 when empty). `relation_provenance?: { inferred: number; structural: number }` is optional (AC7). All fields are snake_case (NFR-GA4).

2. **AC2 — `total` and `open` per gap type.** `InsightsService.gapRollup()` and `IntelligenceServiceFacade.gapRollup()` return `Promise<ServiceResult<GapRollup>>` with, for every `gap_type`, the `total` count and the `open` count. For example: `missing_email: { total: 42, open: 40 }`.
   - `open` is `total` minus the gaps dismissed or snoozed under Story 49.4.
   - **Until 49.4 ships, `open` equals `total`.** No disposition store exists yet. This story does not create one or invent suppression rules.
   - 49.4 later plugs suppression in through `GapAnalysisService`'s `GapDispositionReader` (epic § 49.4 Task 4.2).

3. **AC3 — Parity with `gapAnalysis` on real SQLite.** A test seeds a migrated SQLite database covering every rule branch (see Task 4.1). For every `gap_type`, it asserts that `total` equals the number of contacts whose `gapAnalysis` result includes that type. Both sides run against the same database and the same `now`. Mocked `prepare` does not satisfy this AC.

4. **AC4 — `orphan` matches `crm-summary`.** On the same database, `counts.orphan.total` equals `crm-summary`'s `orphan_contacts`. The orphan predicate is defined once, and both callers use that definition.
   - `contacts_missing_info` is **not** reproduced in `GapRollup`. `crm-summary` keeps it as its own documented predicate: no email AND no phone, properties only.
   - This AC depends on Task 0. Until tk8 is fixed, `crm-summary` reports 0 orphans on every base.

5. **AC5 — Empty base.** A base with no contacts returns `{ total: 0, open: 0 }` for every `gap_type`, through the success path.

6. **AC6 — Failure is not zero.** When any aggregate query fails (an SQL error or a missing table), `gapRollup()` returns a failed `ServiceResult`, never zero counts. The repository has no try/catch, and `InsightsService` wraps the call in `safeExecute`, as `gapAnalysis` does.

7. **AC7 — Epic 48 detected at runtime.** When Story 48.5's structural-versus-inferred relation breakdown is available, `relation_provenance` is populated. Otherwise the field is omitted, not zero-filled.
   - Detection happens at runtime; nothing imports an Epic 48 symbol at module top level.
   - Epic 48 is `backlog`, and nothing on dev carries a relation tier today, so the shipped behaviour is "always omitted". The probe mechanism is Open Question 1.

8. **AC8 — Performance, set-based.** `gapRollup()` finishes in under 500 ms on a 1,000-contact base and under 2 s on a 10,000-contact base. Both are measured on migrated real SQLite.
   - The counts come from set-based SQL in a repository: a constant number of queries, independent of contact count.
   - Calling `gapAnalysis` (or any per-contact query) once per contact is rejected.

9. **AC9 — Default window only.** The rollup always uses `RECENCY_HALF_LIFE_DAYS` from `src/services/kg/integrations/recencyConstants.ts`. `gapRollup()` takes no `staleness_days`. Per the epic, product surfaces (IPC, rollup, MCP) must not pass it.

10. **AC10 — Additive (NFR-GA3).** This adds a new method, a new type and a new repository. `gapAnalysis` behaviour is unchanged. `crm-summary`'s output shape is unchanged. Its `orphan_contacts` and `contacts_missing_info` values change from the buggy constant 0 to the real counts (Task 0). That is the intended fix, not a breaking change.

## Tasks / Subtasks

- [ ] **Task 0: Fix `crm-summary` (archived beads `PersonalFlow-tk8`)** (AC: 4, 10)
  - [ ] 0.1 In `src/mcp/plugins/maintenance/tools/crmSummary.ts`, `getOrphanCount`, `getMissingInfoCount` and `getTopTags` filter on `e.entity_type = 'Contact'`. The column is `entities.type` (`src/database/migrations/20251001000000-create-kg-core-tables.ts:11`). Change all three to `e.type`.
  - [ ] 0.2 `tests/unit/mcp/plugins/maintenance/tools/crmSummary.test.ts` mocks `prepare`, so it never runs the SQL. Add a real-SQLite test that seeds a migrated database and asserts the real `orphan_contacts`, `contacts_missing_info` and top-tag values. An integration test under `tests/integration/` is the natural home; see `tests/CLAUDE.md`. Verify it goes red with the old column name.
  - [ ] 0.3 Route `getOrphanCount` through the shared orphan predicate (Task 1.2). `services.db` is a `MainDatabaseService`, which implements `IDatabaseAccess` (`src/mcp/types.ts:30`), so the tool can construct the repository directly and drop the `services.db as any` → `.db.prepare(...).get()` reach-through for the orphan count.
  - [ ] 0.4 Mark tk8 migrated in `beads-archive.md` (done in the 2026-10-15 sprint-planning run).

- [ ] **Task 1: `GapRollupRepository`** (AC: 2, 3, 4, 6, 8, 9)
  - [ ] 1.1 Create `src/repositories/GapRollupRepository.ts` (EUPL-1.2) following `src/repositories/CLAUDE.md`:
    - extends `BaseRepository`, takes `IDatabaseAccess`, is registered in `RepositoryManager.ts` and exported from `index.ts`;
    - single-row reads use `.all(...)[0]`, because `IDatabaseAccess` has no `.get()`;
    - no try/catch, so errors propagate.
  - [ ] 1.2 Define the orphan predicate once here, mirroring `crm-summary`'s shape and the relation reader `GapAnalysisService` uses. The population is Contacts with `entities.is_current = 1` (soft delete sets `is_current = 0` and `deleted_at`, `EntityCRUDRepository.softDelete`). A contact is an orphan when no relation with `relations.is_current = 1` names it as `from_entity_id` or `to_entity_id` (`RelationQueryRepository.getEntityRelationsByDirection`). Incoming relations count. A relation to a soft-deleted endpoint still counts until the relation is ended; the epic decided this.
  - [ ] 1.3 Add the remaining gap-type predicates following "49.1 as shipped" and Dev Notes § "Mirroring the shipped rules":
    - `missing_email`, `missing_phone`, `missing_linkedin` (relation and property presence);
    - `missing_company_relation` and `incomplete_role` (only a current `works_at` counts as a company link; the two are mutually exclusive);
    - `stale_interaction` (recency).
  - [ ] 1.4 Bind `now` as a query parameter (epoch ms or ISO), never SQLite's `'now'`. The parity test and the service must share one clock.
  - [ ] 1.5 Repository unit test (required by `check:repo-coverage`): every predicate on real SQLite, including an SQL-error case that propagates.

- [ ] **Task 2: `gapRollup()`** (AC: 1, 2, 5, 6, 7, 9)
  - [ ] 2.1 Add `GapRollupCount`, `GapRollup`, and `gapRollup(): Promise<ServiceResult<GapRollup>>` to the `IntelligenceService` interface in `IntelligenceService.types.ts`.
  - [ ] 2.2 Implement `InsightsService.gapRollup()`. Build the repository from the `db` the constructor already receives, wrap the call in `safeExecute` (`{ service, operation: 'gapRollup' }`), fill every `GapType` key, and set `open = total` (AC2).
  - [ ] 2.3 Add the `IntelligenceServiceFacade.gapRollup()` delegate next to `gapAnalysis` (`IntelligenceServiceFacade.ts:429`).
  - [ ] 2.4 Wire the Epic 48 probe (AC7) only after Open Question 1 is answered. Until then, omit `relation_provenance`.

- [ ] **Task 3: Document the two predicates** (AC: 4)
  - [ ] 3.1 Add a docblock in `GapRollupRepository` and in `crmSummary.ts` saying that `orphan` is shared and `contacts_missing_info` is a different predicate that is not a gap type.

- [ ] **Task 4: Tests** (AC: all)
  - [ ] 4.1 Real-SQLite parity suite, for example `tests/integration/kg/gapRollupParity.test.ts` next to `gapAnalysisRecency.test.ts`. Seed at least one contact per branch, run `gapAnalysis` on every contact with the same `now`, and compare per-type counts with `gapRollup()`. Branches to cover:
    - **Presence:** blank and whitespace strings, `['']`, `[{ address: ' ' }]`, `[null]`, nested objects under `value`, `address`, `email`, `number`, `phone`, `url` or `profile_url`, a finite number, a non-LinkedIn `has_social_profile`, LinkedIn named in `platform`, `url` or `profile_url`, `company_name` and `company_id`, and `job_title`, `title` and `current_position`.
    - **Relations:** an outgoing versus an incoming `has_email`, `has_phone` and `has_social_profile` (only outgoing counts), and an ended relation (`is_current = 0`).
    - **Employment:** a current `works_at`; one with `end_date`; one with `properties.is_current = false`; titled but unlinked; untitled and unlinked.
    - **Orphan:** an incoming-only relation; a relation to a soft-deleted endpoint.
    - **Recency:**
      - exactly 90 and 91 whole days;
      - 90.5 days;
      - a future signal inside the window, and one beyond it;
      - a far-future newest `contact_interactions` row hiding an older valid row (see Dev Notes);
      - a zone-less `last_interaction_at` and a Note `created_at` read as UTC;
      - a deleted Note;
      - an unparseable timestamp;
      - never-contacted at 90 and 91 days since `created_at`;
      - never-contacted with a null `created_at`.
  - [ ] 4.2 `orphan` equals `crm-summary` `orphan_contacts` on the same seeded database (AC4).
  - [ ] 4.3 Empty base (AC5), and failure: a dropped table or failing statement returns `success: false` (AC6).
  - [ ] 4.4 Performance on migrated SQLite: 1,000 contacts under 500 ms and 10,000 contacts under 2 s (AC8). Reuse the 10,000-entity seeding from `gapAnalysisRecency.test.ts` where possible.
  - [ ] 4.5 `relation_provenance` is absent today (AC7).

## Dev Notes

### Previous story intelligence (49.1 as shipped)

- **Entry points:** `InsightsService.gapAnalysis` → `GapAnalysisService.analyze` (`src/services/kg/intelligence/GapAnalysisService.ts`), and `IntelligenceServiceFacade.gapAnalysis`.
  - Epic 49.4 and 49.5 sometimes write `gapAnalysis` meaning the service. On `GapAnalysisService` the method is `analyze`.
- **Presence predicates:** `src/services/kg/intelligence/gapPresence.ts` (`hasMeaningfulValue`, `hasEmail`, `hasPhone`, `hasLinkedin`, `hasRole`, `hasTypedCompany`) is the only definition.
- **Recency constants:** `recencyConstants.ts` exports `RECENCY_HALF_LIFE_DAYS = 90` and `MS_PER_DAY`. `SuggestionScoringService.HALF_LIFE_DAYS` is not the export. Do not hardcode `90`.
- **Recency sources,** read by `latestInteractionMs`:
  1. `entities.last_interaction_at`;
  2. the newest `contact_interactions` row, from `ContactInteractionRepository.getLatestInteraction(contactId)`, which `InsightsService` wires because the entity cache is never invalidated by interaction writers;
  3. the `created_at` of each Note reached through an outgoing current `has_note`. A note that `getEntity` no longer returns (deleted) is ignored.

  Observations and `participated_in` are not read. Rows read in SQL do not go through the entity cache, so the rollup sees the fresh value. The parity test runs `gapAnalysis` on a cold cache to compare like with like.

### Mirroring the shipped rules: what is easy and what is hard in SQL

`gapAnalysis` applies JS predicates to one contact. SQL can reproduce some of them exactly and others only with care. The parity test (AC3) is what settles it, so every hard item below needs a seeded fixture.

| Rule                                                                                                                                               | In SQL                                                                                                                                                                              | Risk                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Population: Contact, `is_current = 1`                                                                                                              | Exact                                                                                                                                                                               | Low                                                                                                                                                                                        |
| Orphan: no current relation, either direction                                                                                                      | Exact (`NOT IN` over a `UNION` of both endpoints)                                                                                                                                   | Low                                                                                                                                                                                        |
| Relation presence: outgoing `has_email`, `has_phone`, current `works_at` (`end_date` null and `is_current` not `false` in `properties`)            | Exact with `EXISTS` and `json_extract`                                                                                                                                              | `is_current` lives in relation **properties**, not only the row flag. `json_extract` returns 0/1 for JSON booleans                                                                         |
| LinkedIn relation: `platform`, `url` or `profile_url` matches `/linkedin/i`                                                                        | `LIKE '%linkedin%'` is case-insensitive for ASCII only                                                                                                                              | Low                                                                                                                                                                                        |
| **Property presence** (`hasMeaningfulValue`): recursive over arrays and nested objects, trims whitespace, a finite number counts, seven value keys | **Hard.** SQL `TRIM` does not trim the same set of whitespace characters as JS `trim()` (tabs, NBSP); arbitrary nesting needs a recursive CTE over `json_tree`                      | High. See the recommended approach below                                                                                                                                                   |
| Whole days: `Math.floor((now − t) / MS_PER_DAY)`, stale when `> 90`                                                                                | `CAST((:now_jd − julianday(t)) AS INTEGER)` floors for positive values                                                                                                              | Medium: 90.5 days must stay fresh                                                                                                                                                          |
| Zone-less `YYYY-MM-DD HH:MM:SS` read as UTC                                                                                                        | `julianday()` already treats zone-less text as UTC and parses `Z` and `±HH:MM`                                                                                                      | Low. Strings that JS `Date` parses but `julianday` rejects (or the reverse) diverge, so seed an unparseable value                                                                          |
| Future signal: fresh up to one window ahead, ignored beyond it                                                                                     | `CASE WHEN julianday(t) <= :now_jd + 90 THEN …` per candidate, before taking the maximum                                                                                            | Medium                                                                                                                                                                                     |
| **Newest `contact_interactions` row only**                                                                                                         | `getLatestInteraction` takes the lexicographically newest `occurred_at` row, **then** applies the horizon. A far-future newest row is dropped, and older rows are **not** consulted | **Hard to get right.** A natural `MAX(occurred_at) WHERE occurred_at <= horizon` disagrees with the shipped code. Mirror the shipped order, or raise it as a 49.1 defect (Open Question 3) |
| Notes: current Note entities only, dated by `entities.created_at` of the Note                                                                      | `JOIN relations r (has_note, is_current = 1) JOIN entities n (is_current = 1)`                                                                                                      | Medium: never use `r.created_at`, because a merge re-creates relations                                                                                                                     |
| Never-contacted: stale only when `created_at` is more than 90 whole days old; a null or unparseable `created_at` claims nothing                    | `julianday(created_at) IS NOT NULL AND …`                                                                                                                                           | Low                                                                                                                                                                                        |
| `missing_company_relation` vs `incomplete_role`: mutually exclusive on "no current `works_at`"                                                     | Exact, once presence is right                                                                                                                                                       | Depends on presence                                                                                                                                                                        |

**Recommended approach for presence.** Do not hand-port `hasMeaningfulValue` to SQL. Run one set-based query that returns every current Contact's id, `properties`, `created_at`, `last_interaction_at` and per-contact relation and recency aggregates (`GROUP BY` subqueries), then apply the `gapPresence` predicates in JS over that single result. This is still a constant number of queries, not one per contact, so AC8 holds, and presence parity holds by construction. Recency, orphan and employment stay in SQL. If the 10,000-contact budget is missed this way, port presence to SQL behind the parity suite. Whichever way is chosen goes in the Dev Agent Record. The epic says "set-based SQL in a repository" and does not settle this; it is recorded as Open Question 2.

### `crm-summary` today (tk8)

`crmSummary.ts` defines four private helpers (`getRelationshipCount`, `getOrphanCount`, `getMissingInfoCount`, `getTopTags`). Each wraps `services.db as any` → `.db.prepare(...).get()` in a try/catch that returns 0 or `[]`. Three of them filter on the nonexistent `e.entity_type` column, so every one of those counts is 0 today. The existing unit test "handles query failure gracefully" pins the swallow. Keeping the swallow for the MCP dashboard is out of scope here (Open Question 4). The rollup itself must not swallow (AC6).

### What this story does NOT do

- No IPC channel and no renderer (49.3, 49.5).
- No MCP tool registration for gaps (Story 32.8).
- No disposition storage or suppression (49.4). `open` equals `total` until then.
- No change to `gapAnalysis` behaviour, no migration, no new dependency.

### Project Structure Notes

Files to create:

- `src/repositories/GapRollupRepository.ts` and its repository test
- `tests/integration/kg/gapRollupParity.test.ts` (parity, orphan equality, performance)
- A real-SQLite `crm-summary` test (Task 0.2)

Files to update:

- `src/services/kg/IntelligenceService.types.ts`: `GapRollupCount`, `GapRollup`, `gapRollup()`
- `src/services/kg/intelligence/InsightsService.ts`: `gapRollup()`
- `src/services/kg/IntelligenceServiceFacade.ts`: delegate
- `src/repositories/RepositoryManager.ts`, `src/repositories/index.ts`: register and export
- `src/mcp/plugins/maintenance/tools/crmSummary.ts`: column fix and shared orphan predicate

### References

- Epic: `epics/epic-49-profile-gap-analysis.md` § "49.1 as shipped" and § "Story 49.2", Design Principles 3 and 4.
- Review: `implementation-artifacts/epic-49-review-2026-10-15.md` (D4, D5, D6, D7, C1–C7).
- Previous story: `49-1-gapanalysisservice-deterministic-per-contact-gap-signals.md`.
- Shipped rules: `GapAnalysisService.ts`, `gapPresence.ts`, `recencyConstants.ts`, `ContactInteractionRepository.ts` (`getLatestInteraction`).
- Relation reader: `src/repositories/relation/RelationQueryRepository.ts` (`getEntityRelationsByDirection`).
- Repository rules: `src/repositories/CLAUDE.md`. CI gates: `tests/CLAUDE.md`.
- tk8: `beads-archive.md` § PersonalFlow-tk8.

## Open Questions

1. **Epic 48 probe.** A schema probe (`PRAGMA table_info(relations)` for a tier column) or a service capability flag? Epic 48 has not defined the column or the method. Decide when Story 48.5 is specified. Until then `relation_provenance` is omitted.
2. **Presence in JS or SQL.** The recommended approach evaluates `gapPresence` in JS over one set-based result. Confirm this satisfies "set-based SQL in a repository", or require a pure-SQL port gated by the parity suite.
3. **The newest `contact_interactions` row hides older ones.** `getLatestInteraction` returns only the newest row, so a far-future row beyond the horizon suppresses an older valid interaction. The contact can then look never-contacted and stale. Mirror the shipped behaviour for parity, or fix it in `GapAnalysisService` first? Either way, parity requires both sides to agree.
4. **`crm-summary` error handling.** After Task 0, should `crm-summary` keep returning 0 on a query error, which its current test pins, or report the error? The rollup's AC6 does not cover the MCP tool.

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
