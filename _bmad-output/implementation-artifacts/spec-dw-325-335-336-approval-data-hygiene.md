---
title: 'Lot Y: no suggestions for deleted contacts; audit copies redacted on delete; approval link steps all-or-nothing (DW-325, 335, 336)'
type: 'bugfix'
created: '2026-11-27'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: '4dc012e2599e4f1085597e6f99b5a1066bc610ca'
context:
  - '{project-root}/src/services/kg/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** three data-hygiene gaps.

- **DW-325:** the persisted duplicate scan scores the contacts it read at the start.
  - A contact deleted while the scan runs is still stored as a `pending` row in `duplicate_suggestions`. Deletes are soft, so the foreign keys still resolve.
  - `getDuplicateSuggestions` does not filter on `is_current`, so the row is shown.
- **DW-335:** `ai_suggestion_audit` keeps `original_payload` (the whole suggestion payload) and `before_json` (the prior row of anything an approval changed) for a contact after the user deletes it. Only deleting the suggestion itself removes them (CASCADE). The user chose: redact these copies when the contact is deleted.
- **DW-336:** approving a contact suggestion runs two best-effort steps inside the approval transaction:
  - `linkEmail` creates an Email entity, then the `has_email` relation;
  - `linkCompany` creates a Company if none matched, then the `works_at` relation.

  If the relation fails, whether it throws or returns `success: false`, the try/catch only logs and the approval commits. That leaves an unlinked Email or Company entity, recorded in the audit as `entity_created`.

**Approach:**

- **DW-325:**
  - `storeDuplicateSuggestions` skips any pair where either contact is no longer current (one batched `is_current` check before the upserts).
  - `getDuplicateSuggestions` returns only rows whose two contacts are both current (a join or `EXISTS` on `entities.is_current = 1`).
  - Existing stale rows are hidden, not deleted.
- **DW-335 (renegotiated 2026-11-27 after review, see Spec Change Log):**
  - **What gets cleared** for a deleted Contact, in one transaction, keeping `action`, `user_id`, `entity_id`, `suggestion_id` and `created_at` as the audit trail:
    - `before_json` and `original_payload` on every audit row whose `entity_id` is the contact;
    - for every suggestion linked to the contact (an audit row of that suggestion has the contact as `entity_id`; this covers the approval that created it through its `entity_created` row), `original_payload` on all that suggestion's audit rows (this includes the `approved` row, whose `entity_id` is NULL);
    - the suggestion's own `ai_suggestions.payload`, replaced by a minimal redacted marker that keeps the row readable by every existing reader (decide the marker shape from the readers, e.g. `{"redacted": true}`).
  - **When it runs:**
    - on Contact delete, via a `'deleted'` subscriber on the entity facade (`onEntityEvent`), skipped when the delete is part of a merge;
    - at startup, through a sweep over Contacts that are no longer current and still have un-redacted rows. The sweep also covers contacts deleted before this ships, and deletes whose subscriber failed or never ran (crash, quit).
    - Both are best-effort: a failure is logged and never fails the delete or the startup.
  - **Restore:** a contact restored after delete does not get this data back. The user accepted this trade-off.
  - **Performance:** add an index on `ai_suggestion_audit(entity_id)` in a forward migration (an index, not a column change).
- **DW-336:** each best-effort step (`linkEmail`, `linkCompany`) runs in its own nested transaction (a SAVEPOINT, via the approval's `IDatabaseAccess` nested `beginTransaction`). It commits only if the entity it created and its relation both succeed. Otherwise:
  - the savepoint rolls back;
  - the step's rows are removed from `outcome.touched` and `outcome.result`;
  - its graph-change announcements are not emitted;
  - a warning is logged.

  The approval itself still succeeds, as today.

- **Ledger:** close DW-325, DW-335 and DW-336. New DW ids go above the highest id on `dev` and in the open PRs (DW-365 or higher).

## Boundaries & Constraints

**Always:**

- **Tests (real SQLite):**
  - DW-325: a pair whose contact is soft-deleted before the store is not written. A pre-existing pending row with a deleted contact is not returned by `getDuplicateSuggestions`, whatever the status filter.
  - DW-335, end to end:
    - a contact suggestion is approved through the real approval service, then the created contact is deleted through `EntityServiceFacade.deleteEntity`. No audit row of that suggestion keeps a non-null `original_payload`; the contact's `before_json` values are cleared; `ai_suggestions.payload` holds the redacted marker; the trail columns are kept;
    - audit rows and suggestions of other contacts are untouched;
    - a merge does not redact;
    - a redaction that throws leaves the delete successful;
    - the startup sweep redacts a contact deleted with the subscriber absent, and a second run changes nothing.
  - DW-336:
    - when the relation write throws, and when it returns `success: false`, the approval succeeds with no Email/Company entity left behind, and the audit has no `entity_created` row for it;
    - a matched company (no entity created) whose relation fails leaves no rows;
    - the happy path is unchanged.
- **Nesting:** the savepoint must nest correctly inside the approval transaction. Check how `beginTransaction` nests on the `IDatabaseAccess` used by approvals; the depth counter must be balanced on every exit path.

**Never:**

- Do not change the approval's own transaction or graph-change scope semantics for the main applier, nor the audit table's columns.
- Do not hard-delete suggestions, audit rows or entities.
- Do not redact on merge (the loser's data lives on in the survivor).

</frozen-after-approval>

## Code Map

- `src/services/kg/workflows/DuplicateScanService.ts`: `storeDuplicateSuggestions` :452, `getDuplicateSuggestions` :484, and the two store call sites (:161, :564).
- `src/repositories/aiSuggestion/AISuggestionAuditRepository.ts`: insert :47–79, reads :122. Add `redactForEntity`. Facade: `AISuggestionRepositoryFacade.ts`.
- `src/services/kg/EntityServiceFacade.ts`: `deleteEntity` :369 (post-commit `'deleted'` emit), `onEntityEvent` :125. Existing consumer: `EntityEmbeddingService.ts:278` (find where it is wired, and mirror that).
- `src/services/kg/workflows/suggestionApproval/suggestionAppliers.ts`: `linkEmail` :88, `linkCompany` :130, `createEntity` helper, `ApplierContext` :35 (it may need the db handle for the savepoint).
- `src/services/kg/workflows/suggestionApproval/SuggestionWorkflowService.ts`: approval transaction :113 (`beginTransaction` / `commitTransaction` / `rollbackTransaction`, `openGraphChangeScope`).
- `src/main/db/MainDatabaseService.ts` :420–470 and `src/main/db/helpers/nestedTransactions.ts`: nested savepoint semantics.
- `src/database/migrations/20260210000000-add-ai-suggestions-tables.ts`, `20261125000000-widen-suggestion-kinds-and-audit-before-json.ts`: audit schema (read only).

## Tasks & Acceptance

**Execution:**

- [x] DW-325: store skips non-current pairs; the read filters non-current; tests
- [x] DW-335: `redactForEntity` and the Contact `'deleted'` subscriber, wired in every process; tests
- [x] DW-336: savepoint per best-effort step; rollback cleans `touched`/`result`/announcements; tests
- [x] Ledger: close DW-325, DW-335, DW-336 (`status: done 2026-11-27` + `resolution:`)

**Acceptance Criteria:**

- **Deleted contacts:** given a contact deleted between the scan's read and its write, no pending suggestion names it, and no listed suggestion names a non-current contact.
- **Redaction:** given a Contact with approval audit rows, after delete those rows have NULL `original_payload`/`before_json` and keep `action`/`user_id`/`entity_id`/`created_at`.
- **No orphans:** given an approval whose `has_email` or `works_at` write fails, the approval succeeds and no Email/Company entity from that step exists.

## Verification

**Commands:**

- `npm run typecheck`, `npm run lint` -- expected: clean
- `npx vitest run tests/unit/services/kg tests/unit/repositories tests/unit/electron` -- expected: all pass
- `npx vitest run --project node-db tests/integration` (at least the suggestion, approval, dedup and entity suites) -- expected: all pass

## Implementation Notes

**DW-325.** `DuplicateScanService.storeDuplicateSuggestions` reads the current ids of every contact the batch names in one query (`selectCurrentEntityIds`, chunked at 500 ids under SQLite's parameter limit) and drops pairs naming a non-current contact before the upserts. Both store call sites (`runFullScan`, `checkSingleContact`) go through it. `getDuplicateSuggestions` adds two `EXISTS (… is_current = 1)` clauses, and the status filter becomes `AND ds.status = ?`. Stale rows stay in the table. The unit db mock (`tests/helpers/duplicateScanDbMock.ts`) answers the new query and takes an optional "deleted during scan" list.

**DW-335 (first version, superseded by "After review" below).**

- `AISuggestionAuditRepository.redactForEntity(entityId)` nulls `original_payload`/`before_json` on that entity's audit rows and returns the number of rows it changed. The facade forwards it as `redactAuditForEntity`.
- The subscriber is `registerAuditRedactionOnContactDelete(entityService, redactor)` in `src/services/kg/workflows/suggestionApproval/auditRedactionOnContactDelete.ts`. It handles Contact deletes only, wraps the redaction in a try/catch and logs a warning on failure. The facade emits `'deleted'` fire-and-forget after the soft-delete, so the delete result is already returned.
- **Wiring:** `src/core/composition/adapters/ElectronAdapter.ts` right after `suggestionRepository` is built, and `src/mcp/headlessInit.ts` right after `aiSuggestionRepository`, inside `!readOnly` (redaction writes, AD-2). No other process builds the facade with the suggestion repositories. The agent-surface data-layer allowlist is unchanged: headlessInit imports a service module.
- **Merge (Never: redact on merge).** `deleteMergedDuplicates` retires each duplicate through `entityService.deleteEntity`, which fires `'deleted'` too. `deleteEntity` therefore gained an optional `options?: DeleteEntityOptions` (`{ cause?: 'merge' }`), added to the facade, `EntityService.types` and `EntityMergeService.types`. The facade puts it on the event as `metadata.cause`, only when present. Merge passes it through a small `retireDuplicate` helper, and the subscriber skips `cause === 'merge'`.

**DW-336.**

- `ApplierContext` gained `db?: IDatabaseAccess`, which `SuggestionWorkflowService.executeApproval` passes in. `runBestEffortStep` in `suggestionAppliers.ts` owns the savepoint and the announcements. Preconditions (no relationship service, no email) return before anything is opened.
- **Savepoint:** `ctx.db.beginTransaction()` nests as a SAVEPOINT on `MainDatabaseService` (`NestedTransactionStack`, one depth counter shared with the entity and relationship services).
- **Announcements:** `openGraphChangeScope()` is opened inside the approval's `changeScope.run`, so its parent is the approval scope. The scope already supports nesting: commit hands the buffer to the parent and discard drops only its own. No new mechanism was needed.
- **Step contract:** the step writes into a draft outcome and returns `true` only when its entity and its relation both succeeded.
  - On success: RELEASE, then `scope.commit()`, then the draft is merged into `outcome.result`/`outcome.touched`.
  - On `false`, a throw, or a RELEASE that throws: `scope.discard()`, then ROLLBACK TO the savepoint, then a warning. The approval goes on.
- **Depth balance:** after BEGIN, each path closes the savepoint exactly once. A savepoint rollback that itself throws is rethrown, so the approval's own catch rolls the whole transaction back.
- **Audit:** on a real database, `entity_created` audit rows come from the rowid watermark, so rolled-back rows are not audited. The applier's own claims, the fallback, never contain them.
- `linkCompany` behaves as before when there is nothing to create: a matched company skips the create, and a failed Company create now returns `false` (rolled back, warned) instead of the old silent `return`. No precondition on `company_name` is needed: `extractCompanyInfo` returns null without one.
- **Production db handles nest.** All three `SuggestionApprovalService` construction sites receive the one `MainDatabaseService` (`CoreServiceRegistry` → `infrastructure.db`), which is also the connection the entity and relationship services write through:
  - `suggestionHandlers.ts` and `ChatHandlerRuntime.ts`, via `legacyBridge` `services.db`;
  - `gmailDataHandlers.ts`, via the plugin context `db` from `integration-services.ts`.

**Harness change.** `tests/integration/kg/helpers/kg-test-setup.ts` used plain `BEGIN`/`COMMIT`/`ROLLBACK`, so a nested `beginTransaction` threw where production nests. It now keeps one level stack, like `NestedTransactionStack`: the outermost level is a real transaction and the inner levels are savepoints. The approval suites (`suggestion-approval-relationships`/`-e2e`/`-before-values`) depend on it.

**Tests added.**

- `tests/integration/kg/suggestion-approval-best-effort-steps.test.ts`: has_email and works_at, each failing by throwing and by returning `success: false`; a matched company whose relation fails; the happy path. Checks entities, relations, the audit, port deliveries and `db.inTransaction === false`. Four cases fail on the old applier.
- `tests/unit/services/kg/workflows/suggestionApproval/suggestionAppliers.bestEffortStep.test.ts`: begin/commit/rollback order on every exit path, a RELEASE that throws, a rollback that throws, and no savepoint when there is nothing to link.
- `tests/integration/kg/audit-redaction-on-contact-delete.test.ts`: redacts and keeps the trail; other entities are untouched; merge does not redact (fails without the skip); non-Contact deletes are ignored; a throwing redactor still leaves the delete successful.
- `tests/integration/kg/duplicate-scan-deleted-contacts.test.ts`: a contact deleted mid-scan; stale rows hidden for every status filter. Three cases fail on the old service.
- Added cases in `AISuggestionAuditRepository.test.ts` (repo coverage gate), `DuplicateScanService.persist.test.ts`, and the wiring in `headlessInit.test.ts` and `ElectronAdapter.test.ts`.
- Updated assertions: `EntityMergeService.test.ts` (the delete is called with `cause: 'merge'`) and `suggestion-approval-relationships.test.ts` (no Email/Company is left after a failed step).

**Follow-ups.** DW-365: the facade's in-process `'created'` event, and so the embedding queue, still fires for a rolled-back entity. DW-366: audit rows of the contact's relations and observations are not redacted.

**After review:**

- **A, DW-335 redo.**
  - `AISuggestionRepository.redactContact` replaces `redactForEntity`. In one transaction it clears: the contact's own audit rows; `original_payload` on all rows of every suggestion linked through an `entity_id = contact` audit row (this reaches the `approved` row, written with `entity_id` NULL); and `ai_suggestions.payload`, set to `{"redacted":true}`. Readers checked: the mapper, `json_extract` filters, SuggestionCard fallbacks and proposeContact's email match.
  - A startup sweep (`runContactSuggestionRedactionSweep`) is wired in `startStartupBackfills`. It is idempotent, paged by id cursor (so a failing id is not retried forever) and yields between pages. It skips merged-away duplicates via `merge_history`. It is not wired headless: the app is the long-lived writer and covers deletes made there.
  - Migration `20261127000000-add-suggestion-audit-entity-index`.
  - Tests now approve through the real service and then delete. The handler is kept but not removed: neither process has a teardown (documented at both wiring sites). The headless `if` blocks are braced.
- **B, DW-336.** The step code moved to `bestEffortStep.ts`. The approval fails cleanly in three cases:
  - SQLite ended the whole transaction (B7);
  - the savepoint stack moved under the step (B9): depth checked through the new optional `IDatabaseAccess.getTransactionDepth`;
  - `ROLLBACK TO` throws (B6): the whole transaction is rolled back raw, so the outer rollback resets the stack. Proven on `MainDatabaseService` in `bestEffortStep.mainDatabaseService.test.ts`.
  - With no db (B8), steps keep the pre-DW-336 behaviour and say so in the warning. The steps now write into the draft progressively.
- **C, DW-325.**
  - The returned suggestions are filtered too, so `persist: false` callers never get a deleted contact (`duplicateScan/keepCurrentPairs.ts`).
  - Each row is stored by a guarded `INSERT … SELECT … WHERE EXISTS(current)` upsert.
  - The mock matches the currency query by its parts.
- **D, harness.** `withTransaction` nests. `rollback` resets when SQLite is out of the transaction. The marker is a Symbol. `commitTransaction`/`rollbackTransaction`/`getTransactionDepth` are on the shared harness, and the per-test patches are gone. The merge test uses a typed `EntityMergeOptions`.

## Spec Change Log

- 2026-11-27, DW-335 renegotiated with the user after review. The first version matched audit rows only by `entity_id`, so it never reached the `approved` row (written with `entity_id` NULL), left `ai_suggestions.payload` intact and had no retry or backfill. The user chose "redo it properly": match through the suggestion, clear the suggestion payload, add a startup sweep, and accept that a restored contact does not get this data back. An `entity_id` index is allowed (it is not a column change).

## Review Triage Log

| #   | Finding                                                                             | Verdict | Evidence                                                                                                                   | Route                                                                                              |
| --- | ----------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1   | Redaction never clears `original_payload` in production                             | high    | `applyReview` writes the `approved` row with `entity_id` NULL; tests hand-seeded `entity_id`                               | bad_spec: intent renegotiated with the user; patch (match through the suggestion, end-to-end test) |
| 2   | `ai_suggestions.payload` keeps the same copy                                        | medium  | Not touched by the first version                                                                                           | patch (redacted marker, per the renegotiated intent)                                               |
| 3   | Redaction cannot be undone while contact delete can                                 | medium  | `contact:bulkRestore`, `kg:entity:restore`                                                                                 | user decision: accepted (restored contacts lose this data)                                         |
| 4   | No retry or backfill; fire-and-forget after the delete                              | medium  | `void emitAsync('deleted')`; no sweep                                                                                      | patch (startup sweep)                                                                              |
| 5   | Full-table UPDATE per delete                                                        | low     | No index on `entity_id`                                                                                                    | patch (forward migration, index)                                                                   |
| 6   | A failed savepoint rollback leaves the outer transaction open                       | high    | `NestedTransactionStack` lowers depth only after the SQL succeeds                                                          | patch (restore the stack; real-SQLite test)                                                        |
| 7   | A step error that aborts the whole SQLite transaction continues in autocommit       | medium  | `inTransaction` false after the abort                                                                                      | patch (guard and rethrow)                                                                          |
| 8   | No db handle: no savepoint, but the step logs a rollback and drops the announcement | medium  | `ApplierContext.db` optional                                                                                               | patch (require db, or keep the old behaviour truthfully)                                           |
| 9   | Another async chain's savepoint could be released or rolled back                    | low     | Shared LIFO stack across awaits                                                                                            | patch (depth check)                                                                                |
| 10  | `runFullScan` still returns pairs naming a contact deleted mid-scan                 | medium  | `persist: false` (agent tool) gets them                                                                                    | patch                                                                                              |
| 11  | Store-time check and upserts are not atomic                                         | low     | Separate statements                                                                                                        | patch                                                                                              |
| 12  | Harness only half nests (`withTransaction`, empty-stack rollback, sentinel)         | low     | `kg-test-setup.ts`                                                                                                         | patch                                                                                              |
| 13  | Harness lacks the `IDatabaseAccess` method names                                    | low     | Per-test patch                                                                                                             | patch                                                                                              |
| 14  | Subscriber never removed; brace-less multi-line `if`                                | low     | `ElectronAdapter`, `headlessInit`                                                                                          | patch                                                                                              |
| 15  | Scan DB mock tied to one exact SQL string                                           | low     | Unmatched query falls through to `[]`                                                                                      | patch                                                                                              |
| 16  | Owned Email/Phone audit rows keep values                                            | low     | Not linked to the contact id                                                                                               | defer (DW-366, widened)                                                                            |
| 17  | `deleteEntity` inside an outer transaction that rolls back still redacts            | low     | No production caller deletes a Contact inside an outer transaction; the event is emitted after `entityCRUD.delete` returns | reject (no reachable caller; noted)                                                                |
