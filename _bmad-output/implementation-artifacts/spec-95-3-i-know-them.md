---
title: 'Story 95.3: "I know them"'
type: 'feature'
created: '2026-12-27'
status: done
baseline_commit: '2c4b617f19082aa8a9eb7e7dc6b68c2a3b9e2a08'
route: 'dispatch'
review_loop_iteration: 2
story_key: '95-3-i-know-them'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-95-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/src/electron/CLAUDE.md'
final_revision: '46e8030aab8d5393ec2e96a53cc3ee4e25da06ec'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Intro paths (95.4) must start from people the user really knows, but nothing records that. The 95.1 rules refuse a `knows` relation from the `User` entity. Contact merges would roll back if such a row existed. The contacts list cannot be narrowed to known people, and assistants cannot tell.

**Approach:** An "I know them" switch in the contact header stores a `knows` relation from the single `User` entity to the contact. On creates it, or reopens the user's own ended marker. Off ends it. The contacts list gains a "People I know" filter. MCP `get-contact` returns `known_personally: true|false`.

## Boundaries & Constraints

**Always:**

- The marker is `knows` with `from` = the single `User` entity and `to` = a Contact. The validator allows that pair for `knows` only. `Contact → User`, `User → non-Contact`, and other person types from `User` stay refused.
- Only the user sets it. No migration, seed, importer, sync or assistant tool creates a `User`-origin `knows` row. A fresh install and an upgraded database have zero marked contacts.
- Switching on when an ended marker exists reopens that row (`is_current = 1`, `valid_to = NULL`). The 95.2 "never reopened" rule covers relations between two contacts, not this marker. On when already on, or off when already off, is a no-op success. Off ends the row with today's local date.
- Writes go through the relationship facade and announce both endpoints on `kg:change`. The header and the list refresh without reload.
- The Relationships card never lists the marker (its read already requires a Contact on the other end). MCP `relationships` never includes it either (the `User` type is hidden to agents).
- Strings: en/fr keys `contacts.knowPersonally.*` and `contacts.filters.knownPersonally*`. The switch has an accessible name. The fr wording is gender-neutral ("Je connais cette personne").

**Never:**

- No new tables and no migration.
- No auto-marking heuristics, for example from interactions or LinkedIn degree.
- Don't touch intro paths (95.4) or `find-path`.

## I/O & Edge-Case Matrix

| Scenario        | Input / State                                     | Expected                                                                                          | Error handling                    |
| --------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------- |
| On              | Not marked                                        | One current `User→C knows` row; header shows on after reopen                                      | —                                 |
| Off             | Marked                                            | Row ended (`valid_to` today, `is_current 0`); header off                                          | —                                 |
| On again        | Ended marker exists                               | Same row reopened; still one undeleted row                                                        | —                                 |
| Idempotent      | On while on / off while off                       | Success, no write, no `kg:change`                                                                 | —                                 |
| Filter          | 3 contacts, 1 marked, 1 ended                     | "People I know" lists only the marked one; total count matches                                    | Unknown filter keys still dropped |
| Fresh / upgrade | New DB after User init and all migrations         | 0 `User→*` `knows` rows                                                                           | —                                 |
| Merge           | Duplicate marked, survivor not                    | Survivor marked after merge; no rollback                                                          | —                                 |
| Merge both      | Both marked                                       | One marker row on the survivor                                                                    | —                                 |
| Card / MCP      | Marked contact                                    | Card lists no User row; `get-contact` has `known_personally: true` and no User in `relationships` | —                                 |
| Validator       | `knows` Contact→User; `colleague_of` User→Contact | Refused with the endpoint message                                                                 | —                                 |

</frozen-after-approval>

## Code Map

- `src/services/kg/validation/personRelationRules.ts:67-82` (`registerPersonRelationRules`, `personEndpointResult` called from `RelationshipValidator.ts:145`) -- allow `knows` with from `User` → to `Contact`; everything else unchanged. `findDuplicatePersonFact` keeps refusing a second marker row; reopening goes through the new facade method, not `createRelation`.
- `src/services/kg/UserService.ts:428` `getCurrentUser()` / `findSingleUser` (`:398-416`) -- the single `User` id. Default user created in `UserServiceHelpers.ts:52` (no relations).
- `src/services/kg/RelationshipServiceFacade.ts` -- add `getKnownPersonally(contactId)` and `setKnownPersonally(contactId, known)`. Use `createRelation`, `endRelation` (today local, same helper as `kg:relation:end`) or a reopen UPDATE in `RelationshipCRUDService`/`RelationDatabaseHelper`, then `announceEndpoints` (`:193`). The facade needs the User id: inject a `getUserId` resolver or read `entities WHERE type='User' LIMIT 1` in the repository. Don't construct UserService inside the facade.
- `src/electron/handlers/migrated/relationHandlers.ts` + `relationSchemas.ts` -- `kg:relation:getKnownPersonally {contact_id}` and `kg:relation:setKnownPersonally {contact_id, known}` (uuid, boolean). Typed client: `ipc/operations/relationOperations.ts` (`kgRelationClient`). IPC contract cases and snapshot as in 95.2.
- Header: `src/renderer/src/components/ContactDetail/ContactDetailLoadedView.tsx:121-194` (`ContactDetailHeaderSection`, next to `RelationshipStrengthChip` at ~:190). `ui/shadcn/switch.tsx`, usage `settings/privacy/TelemetrySettings.tsx:183`. Hook `useKnownPersonally(contactId)` with `useRecordChangeRefresh` (pattern `ContactDetail/relationships/useContactRelationships.ts`).
- List filter, following the "unverified" filter (Story 55.3) end to end:
  - `pages/contacts/useContactsLogic.ts:93-105,177-193` (URL param `?known=1` → `filters.known_personally`).
  - The toggle button in `pages/contacts/index.tsx:274-283`, and `noContactsState.ts:7,21`.
  - `electron/validation/systemSchemas.ts:14-22`.
  - Allowlist `FORWARDED_GETBYTYPE_FILTER_KEYS` + `buildGetByTypeFilter` in `systemHandlers.ts:36-75`.
  - `EntityQueryFilter` (`types/kg/entity.types.ts:135-160`).
  - `EntityQueryBuilder.ts:290-291,382-420`: add `appendKnownPersonallyCondition`, an EXISTS on a current undeleted `knows` row `to_entity_id = entities.id` whose `from` is the `User`-type entity. It must apply to the count query too.
- MCP: `src/mcp/plugins/contacts/tools/getContact.ts:177-185` gets a top-level `known_personally`, read through a new `AgentReadService` method (`services/kg/agentSurface/AgentReadService.ts`, near `:286`; the scoped relation read hides `User`). Add the key to `TOOL_PROJECTIONS['get-contact']` (`catalog/responseFilter/toolProjections.ts:49-61`) or it is dropped. Update the tool description and regenerate with `npm run mcp:snapshot:gen` / `mcp:skill:gen` if the description changes (parity, fingerprint and SHA tests).
- Merge: `MergeOperationsService.transferEntityRelations` re-creates the duplicate's `User→dup knows` as `User→survivor` through `createRelation`. The validator change makes it valid; `findExistingFact` handles both-marked.
- Generic traversals must not walk the marker (step-04 amendment). `GraphConnectionRepository` (first/second/third-degree rows and counts, which feed the Company tab's Connections section), `RelationStatsRepository.getSecondDegreeConnectionCount`, the network CTE builders (`NetworkCTEQueryBuilder`, `EntityNetworkQueryBuilder`) and `RelationQueryRepository.getGraphEdgesForEntities` exclude a `knows` row whose `from` is the `User` entity. Use one shared SQL helper next to `visibleRelationTypeSql` in `src/types/kg/hiddenKinds.ts`. The old app path BFS (`NetworkSearchService` findPath/findAllPaths) is left to 95.4 (frozen Never; DW-1329).

## Tasks & Acceptance

**Execution:**

- [x] `tests/unit/services/kg/validation/RelationshipValidator.test.ts` -- red first: matrix "Validator" row, plus `knows` User→Contact accepted. Then change `personRelationRules.ts`.
- [x] `tests/unit/services/kg/relationship/RelationshipServiceFacade.knownPersonally.test.ts` (real schema, recording `GraphChangePort`) -- matrix rows On / Off / On again / Idempotent. Then the facade/CRUD/repository methods.
- [x] `relationSchemas.ts`, `relationHandlers.ts`, `tests/unit/handlers/relationHandlers.test.ts`, the typed client, and the IPC contract cases and snapshot.
- [x] Header switch + `useKnownPersonally` + `tests/unit/renderer/components/ContactDetail/KnowPersonallySwitch.test.tsx` -- shows state, toggles, refreshes on a matching `kg:change`, failure → toast (translated) and state reverts.
- [x] List filter across the 55.3 path, with tests in `EntityQueryBuilder.*.test.ts` (filter and count), `systemHandlers.test.ts` (allowlisted), `useContactsLogic.test.tsx` (URL param) and a contacts-page test (button, `aria-pressed`, empty state).
- [x] `AgentReadService` + `getContact.ts` + projection + `tests/unit/mcp/plugins/contacts/tools/getContact.test.ts` -- matrix "Card / MCP" row, `known_personally: false` for an unmarked or ended marker.
- [x] `tests/integration/know-personally.integration.test.ts` -- matrix rows Fresh / upgrade (User init plus all migrations on a new DB), Merge, Merge both, and the card read.
- [x] en/fr keys and the `tests/setup/i18n-setup.ts` coverage.

**Acceptance Criteria:**

- Given a marked contact, when the profile is reopened, then the switch shows on (state read from the DB, not local).
- Given keyboard only, when tabbing the header, then the switch is reachable, labelled and togglable with Space.
- Given `npm run typecheck`, `npm run lint`, `check:components` and the IPC contract, MCP parity and fingerprint tests, when run, then they pass.

## Implementation Notes

- Marker logic lives in `relationship/KnownPersonallyService.ts` (the facade and CRUD service are at the max-lines limit); the facade methods delegate and announce only when a row was written. Reads (`findUserEntityId`, `findKnownPersonallyMarker`) are in `RelationQueryRepository`; the reopen UPDATE is `RelationDatabaseHelper.reopenRelation`.
- The handler passes `todayLocalIsoDate()` as the end date, like `kg:relation:end`.
- Merge: beyond the matrix, a survivor holding an ENDED marker while the duplicate is marked used to end up unmarked (the transfer keeps ended rows, 95.2). `mergeKnownPersonally.ts` reopens it after the transfer. `findExistingFact` moved to `mergeEndedPersonFact.ts` to keep `MergeOperationsService` under 500 lines.
- `AgentReadService.isKnownPersonally` reads through its own `RelationRepository` (no new dependency on the relationship facade), after the scoped `getEntity`.
- The "Unverified" and "People I know" buttons moved into `pages/contacts/ContactListFilterButtons.tsx`.
- Review fixes (iteration 1): `notKnownPersonallyMarkerSql(alias)` in `src/types/kg/hiddenKinds.ts` excludes the marker from `GraphConnectionRepository` (first-degree CTE and count, every 2nd/3rd-degree leg), `RelationStatsRepository.getSecondDegreeConnectionCount`, both network CTE builders and `getGraphEdgesForEntities`; `NetworkSearchService` paths stay for 95.4 (DW-1329). The User joins in the marker read and the list filter also require `is_current = 1 AND deleted_at IS NULL`. The switch is disabled while saving, and a save that settles after the page moved to another contact changes nothing on screen. `get-contact`'s `known_personally` is pinned by the response-filter fixture and the agent-read-scope integration test.
- Pre-existing bug, fixed in place: `GraphConnectionRepository`'s 2nd/3rd-degree ROW queries selected `entities.entity_type`, a column the real schema does not have (only the unit fixture did), so those reads threw "no such column" on a migrated database (counts were unaffected). They now select `type` and `name` per leg and map them to `type` / `name`; the unit fixture gained `name`, and `know-personally.integration.test.ts` loads a second-degree row on the real schema.

- Review fixes (iteration 2): the 2nd/3rd-degree hook reads the backend's `type`/`name`; the marker is also excluded from `traverseRelations` (NL query), `RelationStatsRepository` depth-1 counts, `RelationGraphRepository`/`RelationQueryHelper` hops, and the app's orphan predicates (`CrmSummaryRepository`, `GapRollupRepository`, `GapAnalysisService` unscoped path), so app and MCP agree. A list refresh that fires during that contact's save waits for the save. New tests pin each exclusion leg (they fail with the shared predicate neutralised) and the merge through `EntityMergeService.mergeEntities`.

## Spec Change Log

- **Iteration 1 (review, bad_spec):** triggering finding: marking a contact adds `User → contact` edges that every generic traversal walks. The Company tab's Connections section would list the app user as a first-degree connection, and every other marked contact plus the user's own email and phone as second-degree ones (triage row 1). Amended: the Code Map now requires the marker to be excluded from the degree, network-CTE and graph-edge reads through one shared predicate. Known-bad state avoided: "I know them" silently rewiring the user's network views through a "You" hub. KEEP: the validator exception, `KnownPersonallyService`, the two channels, the header switch, the filter on the 55.3 path, the MCP field, and the merge handling. Code was not reverted: only the traversal reads change.

## Review Triage Log

Iteration 0 — layers: blind-hunter, edge-case-hunter, verification-gap (+ one orchestrator finding).

| #   | Finding                                                                                                                                                             | Verdict | Route    | Evidence                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Generic traversals walk the new User→contact rows (orchestrator, blind, edge)                                                                                       | high    | bad_spec | `GraphConnectionRepository` FIRST_DEGREE_CTE / second-degree legs filter only `visibleRelationTypeSql`; `ContactConnectionsSection` (mounted, Company tab) would show the User as a 1st-degree connection and other marked contacts plus the User's Email/Phone as 2nd-degree. The spec said nothing about traversals → amended Code Map. The BFS path finder stays deferred (frozen Never) → DW-1329. |
| 2   | `known_personally` never checked through the response filter / projection (verification-gap) and the `get-contact` tests use a shim, not `AgentReadService` (blind) | medium  | patch    | Dropping the projection key fails no test. Add a filter fixture assertion (default and Summaries Only) and a real-service assertion in `agent-read-scope.integration.test.ts`.                                                                                                                                                                                                                         |
| 3   | "People I know" is ignored while a text search or records filter is active (blind)                                                                                  | medium  | defer    | Same gap already exists for the "unverified" filter (`index.tsx:156-159` returns search/records results unfiltered) → DW-1330.                                                                                                                                                                                                                                                                         |
| 4   | Marker and filter joins check only `type = 'User'`, while `findUserEntityId` also checks liveness (blind, edge)                                                     | low     | patch    | Direct correction: same `is_current = 1 AND deleted_at IS NULL` on the User join.                                                                                                                                                                                                                                                                                                                      |
| 5   | Switch stays clickable during a save; `saving` and the failure revert are not keyed by contact (blind, edge)                                                        | low     | patch    | Direct: `disabled` while saving; ignore a settled save whose contact is no longer shown.                                                                                                                                                                                                                                                                                                               |
| 6   | Merge undo after a reopen loses the survivor's ended marker row (blind, edge, verification-gap)                                                                     | low     | reject   | Traced (verification-gap): undo deletes the reopened row, so the survivor reads "not known", as before the merge; only an invisible ended row is lost.                                                                                                                                                                                                                                                 |
| 7   | Reopen skips endpoint checks (blind)                                                                                                                                | low     | reject   | Only reachable from a live contact's profile; a deleted contact has no profile.                                                                                                                                                                                                                                                                                                                        |
| 8   | "Only the user sets it" not enforced for other writers (blind)                                                                                                      | false   | reject   | `link-contacts` loads both endpoints as Contacts (`linkContacts.ts:18-28`), so assistants cannot write it; no importer, sync or migration writes `knows` (grep).                                                                                                                                                                                                                                       |
| 9   | Fresh/upgrade only tested on an empty DB (blind)                                                                                                                    | low     | reject   | No writer exists; the integration test runs every migration.                                                                                                                                                                                                                                                                                                                                           |
| 10  | Tracker vs spec status; DW-1310 marked resolved early (blind)                                                                                                       | false   | reject   | Step-05 syncs the tracker; the DW is resolved by this branch's change.                                                                                                                                                                                                                                                                                                                                 |
| 11  | `marker!.id` non-null assertion (blind)                                                                                                                             | low     | reject   | Invariant is local and commented.                                                                                                                                                                                                                                                                                                                                                                      |
| 12  | Merge path uses a UTC date for "on" (blind)                                                                                                                         | low     | reject   | "On" ignores the date; `todayLocalIsoDate` lives in the electron layer.                                                                                                                                                                                                                                                                                                                                |
| 13  | `isKnownPersonally` repeats the scoped entity read (blind)                                                                                                          | low     | reject   | One extra indexed read per `get-contact`.                                                                                                                                                                                                                                                                                                                                                              |
| 14  | Two windows switching on at once: the second toasts an error (edge)                                                                                                 | low     | reject   | Needs two windows on the same contact within one round-trip.                                                                                                                                                                                                                                                                                                                                           |

Iteration 1 — layers: blind-hunter, edge-case-hunter, verification-gap. Rows 3, 14 and DW-1329 re-reported; not repeated.

| #   | Finding                                                                                                                                                                                                           | Verdict | Route  | Evidence                                                                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| 15  | The 2nd/3rd-degree rows, now loadable after the `entity_type` fix, render unnamed: the hook reads `entity.entityType`, the backend sends `type` (edge)                                                            | medium  | patch  | `useConnectionDegrees.ts` `transformEntity`; `RowTransformers.rowToEntity` emits `type`. Pre-existing, made reachable by this branch. |
| 16  | Those rows also list Email/Phone/Tag/Note entities (edge)                                                                                                                                                         | low     | defer  | Degree CTEs filter by relation type only; counts were already inflated before 95.3 → DW-1331.                                         |
| 17  | `traverseRelations` (NL query, `kg:relation:traverse`) returns the User through the marker (blind, edge)                                                                                                          | medium  | patch  | `RelationshipNetworkService.ts:99-130` filters only `withoutHiddenRelations`. Generic traversal under the iteration-0 amendment.      |
| 18  | `getBidirectionalCountByType` / `getRelationshipStats` count the marker; depth-2 doesn't (blind, edge)                                                                                                            | low     | patch  | Same file as the depth-2 exclusion.                                                                                                   |
| 19  | `RelationGraphRepository` traversals lack the exclusion (blind)                                                                                                                                                   | low     | patch  | `findShortestPath`, `getEntityNetwork`, `traverseFromEntity` use `visibleRelationTypeSql` only.                                       |
| 20  | App orphan predicates count the marker; MCP's `agentConnectedIdsSql` does not (edge)                                                                                                                              | low     | patch  | `CrmSummaryRepository.ts:86-99`, `GapRollupRepository`, `GapAnalysisService`; the marker is not an edge between records.              |
| 21  | A pending 300 ms refresh can overwrite the switch during a second save (blind)                                                                                                                                    | low     | patch  | `useKnownPersonally.ts`: the timer takes a fresh `seq` when it fires.                                                                 |
| 22  | Two live User entities: "off" ends only one marker (edge)                                                                                                                                                         | low     | reject | Single-User invariant; no production path creates a second User (the restored-DB fallback reads, it doesn't create).                  |
| 23  | In-app path finding through the User (blind)                                                                                                                                                                      | —       | defer  | Already DW-1329 (frozen Never: find-path is 95.4).                                                                                    |
| 24  | Tests: r2/r3 exclusion legs, unit fixture still has `entity_type`, network-CTE path, header mount, keyboard, merge through the real entry, list refresh, stale contract labels, catch coverage (verification-gap) | medium  | patch  | Each could be removed without failing a test.                                                                                         |

## Design Notes

The filter's EXISTS shape (no User id parameter is needed; `entities` is the outer alias):

```sql
EXISTS (SELECT 1 FROM relations r JOIN entities u ON u.id = r.from_entity_id AND u.type = 'User'
        WHERE r.to_entity_id = e.id AND r.relation_type = 'knows'
          AND r.is_current = 1 AND r.deleted_at IS NULL)
```

## Verification

**Commands:**

- `npm run typecheck && npm run lint && npm run check:components` -- exit 0
- `npx vitest run tests/unit/services/kg tests/unit/handlers tests/unit/mcp tests/unit/renderer tests/unit/pages tests/unit/hooks tests/unit/contracts tests/unit/architecture` -- pass
- `npx vitest run tests/integration/know-personally.integration.test.ts tests/integration/merge-person-relation-reverse.integration.test.ts tests/integration/person-relation-duplicate.integration.test.ts` -- pass
