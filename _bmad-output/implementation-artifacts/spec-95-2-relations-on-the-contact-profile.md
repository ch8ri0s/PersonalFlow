---
title: 'Story 95.2: Relations on the contact profile'
type: 'feature'
created: '2026-12-27'
status: 'done'
baseline_commit: '6253118419cd048d1b7063b019b02c895ca450b7'
route: 'dispatch'
review_loop_iteration: 1
story_key: '95-2-relations-on-the-contact-profile'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-95-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/src/electron/CLAUDE.md'
final_revision: '46e8030aab8d5393ec2e96a53cc3ee4e25da06ec'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The 95.1 vocabulary has no screen. A user cannot see, add, end or delete how a contact is related to other people. No read lists a contact's relations in both directions with the ended ones. No channel ends or deletes a relation, and an ended relation cannot be deleted at all.

**Approach:** A "Relationships" card on the contact's Information tab. It lists current person relations, worded from this contact's side, and keeps ended ones in a collapsed "Past" group. Add uses a contact picker and a type select, and saves through `kg:relation:create`. End and Delete go through new `kg:relation:end` and `kg:relation:delete`. A new `kg:relation:listForContact` read feeds the card. Writes go through the relationship facade, so `kg:change` refreshes both profiles and the graph.

## Boundaries & Constraints

**Always:**

- Only person types, and only Contact↔Contact rows, are listed. The User→contact `knows` row (95.3) and non-person types (`works_at`, `met_at`, …) are not.
- Row wording: `relationTypes.<type>.from` when this contact is `from_entity_id`, `.to` otherwise. "Date added" is the row's `created_at`. Past rows also show the end date (`valid_to`).
- End sets `valid_to` = today's local date and `is_current = 0`, with no confirmation. Delete is a soft delete, confirmed once, and allowed on current and Past rows.
- A refused save (95.1 duplicate rule) shows the validator's message, which names the existing relation, inside the dialog. Never a code.
- Relations whose properties name a hidden source are listed and editable like any other (FR-L10).
- **Decision (Olivier, 2026-12-27): re-adding an ended relation is refused with guidance.** When the 95.1 duplicate rule matches an ended row (`is_current = 0`), the message still names the relation and adds that it is recorded under Past and must be deleted there to add it again. The ended row is never reopened.
- **Decision (Olivier, 2026-12-27, review): the refusal is worded in the app.** The service also returns a structured duplicate refusal: the stored relation's endpoints (ids and names), its type, and whether it has ended. The dialog builds the sentence from en/fr keys (`contacts.relationships.duplicate*`, with the type wording from `relationTypes.*`), including the Past guidance for an ended row. The service's English text, which MCP assistants receive, names the relation and drops the Past guidance (assistants have no Past group).
- i18n keys sit under `contacts.relationships.*` (the repo's real namespace; the epic's `contact.relationships.*` is a typo), in en and fr. The dialog has a `DialogDescription`, and the picker and type select are labelled and keyboard-reachable.

**Never:**

- No direct `broadcastKgChange` calls, and no polling.
- No new tables or migrations.
- Don't touch `RelationshipNetworkService` paths (95.4), the "I know them" toggle (95.3), or MCP tools.
- Don't revive the dead `relationshipTransformers.ts`.

## I/O & Edge-Case Matrix

| Scenario        | Input / State                               | Expected                                                                            | Error handling                      |
| --------------- | ------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------- |
| List both sides | A→B `reports_to` current; C→A `knows` ended | On A: "reports to B" in current, "knows C" under Past. On B: "manages A" in current | —                                   |
| Add             | Pick B, type `mentored_by`                  | Row saved; card on A and B refreshes without reload                                 | —                                   |
| Duplicate       | B→A `manages` current; add A `reports_to` B | Dialog stays open with the 95.1 naming message                                      | No toast code                       |
| End             | Current row                                 | Moves to Past on both profiles; `valid_to` = today                                  | Failure → toast with `result.error` |
| Delete Past row | Ended row, confirm                          | Row gone from both profiles; `deleted_at` set                                       | Cancel → nothing changes            |
| Picker          | Query "an"                                  | Deterministic full-text results, Contacts only, current contact excluded            | < 2 chars → no search               |
| Hidden source   | Row with `properties.source = 'gmail'`      | Listed, End and Delete work                                                         | —                                   |

</frozen-after-approval>

## Code Map

- `src/renderer/src/components/ContactDetail/tabs/ContactInfoTab.tsx` -- mount `<ContactRelationshipsCard contactId>` between `EntityInfoSection` (contact details) and `EntityMetadataCard` (~:180).
- `src/renderer/src/components/shared/EntityInfoSection.tsx` -- Card shell to copy. `components/Connections/ContactConnectionsSection.tsx` -- `ui/shadcn/collapsible` pattern for "Past".
- `src/renderer/src/components/tasks/RecordPicker.tsx` + `useRecordSearch(query, excludeIds)` -- deterministic `searchClient.fullText` (250 ms debounce, ≥2 chars, ≤6 results). Extract a contacts-only single-select picker; don't change RecordPicker's behaviour.
- `src/renderer/src/hooks/domain/useRecordChangeRefresh.ts` + `services/unifiedData/changeTouches.ts` -- refetch pattern on `kg:change` matching `entityIds`. Reuse it for the card hook.
- `contexts/ConfirmationModalContext.tsx` (`useConfirmationModal().confirm`; example `components/tasks/useConfirmTaskDelete.ts`) -- delete confirm. `hooks/app/useToast.ts` -- toasts.
- `src/shared/relations/personRelationTypes.ts` -- `PERSON_RELATION_TYPES`, `isPersonRelationType`, `personRelationLabelKey(type, side)` (:104).
- `src/electron/handlers/migrated/relationHandlers.ts:22` -- add `end` ({id}), `delete` ({id}) and `listForContact` ({contact_id}) handlers (factory ritual). Schemas go in `src/electron/validation/relationSchemas.ts` (uuid ids).
- `src/renderer/src/ipc/clients.ts:405` `kgRelationClient` (`createIPCClient('kg:relation')`) + `ipc/operations/relationOperations.ts` -- add `create`/`end`/`delete`/`listForContact` ops. Channels come from method names, so preload needs no change.
- `src/services/kg/RelationshipServiceFacade.ts` -- `endRelation` (:264) and `deleteRelation` (:232) already emit through `announceEndpoints` (:192). Add `listPersonRelationsForContact(contactId)`. The facade's `getRelation` pre-read filters `is_current`; delete of an ended row must still announce both endpoints.
- `src/services/kg/relationship/RelationshipCRUDService.ts` -- `deleteRelation` (:250) throws "not found" when `is_current !== 1` (:268). Relax it to `deleted_at IS NULL`. `endRelation` (:391) is unchanged.
- `src/repositories/relation/RelationQueryRepository.ts` -- add the both-direction read: person types, `deleted_at IS NULL`, both endpoints are undeleted Contacts, joined to the other contact's name.
- `src/services/kg/validation/personRelationRules.ts` (~:148) -- refusal message: add the Past guidance when the matched row is ended (main-process English, like `PERSON_RELATION_PHRASES`).
- IPC drift: `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` (~:182), `tests/unit/contracts/ipc/cases/graph.cases.ts`, `tests/unit/contracts/ipc/allowlist.ts`. The allowlist prefix `relation:` (`src/shared/ipcChannelAllowlist.ts:22`) already covers the new channels.

## Tasks & Acceptance

**Execution:**

- [x] `tests/unit/repositories/...RelationQueryRepository` (or the facade integration test) -- red first: matrix rows 1 and 7. Then implement the repository read and the facade `listPersonRelationsForContact`.
- [x] `RelationshipCRUDService.ts` + `tests/unit/services/kg/relationship/RelationshipServiceFacade.graphChange.test.ts` -- an ended row can be deleted, and both endpoints are announced (recording port).
- [x] `relationSchemas.ts`, `relationHandlers.ts`, `tests/unit/handlers/relationHandlers.test.ts` -- `end` (today's local date computed in main), `delete`, `listForContact`; Zod rejects non-uuid ids.
- [x] `relationOperations.ts`, `clients.ts`, IPC contract cases and snapshot -- typed client methods.
- [x] `src/renderer/src/components/ContactDetail/relationships/` -- `ContactRelationshipsCard`, `AddRelationshipDialog`, `ContactPicker`, `useContactRelationships` (kg:change refetch). Mount in `ContactInfoTab.tsx`.
- [x] `tests/unit/renderer/components/ContactDetail/ContactRelationshipsCard.test.tsx` -- matrix rows 1–6 at the UI level: wording per side, Past collapsed, duplicate message shown in the dialog, End without a confirm, Delete with a confirm, refetch on a matching `kg:change`.
- [x] `en.json` / `fr.json` -- `contacts.relationships.*` (title, empty "No relationships yet", add, past, end, delete, confirm, picker and type labels, dialog description, added/ended date).
- [x] `personRelationRules.ts` + `tests/unit/services/kg/validation/RelationshipValidator.test.ts` -- red first: an ended same-direction row gives the naming message plus the Past guidance; a current row's message is unchanged.

**Acceptance Criteria:**

- Given a relation added on A's profile, when B's profile is open in the same window session, then B's card shows it without reload, and the graph view has the edge (existing `kg:change` graph refresh, verified rather than assumed).
- Given keyboard only, when the user tabs through the card and the dialog, then Add, End, Delete, the picker and the type select are reachable and have accessible names.
- Given `npm run typecheck`, `npm run lint`, and the IPC contract and drift tests, when run, then they pass.

## Implementation Notes

- The both-direction read is `RelationQueryRepository.listPersonRelationsForContact` (two UNION ALL legs, one per endpoint column, instead of an OR across columns). Contact↔Contact is enforced by joining the other endpoint as an undeleted `Contact` and requiring the listed entity to be a `Contact`, which also drops the User→contact `knows` row. Covered through the facade in `tests/unit/services/kg/relationship/RelationshipServiceFacade.personRelations.test.ts` (real schema).
- `RelationshipCRUDService.deleteRelation` now accepts any row with `deleted_at IS NULL`. An ended row keeps its `valid_to`; a current row is still closed at the delete time. The facade reads the endpoints through `getUndeletedRelationEndpoints`, so deleting an ended row still announces both endpoints.
- (Superseded by iteration 1, see below.) The Past guidance is no longer built in main.
- `kg:relation:end` computes today's local date in main (`todayLocalIsoDate` in `relationHandlers.ts`).
- The search hook was extracted from `RecordPicker` to `hooks/domain/useRecordSearch.ts` with an `entityTypes` parameter. `RecordPicker` still searches Contacts and Companies, so its behaviour is unchanged. `ContactPicker` passes `['Contact']`.
- Graph refresh was checked in the code, not just assumed. `useGraphChangeRefresh` subscribes to `contact` changes and refetches `getGraphEdges`, which returns current rows of every visible type, person types included. A relation write announces both Contact endpoints, so the new edge appears and an ended or deleted one disappears.
- **Iteration 1 (review fixes):**
  - **Refusal worded in the app.** A duplicate refusal returns `code: 'DUPLICATE_RELATION'` with `details` = the stored relation `{from_entity_id, from_name, to_entity_id, to_name, relation_type, is_ended}`.
    - Path: the person rule's `ValidationResult.duplicate` → `RelationValidationHelper.findValidationRefusal` (now returns `{message, duplicate?}`) → `RelationshipCRUDService.createRelation`.
    - The IPC factory and preload already pass extra fields through. `createIPCClient` now camelCases `details` the same way it does `data`.
    - The dialog builds the sentence from `contacts.relationships.duplicate` / `duplicateEnded`, with the type from `relationTypes.*`.
    - The English `error`, which MCP receives, names the relation without the Past guidance. Other refusals still show `result.error`.
  - **Ended reverse rows also block.** The duplicate query's reverse/inverse leg now matches ended rows too, and `ORDER BY is_current DESC` lets a current blocking row win.
    - Risk: merge's `findExistingFact` still checks current rows only (`relationExists`). A merge whose target holds an ended reverse/inverse fact would now be refused by the validator and roll back. The same already held for an ended same-direction row under 95.1. The merge suites pass, but this case is not covered.
  - **End keeps the creator.** `endRelation` keeps `created_by` when no user is given.
  - **Translated End/Delete toasts.** End and Delete failures toast the translated `endError` / `deleteError`.
  - **Card copy.** `noCurrent` shows when only Past rows exist, and a Past row's delete uses `confirmDeletePastMessage`.
  - **Picker focus and names.** Focus moves to the type select after a pick, and to the search after Change. The `unnamed` fallback now also covers the Change label and an empty contact name.
  - **Self check.** The list read's self check also requires `is_current = 1`.
- **Iteration 2 (review fixes):**
  - **Merge (coordinator's change, kept).** `workflows/merge/mergeEndedPersonFact.ts`, wired into `MergeOperationsService.transferEntityRelations`, keeps an ended row that already holds the fact and drops the source edge instead of rolling the merge back. This closes the iteration 1 merge risk.
  - **Real-DB duplicate cases.** `person-relation-duplicate.integration.test.ts` now covers:
    - an ended symmetric reverse;
    - an ended inverse (`manages`, then `reports_to`);
    - a current reverse plus an ended same-direction row (the current row is reported).
  - **Add failures.** Only a valid duplicate refusal is worded from the service's data. Every other create failure shows the translated `saveError`.
  - **Refetch after a failed write.** A failed End or Delete refetches too.
  - **Focus after End or Delete.** A successful End or Delete moves focus to the card's Add button. Delete defers this until after the confirmation closes.
  - **Unnamed contacts.** `details.from_name` / `to_name` are `null` for a contact that has no name, and the dialog words them as `unnamed`. The English message keeps the id fallback.
  - **Shared constant.** `DUPLICATE_RELATION_CODE` now lives in `src/shared/relations/personRelationTypes.ts`.
  - **`details` type.** `ServiceResult.details` is typed `unknown` on both sides, because the IPC factory's `VALIDATION_ERROR` sends a `string[]` and the camelCase transform leaves it intact.
  - **Copy.** The French dialog description is now gender-neutral.
- Step-03 audit fix: the service prefixed every validator refusal with `Relationship validation failed:\n`, so the dialog would have shown that prefix (the UI test mocked the bare message). `RelationValidationHelper.findValidationRefusal` now returns the rule messages alone (they are written for people; MCP `link-contacts` gets the same text). A validator that could not run keeps its prefix. Pinned exactly in `tests/integration/person-relation-duplicate.integration.test.ts`, including the ended-row Past guidance end to end.

## Spec Change Log

- **Iteration 1 (review, intent_gap):** triggering finding: the duplicate refusal is English text built in main and shown as is in the dialog, so French users read English; MCP assistants also received the profile-only Past guidance (triage rows 3-4). Amended: frozen Boundaries gained Olivier's decision that the refusal is worded in the app from a structured refusal. Known-bad state avoided: an untranslated sentence in the fr UI, and assistant text that points to a screen it cannot use. KEEP: the repository read, the three channels, the card/dialog/picker/hook structure, the ended-row delete, the bare-message helper change and the exact-string integration pins (update their expected text to the new English wording). Code was not reverted: only the refusal path changes; everything else passed review.

## Review Triage Log

Iteration 0 — layers: blind-hunter, edge-case-hunter, verification-gap.

| #   | Finding                                                                                                                                                                       | Verdict | Route      | Evidence                                                                                                                                                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Reverse/inverse leg of the duplicate check matches only current rows, so an ended fact can be re-added from the other side (C→A `knows` ended, add A `knows` C) (blind, edge) | medium  | patch      | `findDuplicatePersonFact` reverse leg keeps `is_current = 1`; the decision says an ended relation is never reopened. Drop the filter on the reverse leg; add a test.         |
| 2   | `LIMIT 1` without `ORDER BY` can report the ended row while a current reverse row blocks (blind, edge)                                                                        | low     | patch      | Both legs can match at once; `ORDER BY is_current DESC` is a direct correction.                                                                                              |
| 3   | Refusal is English in the fr UI (blind)                                                                                                                                       | medium  | intent_gap | Frozen rules conflicted (show the validator's message vs every string translated). Resolved by Olivier: worded in the app.                                                   |
| 4   | MCP `link-contacts` now gets "listed under Past; delete it there" (blind)                                                                                                     | low     | intent_gap | Same root as 3; the decision drops the Past guidance from the service text.                                                                                                  |
| 5   | Failed End/Delete toasts raw `Relation <uuid> not found` (blind, edge)                                                                                                        | low     | patch      | `useRowActions` toasts `result.message`; stale rows reach it (another window ended it). End/Delete failures use the translated fallback; only create shows the refusal.      |
| 6   | End double-click sends a second end and toasts an error (blind, edge)                                                                                                         | low     | reject     | Needs pending-state tracking (a guard); a second click on a row that moves to Past on refetch is rare. With row 5 it shows the generic message.                              |
| 7   | "No relationships yet" shows above "Past (n)" (blind, edge)                                                                                                                   | low     | patch      | Condition checks `current` only; direct correction: show it when both groups are empty, else a "no current" line.                                                            |
| 8   | Delete confirm on a Past row says "end it instead" (blind)                                                                                                                    | low     | patch      | Past rows have no End; a Past-specific confirm message is a direct copy fix.                                                                                                 |
| 9   | Late save result after Cancel lands on the reopened dialog (blind, edge)                                                                                                      | low     | reject     | Needs a session guard; cancel-then-reopen within one IPC round-trip is unlikely.                                                                                             |
| 10  | Focus drops to `<body>` after picking a contact or pressing Change (blind)                                                                                                    | medium  | patch      | Unmounting the focused button inside the modal loses focus; keyboard-only AC. Focus the type select after a pick and the search input after Change.                          |
| 11  | End/Delete record no user id (blind)                                                                                                                                          | low     | reject     | `kg:relation:create` passes none either; single-user desktop app.                                                                                                            |
| 12  | `endRelation` overwrites `created_by` with null when no user is given (edge)                                                                                                  | medium  | patch      | `RelationDatabaseHelper.endRelation` sets `created_by = userId \|\| null`; the profile End now reaches it, erasing the creator. Keep the stored value when no user is given. |
| 13  | End/Delete accept any relation id, of any type (edge)                                                                                                                         | low     | reject     | The renderer is the app's own UI and passes only listed person rows; a type guard adds a branch for an unshown attacker.                                                     |
| 14  | Relaxed `deleteRelation` guard changes merge/tag/task callers (edge)                                                                                                          | false   | reject     | Those callers delete rows they just read; an ended one used to throw and roll the merge back. Accepting it removes a failure and creates none.                               |
| 15  | Pre-delete endpoint read ignores the request context (edge)                                                                                                                   | low     | reject     | Synchronous read on the same connection right before the write; no observed divergence.                                                                                      |
| 16  | Card keeps a row whose other contact was deleted elsewhere (edge)                                                                                                             | low     | reject     | Needs both profiles visible at once; navigating remounts and refetches.                                                                                                      |
| 17  | Empty `contactName` gives "how is related" (edge)                                                                                                                             | low     | patch      | Direct fallback to `contacts.relationships.unnamed`.                                                                                                                         |
| 18  | Picker "Change" aria-label interpolates an empty name (edge, verification-gap other)                                                                                          | low     | patch      | Direct fallback, as in the visible text.                                                                                                                                     |
| 19  | `useRecordSearch` with `[]` types searches `['']` (edge)                                                                                                                      | false   | reject     | No caller passes an empty list (Contact-only picker, RecordPicker both types).                                                                                               |
| 20  | Self check lacks `is_current = 1` while the other endpoint has it (blind)                                                                                                     | low     | patch      | Direct correction: same predicate on both endpoints.                                                                                                                         |
| 21  | Each write fetches the list twice (immediate refetch + kg:change) (blind)                                                                                                     | low     | reject     | One extra local read per user action.                                                                                                                                        |
| 22  | Card mount on `ContactInfoTab` has no test (verification-gap)                                                                                                                 | medium  | patch      | Both tab tests mock clients without `kgRelationClient`; deleting the mount fails nothing. Add a tab-level assertion.                                                         |
| 23  | Failed Delete has no test (verification-gap)                                                                                                                                  | low     | patch      | Only End has a failure test; add the Delete twin.                                                                                                                            |
| 24  | Handler's local date only checked via the helper (verification-gap)                                                                                                           | medium  | defer      | Needs TZ pinning plus fake time; the helper is correct → DW-1327.                                                                                                            |
| 25  | Missing tests: loadError, delete of a current row writes `valid_to`, Change flow, Past order (blind)                                                                          | low     | reject     | Change flow is covered by row 10's test; the rest are direct paths already exercised by neighbouring tests.                                                                  |
| 26  | Tracker vs spec status mismatch; Code Map lists unchanged files (blind)                                                                                                       | false   | reject     | Step-05 syncs the tracker; `clients.ts` needed no change (`createIPCClient` derives the methods).                                                                            |
| 27  | `end` returns `ServiceResult<unknown>`; `CreatedRelation.relationType` is `string` (blind)                                                                                    | low     | reject     | No caller reads the data.                                                                                                                                                    |

Iteration 1 — layers: blind-hunter, edge-case-hunter, verification-gap. Before this pass, step-04 also patched merge: `holdsEndedPersonFact` (`mergeEndedPersonFact.ts`) keeps a survivor's ended row holding the fact and drops the source edge, because the widened duplicate rule otherwise refused the transfer and rolled the merge back (reproduced on real SQLite in `merge-person-relation-reverse.integration.test.ts`).

| #   | Finding                                                                                                                                   | Verdict     | Route  | Evidence                                                                                                                                                                                            |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 28  | The ended reverse/inverse refusal is only tested through a mock that re-implements the SQL (verification-gap)                             | medium      | patch  | `makePeopleDb().all` ignores the SQL text; no real-DB test stores an ended reverse row. Add integration cases, including current-wins ordering.                                                     |
| 29  | Non-duplicate create failures show `result.error` (English or raw SQLite text) in the fr UI (blind, edge)                                 | medium      | patch  | Validator-could-not-run and UNIQUE-race texts reach the dialog; showing translated `saveError` is a direct correction.                                                                              |
| 30  | Focus falls to `<body>` after End/Delete; no announcement (blind)                                                                         | medium      | patch  | The focused button unmounts (row moves to collapsed Past or disappears). Focus moves to Add; the live-region part is rejected as low (the list change is visible, the focus move gives context).    |
| 31  | An unnamed contact appears as its UUID in the duplicate sentence (blind)                                                                  | low         | patch  | `personDisplayName` falls back to the id; send null and use `unnamed`, a direct correction.                                                                                                         |
| 32  | `details?: Record<string, unknown>` misdescribes the factory's `string[]` validation details (blind)                                      | low         | patch  | `ipcHandlerFactory.ts` returns `details: validationDetails`; type as `unknown`.                                                                                                                     |
| 33  | `DUPLICATE_RELATION_CODE` declared in main and renderer (blind)                                                                           | low         | patch  | Two copies linked by a comment; move to `src/shared/relations/personRelationTypes.ts`. Duplicate interface shapes (snake vs camel) are rejected: they mirror the two naming sides by design (AD-5). |
| 34  | Stale comments: integration "shows this string as is", `create` JSDoc, `RelationDatabaseHelper` softDelete note (blind, verification-gap) | low         | patch  | Direct text corrections.                                                                                                                                                                            |
| 35  | Spec text contradicts the shipped code (Past guidance in main; merge risk listed as open) (blind)                                         | low         | reject | The fix is editing this build's spec; the Implementation Notes record the superseding changes.                                                                                                      |
| 36  | A failed End/Delete never refetches (edge)                                                                                                | low         | patch  | One-line refetch on failure.                                                                                                                                                                        |
| 37  | fr `dialogDescription` "avec lui" assumes a masculine contact (blind)                                                                     | low         | patch  | Direct copy fix.                                                                                                                                                                                    |
| 38  | End/Delete focus aside, End double-click / late save after Cancel / other contact deleted / any relation id / Past order (blind, edge)    | low         | reject | carried rows 6, 9, 16, 13, 25: same location and claim, code unchanged.                                                                                                                             |
| 39  | Card misses a rename of the other contact (blind)                                                                                         | low         | reject | Needs both profiles visible; navigation remounts and refetches.                                                                                                                                     |
| 40  | Local date-only `valid_to` can precede a UTC `created_at` west of UTC in the evening (blind)                                              | low         | reject | Only point-in-time reads would mis-read it and none reads person relations; a clamp adds a guard.                                                                                                   |
| 41  | `properties` holding JSON `null` throws in `contactDisplayName` (edge)                                                                    | low         | reject | No writer stores a non-object; the fix is a guard.                                                                                                                                                  |
| 42  | `rowToRelation` turns a date-only `valid_to` into UTC midnight on the returned Relation (edge)                                            | low         | reject | The card reads `listForContact` strings; no consumer of the returned Relation shows the date.                                                                                                       |
| 43  | Merge drops the duplicate's ENDED person relations (edge)                                                                                 | medium      | defer  | Pre-existing: `transferEntityRelations` reads current rows only, before this story too → DW-1328.                                                                                                   |
| 44  | Automated person-relation creators now refused on an ended reverse fact (edge)                                                            | maybe-false | reject | Only `link-contacts` (reports the refusal) and the profile create person types; if true it would be low.                                                                                            |
| 45  | MCP callers get no Past guidance (edge)                                                                                                   | false       | reject | Olivier's decision: assistants have no Past group.                                                                                                                                                  |

## Verification

**Commands:**

- `npm run typecheck && npm run lint` -- exit 0
- `npx vitest run tests/unit/handlers/relationHandlers.test.ts tests/unit/services/kg/relationship tests/unit/renderer/components/ContactDetail tests/unit/contracts tests/unit/architecture` -- all pass
- `npm run test:integration -- relation` -- pass (socket suites outside the sandbox)
