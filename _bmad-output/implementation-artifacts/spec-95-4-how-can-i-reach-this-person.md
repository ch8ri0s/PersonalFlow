---
title: 'Story 95.4: How can I reach this person?'
type: 'feature'
created: '2026-12-28'
status: 'done'
baseline_commit: '4e424c107a13e8a2b15fbddce3332c82de6f642b'
route: 'dispatch'
review_loop_iteration: 0
story_key: '95-4-how-can-i-reach-this-person'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-95-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/src/services/kg/CLAUDE.md'
final_revision: '46e8030aab8d5393ec2e96a53cc3ee4e25da06ec'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The app cannot tell the user who could introduce them to a contact. Two path finders exist in `NetworkSearchService` (an unweighted BFS and a DFS), neither starts from the people the user knows, both walk every relation type, and the path UI (`useAllPaths`, `AlternatePathSelector`) is mounted nowhere.

**Approach:** One `IntroPathService` in main finds up to 5 ranked paths from the contacts marked "I know them" (95.3) to a target contact, over current person relations and current employment. `kg:search:findPath` / `findAllPaths` delegate to it and the two old finders are deleted. A "How can I reach {name}?" card on the contact's Information tab shows the best path with "Ask {first} first" and lets the user switch between alternatives.

## Boundaries & Constraints

**Always:**

- Origins are the contacts with a current marker from a live User. When a caller passes `from_entity_id`, the origin is that one contact instead.
- Edges are current, undeleted rows between live entities:
  - the 10 person types between two Contacts, walked in both directions;
  - `works_at` with `properties.is_current` true, used only as a shared-employer hop (two current employees of one company).
  - The User entity, the 95.3 marker, `met_at`, `participated_in`, hidden relation types and any row whose `source` is a hidden source or `inferred` are never walked.
- A path has at most 4 introductions (edges from the origin to the target). A shared-employer hop counts as one introduction.
- A path never passes through another marked contact, since the user would ask that closer person instead.
- Ranking, in this order:
  - fewer introductions;
  - lower sum of relation-type weights, from a constant table in the service: strong 1 (family_of, colleague_of, reports_to, manages), medium 2 (knows, mentored_by, introduced_by, referred_by), weak 3 (classmate_of, neighbor_of, shared employer);
  - the origin's `entities.last_interaction_at`, most recent first, empty last;
  - a stable id order.
- `relationship_scores` is not read. The result is deterministic.
- One edge-list read per call. The answer comes within 1 s on 10,000 contacts.
- Every new string is in en and fr. Each person on a path is a link. The result is announced in a polite live region and the spinner is decorative.

- Decisions (user, 2026-12-28):
  - A shared-employer hop shows the company as a visible, linked step (Ana → Acme → Ben) and counts as one introduction.
  - The card searches only when the user clicks "Find a way", then refreshes on a change to the target.

**Never:**

- Organisation targets (95.5) and MCP `find-path` (95.6). `RelationshipNetworkService.findPath` stays until 95.6.
- New tables or migrations.
- A second path implementation, or any per-node query loop.

## I/O & Edge-Case Matrix

| Scenario        | Input / State                                                                                                    | Expected Output / Behavior        | Error Handling                            |
| --------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------- | ----------------------------------------- |
| Direct          | Ana marked; Ana `colleague_of` Ben                                                                               | 1 path [Ana, Ben]; ask first: Ana | N/A                                       |
| Two hops        | Ana marked; Ana `knows` Cleo; Cleo `family_of` Ben                                                               | [Ana, Cleo, Ben]                  | N/A                                       |
| Ranking         | Ana–X–Ben (strong+strong) and Dan–Y–Ben (medium+weak)                                                            | Ana's path first                  | N/A                                       |
| Recency tie     | Same length and weight, Ana last contacted later than Dan                                                        | Ana's path first                  | N/A                                       |
| Shared employer | Ana and Ben `works_at` Acme (both current)                                                                       | One path, one introduction, weak  | N/A                                       |
| Ended job       | Ben's `works_at` has `is_current` false                                                                          | No path through Acme              | N/A                                       |
| Already known   | Ben is marked                                                                                                    | `already_known: true`, no paths   | N/A                                       |
| No origins      | Nobody marked                                                                                                    | `no_origins: true`                | Panel offers "Mark people you know"       |
| No path         | Origins exist, none within 4                                                                                     | `found: false`                    | Panel says no path within 4 introductions |
| Hidden seed     | Add Gmail/calendar interactions, inferred `met_at`, `participated_in`, `task_for`, a row with `source = 'gmail'` | Same paths, same order            | N/A                                       |
| Transit known   | Ana marked, Cleo marked, Ana–Cleo–Ben                                                                            | Only [Cleo, Ben]                  | N/A                                       |

</frozen-after-approval>

## Code Map

- `src/services/kg/search/NetworkSearchService.ts` -- delete `findPath` (:480), `executeBFS` (:419), `findAllPaths` (:552), `getConnectionsForPathFinding` (:523) and `PathCache` (:51-146). This frees about 200 lines. Keep `fetchEntityRelations`, `getEntityNetwork` and `traverseNetwork` (DW-1329 then only concerns those).
- `src/services/kg/SearchServiceFacade.ts` -- `findPath` (:476) and `findAllPaths` (:529) delegate to `IntroPathService`. Remove `clearPathCache`, `invalidatePathCacheForEntity` and `getPathCacheStats` (:493-509), plus their interface entries in `SearchService.types.ts:290-292`; nothing outside the facade calls them.
- NEW `src/services/kg/search/IntroPathService.ts` -- loads the edges once, runs a BFS from the target for distances, enumerates with pruning from the origins (cap the candidates, e.g. 500), ranks, and returns the top N. Holds the weight table.
- NEW `src/repositories/relation/IntroPathRepository.ts` -- `listMarkedContactIds()` (same join as `EntityQueryBuilder.appendKnownPersonallyCondition`, :429), `listPathEdges()` (one SQL over the allowed edges; the current-employment test uses `json_extract(properties,'$.is_current') IN (1,'true')`, as in `ContactListService.ts:152`), and `lastInteractionAt(ids)`. Needs a unit test (`check:repo-coverage`). Reuse `HIDDEN_SOURCES` (`src/shared/hiddenSources.ts`), `PERSON_RELATION_TYPES` and the marker constants.
- `src/electron/handlers/migrated/searchHandlers.ts` (:113, :171) and `src/electron/validation/searchSchemas.ts` (:44, :51) -- `from_entity_id` becomes optional; `max_depth` 1–4 (default 4); `max_paths` 1–5.
- Response: keep `{paths:[{path, relations}], found, totalPathsFound}`, which `useAllPaths.ts:36` and `useConnectionPath.ts:138` read. Add `ask_first_id`, `already_known` and `no_origins`. `findPath` returns the best path in its current `PathResult` shape.
- `src/renderer/src/hooks/domain/useAllPaths.ts` -- `searchPaths(toId, fromId?)`; i18n the hard-coded English errors (:185, :190, :209).
- `src/renderer/src/components/shared/ConnectionPath.tsx` -- optional `entityHref` prop renders `<Link>` steps instead of `role="button"` divs (BookmarkDetail keeps `onEntityClick`); make the spinner decorative.
- NEW `src/renderer/src/components/ContactDetail/introPaths/{IntroPathCard.tsx,useIntroPaths.ts}` -- mounted in `tabs/ContactInfoTab.tsx` after `ContactRelationshipsCard` (:182-190). Reuse `useAllPaths`, `ConnectionPath`, `AlternatePathSelector` and `useKnownPersonally` for the already-known state; refresh through `useRecordChangeRefresh`. Accessible names come from `introPaths.*`. "Mark people you know" links to `/contacts`.
- Tests to move or remove: `tests/integration/kg/NetworkSearchService.findPath.test.ts`, the path cases in `tests/unit/services/kg/search/NetworkSearchService.test.ts`, `tests/unit/handlers/searchHandlers.test.ts:272,379`, `tests/unit/hooks/useAllPaths.test.ts`, and `tests/unit/contracts/ipc/cases/search.cases.ts:47-53`.
- Budget test template: `tests/integration/kg/gapRollupParity.test.ts:471-588`.

## Tasks & Acceptance

**Execution:**

- [x] `IntroPathRepository.ts` + unit test -- origins, edges, recency -- one read each.
- [x] `IntroPathService.ts` + unit tests (every matrix row) -- search and rank.
- [x] `NetworkSearchService.ts`, `SearchServiceFacade.ts`, `SearchService.types.ts` -- delete the old finders and cache; delegate.
- [x] `searchHandlers.ts`, `searchSchemas.ts` + tests -- optional `from`, new bounds and fields.
- [x] `useAllPaths.ts`, `ConnectionPath.tsx` + tests -- target-first search, links, i18n.
- [x] `introPaths/*`, `ContactInfoTab.tsx`, en/fr + tests -- the card and its five states.
- [x] `tests/integration/intro-paths.integration.test.ts` -- migrated DB: matrix rows including the hidden-seed check (identical output), plus a 10,000-contact budget under 1000 ms.

**Acceptance Criteria:**

- Given a marked contact with a path to the profile's contact, when the user opens the card, then the best path shows with "Ask {first} first", each person is a link, and the alternatives can be switched.
- Given `kg:search:findPath` or `findAllPaths`, then they return `IntroPathService` results, and grep finds no BFS or DFS path search left in `NetworkSearchService`.

## Implementation Notes

- Contract beyond the Code Map: each path also carries `introductions` (a shared-employer hop counts once) and `weight`; the typed client delivers `askFirstId` / `alreadyKnown` / `noOrigins`. `already_known` is also set when `from_entity_id` equals the target. Origins are walked by distance, then recency, then id.
- `listPathEdges` pins the join order (`CROSS JOIN`, unary `+` on endpoint columns): without it SQLite chose a plan that took 12–40 s on 10,000 contacts. The budget test guards it.
- `useAllPaths` names always showed "Unknown" before (the batch read returns projected contacts with no `entityType`); fixed while making it target-first.
- The bookmark button in `ConnectionPath` moved to its own component (size limit); `BookmarkDetail` behaves as before.
- DW-1329 stays open, narrowed to the network expansion (`getEntityNetwork` / `traverseNetwork`); path finding no longer walks the marker.

## Spec Change Log

## Review Triage Log

Iteration 0 — layers: blind-hunter, edge-case-hunter, verification-gap.

| #   | Finding                                                                                          | Verdict                      | Route  | Evidence                                                                                                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------------------------------ | ---------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The 500-candidate cap can drop a lighter path of the same length (blind, edge, verification-gap) | medium                       | patch  | `walk` returns once 500 candidates exist and origins are walked one by one, so a later origin's lighter same-length path is never collected. The cap test uses one origin with equal weights. Fix: keep the best 500 instead of the first 500, plus a two-origin mixed-weight test. |
| 2   | The 200k-step guard cuts a search silently and reports "no path" (blind, edge, verification-gap) | maybe-false (medium if real) | defer  | Needs a pathological graph; no test reaches it. Flagging truncation adds public surface → DW-1332.                                                                                                                                                                                  |
| 3   | A Company as `from_entity_id` or target gives "Ask Acme first" or a silent no-path (blind, edge) | low                          | reject | No caller reaches it: the card passes only a contact target and no origin. Organisation targets are 95.5 and `from_id` is 95.6.                                                                                                                                                     |
| 4   | `selectPath` writes a stale path after a newer search (blind, edge)                              | low                          | patch  | `useAllPaths.selectPath` has no `seq` check; direct correction.                                                                                                                                                                                                                     |
| 5   | A retry after an error shows and announces "No path" while it searches (edge)                    | medium                       | patch  | After an error `searched` stays true and `found` false; on retry `viewOf` falls through to `noPath`.                                                                                                                                                                                |
| 6   | The card refreshes only on a change to the target (blind, edge)                                  | low                          | reject | Frozen decision. Marking or editing other people happens on their profiles, and the card remounts per contact; edits on this profile touch the target.                                                                                                                              |
| 7   | `useConnectionPath` not migrated (depth 3, English errors, employer hop counted twice) (blind)   | low                          | reject | Nothing mounts it (95.4 investigation); its numbers never reach a user.                                                                                                                                                                                                             |
| 8   | Step 0's accessible name is an instruction, not the destination (blind)                          | false                        | reject | Epic UX names this exact form: "Ask Ana Ruiz first, she knows Ben Ortiz".                                                                                                                                                                                                           |
| 9   | `askFirstId` unused; the header follows the selected alternative (blind)                         | false                        | reject | Each alternative's first person is whom to ask on that path; `ask_first_id` is for 95.6.                                                                                                                                                                                            |
| 10  | Global happydom mock and `findPath` typing lag the contract (blind)                              | low                          | reject | No tab test clicks "Find a way"; `findPath` was already `any`.                                                                                                                                                                                                                      |
| 11  | The server's field names are not tied to what the renderer reads (verification-gap)              | medium                       | patch  | Renaming `no_origins` would keep every renderer test green. Build the fixtures from a camelCased `IntroPathsResult`.                                                                                                                                                                |
| 12  | The card's mount and per-contact key are untested (verification-gap)                             | medium                       | patch  | Deleting the mount in `ContactInfoTab.tsx` fails no test.                                                                                                                                                                                                                           |
| 13  | The budget test times only the easy case (blind)                                                 | medium                       | patch  | No unreachable-target or large-employer case; it matters more once row 1 stops the early exit.                                                                                                                                                                                      |
| 14  | The retry button reads "Find a way" under "Try again" (blind)                                    | low                          | patch  | Direct correction: an `introPaths.retry` key (en, fr).                                                                                                                                                                                                                              |
| 15  | `noPath` hard-codes 4 (blind)                                                                    | low                          | reject | The card always searches with depth 4.                                                                                                                                                                                                                                              |
| 16  | The origin sort reuses `compareIntroPaths` with half-built candidates (blind)                    | low                          | patch  | Direct correction: a `compareOrigins` helper.                                                                                                                                                                                                                                       |
| 17  | Mixed `last_interaction_at` formats misorder recency (edge)                                      | low                          | reject | All writers store `occurred_at` ISO strings; only a same-day mix of formats would misorder.                                                                                                                                                                                         |
| 18  | Spec record: tracker/spec status, empty notes, no marker test for the path channels (blind)      | false                        | reject | The tracker syncs at step 05; the notes are filled in; `IntroPathRepository.test.ts` pins the marker (`r-marker`) as excluded.                                                                                                                                                      |

## Design Notes

Enumeration: run a BFS from the target over the undirected adjacency to get `dist[node]`. Then run a DFS from each origin that only steps to a node with `dist < remaining`, skips marked contacts as transit, and stops at the candidate cap. Rank, then slice. A shared-employer hop is stored as two real `works_at` relation ids, so the relations the UI shows exist in the database.

## Verification

**Commands:**

- `npm run typecheck && npm run lint && npm run check:components && npm run check:repo-coverage && npm run validate:i18n` -- expected: all pass
- `npx vitest run tests/integration/intro-paths.integration.test.ts` and the touched unit suites -- expected: pass, budget test under 1 s
