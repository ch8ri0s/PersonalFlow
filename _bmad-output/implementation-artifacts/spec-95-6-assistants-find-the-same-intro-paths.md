---
title: 'Story 95.6: Assistants find the same intro paths'
type: 'feature'
created: '2026-12-30'
status: 'done'
baseline_commit: 'd6cfd1f763c3a5fbda7f3b07093d7f4ef44c1146'
route: 'dispatch'
review_loop_iteration: 0
story_key: '95-6-assistants-find-the-same-intro-paths'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-95-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-95-5-how-can-i-reach-someone-at-this-organisation.md'
final_revision: '46e8030aab8d5393ec2e96a53cc3ee4e25da06ec'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** MCP `find-path` still runs the old outgoing-only BFS in `RelationshipNetworkService.findPath`, which ignores who the user knows. An assistant asked "how can I get introduced to X / someone at Y?" gets a different answer from the app, with no person to ask first.

**Approach:**

- `find-path` calls the app's `IntroPathService` with the caller's `AgentReadScope` applied inside its reads, and returns the same ranked paths, `ask_first` and flags as the app.
- The old BFS is deleted.
- The catalog description, skill text and proxy snapshot are regenerated.

## Boundaries & Constraints

**Always:**

- **Input:** `to_id` (person or organisation, required), optional `from_id` (the search starts from that contact and runs both ways), and `max_depth` (1–4, default 4). The 95.4/95.5 rules apply unchanged.
- **Same answer as the app:** with an unrestricted scope, `find-path` returns exactly what `findAllPaths` returns for the same input: the same paths, the same order, the same `ask_first`.
- **Scope:**
  - Scope applies to the edges, the marked contacts and the known employees before the search. Any entity outside `AgentReadScope` is never walked, never an origin, never a target and never returned. That covers hidden types (the User), sensitive entities, attachment-hidden ones and hidden employers.
  - Paths route around such nodes, the way today's tool prunes them.
  - The scope filter is SQL inside `IntroPathRepository` (the same predicates `agentReadScope.ts` exports). Never filter afterwards, since that would change the ranking.
- **Output:** ids only.
  - `paths: [{ entities: [id…], hops: [{type, from, to}], introductions }]`
  - `ask_first` (id or null), `found`, `already_known`, `no_origins`, `target_kind`, `known_employee_ids`, `no_employees`
  - Every key is declared in `toolProjections`, and every id is a `ref()` and is listed by `returnedEntityIds`.
- **Text:** the description says paths start from the people the user marked "I know them". The skill's "link contacts in the app" line points to the contact's Relationships card. Regenerate the snapshot and the skill, and the parity and skill-sync tests pass. No hidden-source name appears.

- **Golden prompt** (decision, user, 2026-12-30): start the MCP eval set now. `eval/mcp/golden-prompts.json` holds the PRD prompt "How can I get introduced to X / someone at Y?" with tool sequence `find-path` (then `get-contact`) and done signal "a path with the person to ask first". A unit test checks its shape and that every tool it names is served. Epic 81 runs the set later.

**Never:**

- New tables or migrations.
- A second path search, or keeping `RelationshipNetworkService.findPath`.
- `link-contacts` / proposals (95.7).

## I/O & Edge-Case Matrix

| Scenario          | Input / State                                     | Expected Output / Behavior                                    | Error Handling    |
| ----------------- | ------------------------------------------------- | ------------------------------------------------------------- | ----------------- |
| Parity            | 95.4 seed, full scope                             | `find-path` equals `findAllPaths` (paths, order, `ask_first`) | N/A               |
| Organisation      | 95.5 seed, company `to_id`                        | the same employee paths and `known_employee_ids` as the app   | N/A               |
| from_id           | `from_id` Ana, Ana–Cleo–Ben                       | [Ana, Cleo, Ben]; starts at Ana                               | N/A               |
| Sensitive transit | Ana–Cleo–Ben with Cleo sensitive; Ana–Dan–Eve–Ben | only the route via Dan and Eve; Cleo never returned           | N/A               |
| Sensitive origin  | Cleo marked but sensitive                         | Cleo never `ask_first`                                        | N/A               |
| Hidden employer   | Acme under a hidden-employer rule                 | no hop through Acme; Acme never returned                      | N/A               |
| Hidden target     | `to_id` out of scope                              | not found, as today (`scopeCheck`)                            | notFound response |
| No origins        | nobody marked in scope                            | `no_origins: true`                                            | N/A               |
| User              | any                                               | the User id is never in the output                            | N/A               |

</frozen-after-approval>

## Code Map

- `src/repositories/relation/IntroPathRepository.ts` -- `listMarkedContactIds`, `listPathEdges` and `lastInteractionAt` take an optional `AgentReadScope`. When it is present, apply `agentScopedEntityIdSql` (or `agentScopedEntitySql` on the joined endpoints) from `src/types/kg/agentReadScope.ts` (:123-178) to both endpoints, including the hidden-employer rule (`agentHiddenEmployerIdsSql`). Keep the 95.4 `CROSS JOIN` plan: the budget test must still pass.
- `src/services/kg/search/IntroPathService.ts` -- `findPaths(query, scope?)` passes the scope to the store reads; nothing else changes.
- `src/services/kg/agentSurface/AgentReadService.ts` (533 lines, 413 of code; keep it under 500) -- `findPath` builds or receives an `IntroPathService` over `IntroPathRepository(deps.db)`, calls it with the scope, and drops `'findPath'` from the `relationshipService` Pick (:73).
- `src/mcp/plugins/graph/tools/findPath.ts` -- new input defaults, and the output shape above. `FIND_PATH_MAX_DEPTH` stays at 4 (`vocabularies.ts:59`).
- `src/services/kg/relationship/RelationshipNetworkService.ts` -- delete `findPath`, `shouldSkipNode`, `isTargetReached`, `exploreNeighbors` and `FIND_PATH_YIELD_CHUNK_NODES` (:49, :216-310). Also delete `RelationshipServiceFacade.findPath` (:371-383) and its interface entry (`RelationshipService.types.ts:352-357`).
- `src/mcp/catalog/entries.ts` (:425-444) -- description, `from_id` optional (`scopeCheck` skips absent ids), `max_depth` text.
- `src/mcp/catalog/responseFilter/toolProjections.ts` (:84) and `src/electron/main/agentDispatcher/returnedEntityIds.ts` (:60) -- the new shape.
- `src/mcp/skill/SKILL.template.md` (:76-81, :176) -- then `npm run mcp:skill:gen`. Also `npm run mcp:snapshot:gen`.
- `src/shared/agentSurface/agentActivity.ts` (:34) and en/fr (`en.json:1601,4981` and the same keys in `fr.json`) -- the activity wording: an intro path, no longer "a path between two contacts".
- Tests to rewrite:
  - `tests/unit/mcp/plugins/graph/tools/findPath.test.ts`
  - `AgentReadService.test.ts` (:413-420)
  - `agent-read-scope.integration.test.ts` (:410-465)
  - `RelationshipNetworkService.test.ts` (:42, :389-440)
  - `RelationshipServiceFacade.test.ts` (:710-755)
  - `task-graph-exclusions.test.ts` (:130)
  - `agentBurst.perf.test.ts` (:165, :257)
  - `legacyAgentReads.ts` (:101)
  - `agentReadScope.tools.test.ts` (:109)
  - the fixtures in `toolFixtures.ts` (:148), `returnedEntityIds.test.ts`, `agentRateLimiter.test.ts` and `agentDispatcher.limiter.test.ts`

## Tasks & Acceptance

**Execution:**

- [x] `IntroPathRepository.ts`, `IntroPathService.ts` + tests -- scoped reads.
- [x] `AgentReadService.ts`, `findPath.ts`, `entries.ts`, projection, `returnedEntityIds` + tests -- the new tool.
- [x] `RelationshipNetworkService.ts`, `RelationshipServiceFacade.ts`, types + tests -- retire the BFS.
- [x] Skill template, activity wording, en/fr; regenerate the skill and the snapshot.
- [x] `eval/mcp/golden-prompts.json` + `tests/unit/mcp/evalGoldenPrompts.test.ts` -- the golden prompt and its shape check.
- [x] `tests/integration/mcp/agent-read-scope.integration.test.ts` (or a new `find-path-intro.integration.test.ts`) -- every matrix row on a migrated DB, parity compared against `SearchServiceFacade.findAllPaths`.

**Acceptance Criteria:**

- Given any seed with a full scope, when `find-path` and `kg:search:findAllPaths` run on the same input, then the paths, their order and `ask_first` are identical.
- Given the codebase, then grep finds no `findPath` in `RelationshipNetworkService` or `RelationshipServiceFacade`, and the parity and skill-sync tests pass.

## Implementation Notes

- **Scoped reads (`IntroPathRepository`):** each read takes an optional `AgentReadScope`, and the unscoped SQL is unchanged.
  - Edges and marked contacts drop any endpoint in `agentSensitivityHiddenIdsSql()`, a new helper in `agentReadScope.ts`. It returns the Sensitive ids plus the targets of their current attachment relations, as an uncorrelated `NOT IN (SELECT …)`, so each statement reads it once.
  - This is all the scope needs there: the edge SQL already requires live `Contact`/`Company` endpoints, both agent-visible types, and a repository test seeds edges to a `Task` and to the User to prove they stay out. Marked contacts are already live `Contact`s, and the User is never scoped itself.
  - Recency keeps `agentScopedEntityIdSql`.
  - Why not a per-endpoint `agentScopedEntityIdSql` probe: SQLite flattened it into a join on `idx_entities_type_current_created`, which took about 15 s on 10,000 contacts. Two `NOT EXISTS` checks per edge brought the scoped call to about 830 ms. With the id set it takes 92 ms for a contact target and 57 ms for a company. The 95.4 `CROSS JOIN` plan is kept.
- **Hidden employer:** a hidden employer is an out-of-scope company, so endpoint scoping drops every `works_at` to it. `agentHiddenEmployerIdsSql` is not applied. Its extra D7 rows are legacy company text, and they have no edge to walk. Removing visible hidden-employer contacts as nodes would change paths for no privacy gain.
- **`AgentReadService.findPath(scope, query)`** wraps an `IntroPathService(new IntroPathRepository(deps.db))` built in its constructor and returns `ServiceResult<IntroPathsResult>`. No composition-root wiring changed, and `'findPath'` left the `relationshipService` Pick.
- **Tool:**
  - `from_id` and `max_depth` pass through untouched, so the finder applies its default of 4 and its 1–4 clamp. The tool's own default of 3 and its clamp are gone.
  - The payload is `toFindPathPayload` (exported for the parity test): it renames `path` to `entities`, `relations` to `hops` and `ask_first_id` to `ask_first`, with no re-sorting or filtering.
  - A failed search now answers an error (`Path search failed`) instead of `{ paths: [], found: false }`.
- **Projection:** `ask_first` is an untyped `ref()`, since `from_id` may name a non-contact. `known_employee_ids` is `ref('Contact')`. `returnedEntityIds` lists `ask_first`, `known_employee_ids`, `entities` and every hop's `from`/`to`.
- **BFS retired:** `RelationshipNetworkService.findPath` and its helpers are gone, along with `FIND_PATH_YIELD_CHUNK_NODES`, the facade method, the interface entry and their tests (the Story 70.4 yield tests went with them).
- **Wording:** the en/fr activity and tool labels now say intro path. `agentActivity.ts` holds only the tool class, so it needed no change.
- **Existing scope expectation changed:** in `agent-read-scope.integration.test.ts`, `from_id: ada → bob` now finds no path. Dora is marked, so the user would ask her rather than walk through her, and Carl is private. That matches the app.
- **Perf:** `PF_AGENT_DISPATCH_PERF=1 agentBurst.perf.test.ts` passes (p95 lag 19.7 ms, `find-path` slowest service time 52 ms), so removing the 70.4 BFS yields caused no regression. The new integration budget is under 1 s on 10,000 contacts with the scoped reads, for both a contact and a company target.
- **Generated artifacts:** `catalogSnapshot.json` and `SKILL.md` are left prettier-formatted, as lint-staged commits them, and the parity and skill-sync tests pass on that form.
- **Golden prompt:** `eval/mcp/golden-prompts.json` (new directory) and `tests/unit/mcp/evalGoldenPrompts.test.ts`, checked against `servedEntries('full')`.

## Spec Change Log

## Review Triage Log

Iteration 0 — layers: blind-hunter, edge-case-hunter, verification-gap (no gaps found).

| #   | Finding                                                                                                            | Verdict | Route  | Evidence                                                                                                                                                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The scoped search blocks main for ~830 ms on 10,000 contacts, and the 1 s budget sits close to flaky (blind, edge) | medium  | patch  | The scoped edge read runs two `NOT EXISTS` subqueries per edge, while sensitivity is rare. Read the excluded ids (sensitive ∪ attached-to-sensitive) once and drop them in the repository; same semantics, no per-row subquery. |
| 2   | Retiring the BFS removed Story 70.4's event-loop yields (blind, edge)                                              | medium  | defer  | After row 1 the search is a ~100 ms synchronous read, the same as the app's `kg:search` channel. Chunking or moving it off main is a design change → DW-1333.                                                                   |
| 3   | `catalogSnapshot.json` is missing from the patch (blind)                                                           | false   | reject | It was excluded from the review diff on purpose; it is regenerated and the parity test passes.                                                                                                                                  |
| 4   | Depth limit in two constants, `FIND_PATH_MAX_DEPTH` and `MAX_INTRODUCTIONS` (blind)                                | low     | patch  | Direct correction: a test asserting they are equal.                                                                                                                                                                             |
| 5   | The repository test only checks `isAgentVisibleType`, not the edge read (blind)                                    | low     | patch  | Direct: seed an edge to a hidden-type entity and assert `listPathEdges(scope)` drops it.                                                                                                                                        |
| 6   | The hidden-employer row only marks Acme sensitive (blind)                                                          | false   | reject | A hidden employer is an out-of-scope company; the D2/D7 rules redact company text on contacts that stay visible, which the Implementation Notes record.                                                                         |
| 7   | With `from_id`, a path never passes through marked people, and assistants aren't told (blind)                      | low     | patch  | Direct: one sentence in the description and the skill.                                                                                                                                                                          |
| 8   | Hop direction undocumented: `hops` keep the stored orientation and `entities` give the walk order (blind)          | low     | patch  | Direct: one sentence in the description and the skill.                                                                                                                                                                          |
| 9   | Failure vs thrown-error messages differ; the catch shows `error.message` (blind, edge)                             | low     | reject | Same convention as `searchGraph`, `queryEntities` and `commonConnections`.                                                                                                                                                      |
| 10  | `entityTypeOf` is unscoped: a hidden company `to_id` would reveal its type (edge)                                  | false   | reject | `scopeCheck` rejects out-of-scope `to_id` before the handler (the "Hidden target" test).                                                                                                                                        |
| 11  | `from_id`/`to_id` aren't uuids; `max_depth` is clamped silently (edge)                                             | low     | reject | The old tool clamped the same way; MCP ids are free strings elsewhere.                                                                                                                                                          |
| 12  | `known_employee_ids` uncapped in the payload (blind)                                                               | low     | reject | Needs hundreds of marks at one organisation; capping adds a field.                                                                                                                                                              |
| 13  | Tracker vs spec status; limiter fixture untouched; file length; who-is-this prompt (blind)                         | false   | reject | The tracker syncs at step 05; the limiter call still validates; lint counts code lines; "how you are connected" matches intro paths.                                                                                            |
| 14  | The golden-prompt test restates its fixture; `ask_first` may be a non-contact (blind)                              | low     | reject | `ask_first` is an origin, which is a contact unless the caller passes a non-contact `from_id`.                                                                                                                                  |

## Verification

**Commands:**

- `npm run typecheck && npm run lint && npm run check:components && npm run validate:i18n` -- expected: all pass
- `npx vitest run tests/unit/mcp tests/integration/mcp tests/integration/intro-paths.integration.test.ts` -- expected: pass (snapshot parity, skill sync, budget)
