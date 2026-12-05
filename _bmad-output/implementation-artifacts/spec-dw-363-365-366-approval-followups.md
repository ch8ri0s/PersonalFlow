---
title: 'Lot AA: entity events after commit; redaction reaches relations, observations and owned emails/phones; provenance replaced on recompute (DW-363, 365, 366)'
type: 'bugfix'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'b6e07960b523eefc4f4491f871282e5eb42ee5a6'
context:
  - '{project-root}/src/services/kg/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** three follow-ups from Lots X and Y.

- **DW-365:** `EntityServiceFacade` fires its in-process entity events (`created` / `updated` / `deleted`, through `entityEventEmitter.emitAsync`) as soon as the write returns, not after the surrounding transaction commits. When a transaction rolls back, a subscriber still acts on a row that never landed. Examples: an approval's best-effort step (DW-336), a whole approval, or any `TransactionManager` transaction. Concretely, `EntityEmbeddingService` queues an entity that no longer exists.
- **DW-366:** DW-335 redaction (`AISuggestionAuditRepository.redactContact`) misses some audit rows for a deleted contact:
  - rows of an approval that changed the contact's relations or observations, or its owned Email/Phone entities, but not the contact row itself. Their `entity_id` is the relation, observation or Email/Phone id, and their `before_json` holds the contact's data;
  - the suggestions behind those rows, which are not linked to the contact, so their payloads stay.
- **DW-363:** the provenance writers upsert `entity_field_provenance` one field at a time and never delete. A row written while a since-tombstoned record won a field keeps naming that source until a later write happens to cover the field.

**Approach:**

- **DW-365:** entity events follow the same commit semantics as graph changes.
  - Generalise the graph-change scope (`graphChangeScope.ts`) so a scope can also buffer an after-commit callback, e.g. `deferToCommit(fn)`: buffered when a scope is open, run at once when none is. The callback is handed up on a nested commit and dropped on discard, exactly like graph-change deliveries.
  - The facade's `emitAsync` calls go through it.
  - Outside any scope, behaviour is unchanged.
- **DW-366:** `redactContact`, and the startup sweep's "still to redact" finder, also cover:
  - audit rows whose `before_json` row names the contact: as `entity_id`, as `from_entity_id` / `to_entity_id` of a relation row, or as the entity of an observation row. Read the real `before_json` shapes from the 77.6 writers;
  - audit rows of the contact's owned Email/Phone entities, found through its `has_email` / `has_phone` relations, current or not;
  - every suggestion behind those rows, treated as linked: `original_payload` cleared on its audit rows, and `ai_suggestions.payload` replaced by the redacted marker.

  Same transaction, same idempotence, same trail columns kept, same merge skip as DW-335.

- **DW-363:** add `FieldProvenanceRepository.replaceForEntity(entityId, rows)`, which deletes then inserts in one transaction. Every writer that recomputes an entity's whole provenance set uses it. Writers that only touch some fields keep upserting. Audit every writer and list which is which in Implementation Notes.
- **Ledger:** close DW-363, DW-365 and DW-366. New DW ids go above the highest id on `dev` and in open PRs (DW-369 or higher).

## Boundaries & Constraints

**Always:**

- **Tests (real SQLite where data is involved):**
  - DW-365:
    - inside a scope that rolls back, a `created` subscriber is never called; inside one that commits, it is called once, after commit;
    - a nested scope that discards drops only its own events;
    - outside a scope, the event fires as before;
    - an approval whose best-effort step rolls back leaves no embedding queued for the rolled-back entity.
  - DW-366, end to end:
    - an approval updates a contact's `works_at` relation and its Email entity. After the contact is deleted, those audit rows' `before_json` and `original_payload` are cleared, and their suggestion's payload is redacted;
    - another contact's rows are untouched;
    - the sweep finds and redacts these rows;
    - a second run changes nothing.
  - DW-363: a recompute after the winning source record is tombstoned leaves no provenance row naming that source, for a field no live record covers. A partial writer still updates only its fields.
- **Merge sweep:** the existing graph-change, approval, dedup and redaction suites pass unchanged, except where an expectation encodes the before-commit firing. List each such case with its reason.

**Never:**

- Do not change graph-change delivery semantics, the audit table columns, or what DW-335 already redacts.
- Do not hard-delete entities, suggestions or audit rows. (DW-363 deletes provenance rows only as part of a full replace.)

</frozen-after-approval>

## Code Map

- `src/services/kg/graphChange/graphChangeScope.ts`: `bufferInCurrentScope`, `openGraphChangeScope` (scope state, nested commit/discard). Also see `withAfterCommitDelivery.ts`.
- `src/services/kg/EntityServiceFacade.ts`: `emitAsync` at :206 (created), :333 (updated), :392 (deleted), :458 (updated).
- Scope openers: `TransactionManager.ts:120`, `:250`; `SuggestionWorkflowService.ts:114`; `bestEffortStep.ts:168`.
- `src/services/kg/EntityEmbeddingService.ts:278` (`created` subscriber), and the other `onEntityEvent` consumers: `PluginContextFactory.ts:105`, the DW-335 redaction subscriber.
- `src/repositories/aiSuggestion/AISuggestionAuditRepository.ts` (`redactContact`, the sweep finder) and the 77.6 `before_json` writers (suggestion appliers, the snapshot repository).
- `src/repositories/FieldProvenanceRepository.ts` (`upsertBatch`). Writers: `mergeProvenanceHelpers.ts`, `manualEditSourceRecordTap.ts`, `ContactWorkflowFacade.ts` (`recordFieldProvenance`), plus any others found by grep.

## Tasks & Acceptance

**Execution:**

- [x] DW-365: after-commit callback in the scope; facade events through it; tests
- [x] DW-366: widened redaction and sweep finder; end-to-end tests
- [x] DW-363: `replaceForEntity` for full-recompute writers; writer audit; tests
- [x] Ledger: close DW-363, DW-365 and DW-366 (`status: done 2026-11-29` + `resolution:`)

**Acceptance Criteria:**

- **Rollback:** given an approval whose email step rolls back, no `created` subscriber sees that email entity.
- **Redaction:** given a deleted contact whose `works_at` and Email entity were changed by an approval, no audit row or suggestion still holds their prior values or payload.
- **Provenance:** given a recompute after the winning record is tombstoned, no provenance row names the tombstoned source.

## Verification

**Commands:**

- `npm run typecheck`, `npm run lint`, `npm run check:circular`, `npm run check:repo-coverage` -- expected: clean
- `npx vitest run tests/unit/services/kg tests/unit/repositories tests/unit/electron tests/unit/plugins tests/unit/architecture` -- expected: all pass
- `npx vitest run --project node-db tests/integration` -- expected: all pass

## Implementation Notes

**DW-365 (entity events after commit).**

- `graphChangeScope.ts`: the scope's buffer is one queue of after-commit work. `bufferInCurrentScope` queues a graph-change delivery; the new `deferToCommit(fn, label)` (exported from `graphChange/index.ts`) queues a callback when a scope is open and runs it at once otherwise. Commit and discard are unchanged: nested commit hands the queue up, the outermost commit runs it in order, discard drops it. `runSafely` logs a synchronous throw or a rejected promise (`After-commit callback failed`), like `deliverSafely`, because the scope commits inside the transaction runner's `try` and a throw there would roll back a committed transaction.
- `EntityServiceFacade`: the four `emitAsync` calls (create, update, delete, restore) go through a private `emitAfterCommit`. `announce()` is untouched. `EntityBatchService`'s own `created` emits go through `deferToCommit` too (its private emitter has no production subscriber; done for consistency).
- Subscribers checked: `EntityEmbeddingService` (`created`/`updated`), the plugin fan-out in `PluginContextFactory` (its listeners are `AppleWriteBackTap`, whose writes already ran after an `await`, and the mac_contacts consent watch, which debounces and re-reads), and the DW-335 redaction subscriber (now runs after the outer COMMIT, as its own transaction). None needs before-commit firing. `ConsentService`'s header listed "rolled-back Consent creates still emit events" as an accepted residual; that is fixed, and the header now says so.
- Tests: `tests/unit/services/kg/graphChange/deferToCommit.test.ts` (no scope, async and sync transactions, nested commit held, nested discard, ordering with graph changes, throwing and rejecting callbacks); `tests/unit/services/kg/EntityServiceFacade.entityEventsAfterCommit.test.ts` (real SQLite: rollback never delivers `created`/`updated`/`deleted`; commit delivers once, after COMMIT, with the row visible; a nested discarding scope drops only its own event; outside a scope unchanged; a throwing subscriber keeps the write); a new case in `tests/integration/kg/suggestion-approval-best-effort-steps.test.ts` (an approval whose `has_email` step rolls back: no `created` subscriber and no embedding queue sees the Email, while the committed Contact and Company are queued; fails with the facade change reverted).

**DW-366 (redaction reaches relations, observations, owned Email/Phone).**

- 77.6 `before_json` shape (read from `SuggestionWorkflowService.executeApproval`, `diffSnapshots`, `SuggestionApprovalSnapshotRepository`): `{ table, row }` with `row` from `SELECT *`. A relation row carries `from_entity_id` / `to_entity_id`, an observation row `entity_id`, an entity row `id` (= the audit row's `entity_id`). A changed Email entity row holds the address, not the contact id, so only the `has_email` path reaches it. `has_email` / `has_phone` point from the contact.
- `AISuggestionAuditRepository.ts`: a module-level `linkedAuditRows(op, value)` returning `{ sql, params }` (`contact_id, audit_id, suggestion_id`; branches: `entity_id`, `json_each(before_json, '$.row')` keys `from_entity_id` / `to_entity_id` / `entity_id`, `has_email` / `has_phone` relations of any `is_current`). Malformed JSON reads as `{}` (CASE + `json_valid`), since SQLite JSON functions raise. `redactContact` (one transaction) reads the linked rows first, then clears `before_json` + `original_payload` on them, `original_payload` on every audit row of their suggestions, and the suggestions' payloads, by id lists bound through `json_each(?)`. DW-335's own-row and linked-suggestion behaviour is a subset, unchanged. `findUnredactedDeletedContactIds` uses the same fragment with `>` (the cursor), and applies the deleted-Contact check, the "still to redact" conditions, the merge skip, the ordering and the limit to the linked contact id, so a second run finds nothing.
- Tests: `tests/unit/repositories/aiSuggestion/AISuggestionAuditRepository.test.ts` (relation, observation and non-current `has_email` rows redacted with both suggestions; another contact untouched; idempotent; malformed JSON does not throw; finder finds a contact reachable only through DW-366 paths and nothing after redaction; merge skip); `tests/integration/kg/audit-redaction-on-contact-delete.test.ts` (an employment-change approval whose engine updates only the contact's `works_at` and its Email entity; no audit row names the contact; the delete subscriber and the sweep clear the rows and the payload, another contact is untouched, a second sweep changes nothing; both fail with the repository change reverted). The seed holds `Date` still: a relation write stamps both endpoints' `updated_at`, so otherwise the contact row shows up as changed whenever the millisecond ticks, and the old DW-335 path would link the suggestion by chance.
- Efficiency: branch 2 reads every audit row with a `before_json`; no index reaches a value inside it and the audit columns may not change. In `=` mode an `instr(before_json, id)` prefilter skips the JSON parse of rows whose text lacks the id (a UUID is stored verbatim). Measured in a scratch benchmark (better-sqlite3, in memory, ~500-byte `before_json`): 4,000 rows: 1.2 ms per `redactContact` read, 8 ms per finder page of 100; 20,000 rows: 6 ms and 47 ms (14 ms per read before the prefilter). The finder pages by contact id and runs once at startup.
- Behaviour to note (DW-370, a question for the owner): an Email/Phone entity that another, live contact also owns is treated as the deleted contact's, so that live contact's suggestions behind the entity's rows are redacted too. This is the literal spec reading.
- Follow-up DW-369: `entity_created` rows of relations the approval created have no `before_json` and are not linked by these paths.

**DW-363 (provenance replaced on recompute).** `FieldProvenanceRepository.replaceForEntity` deletes the entity's rows and inserts the new set inside `db.withTransaction` (a SAVEPOINT within the merge transaction).

Writer audit (`grep -rn entity_field_provenance src`: the only SQL is in the repository; callers of `upsertBatch`):

| Writer                                                          | Input                                                                    | Kind           | Now                                                                              |
| --------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------- | -------------------------------------------------------------------------------- |
| `mergeProvenanceHelpers.tryWriteProvenanceFromSurvivorship`     | every live record + every pin (`computeGoldenView`)                      | full recompute | `replaceForEntity` (already returns early when there are no records and no pins) |
| `mergeProvenanceHelpers.writeProvenanceFromGoldenRecordBuilder` | every merged candidate entity                                            | full recompute | `replaceForEntity`                                                               |
| `manualEditSourceRecordTap.writeFieldProvenance`                | every live record + every pin, `existingProperties` = the manual payload | full recompute | `replaceForEntity`; skipped when there are no live records and no pins           |
| `ContactWorkflowFacade.recordFieldProvenance` (create)          | every live record + every pin                                            | full recompute | `replaceForEntity`; same skip                                                    |

No partial writer exists. `upsertBatch` stays (and is pinned by a repository test) for one. The skip matters: with no records and no pins, survivorship short-circuits to `provenance: []`, meaning "nothing computed", and a replace would wipe the set. Note for the manual-edit tap: its `existingProperties` is the manual record's payload, so a field backed only by the entity's properties (no live record) loses an older `GoldenRecordBuilder` row on the next edit. That is the intended DW-363 behaviour.

- Tests: `tests/unit/repositories/FieldProvenanceRepository.test.ts` (replace drops uncovered fields and keeps other entities, empty set clears, rollback restores the rows when an insert fails, a partial `upsertBatch` touches only its fields); `tests/unit/services/kg/workflows/fieldProvenanceFullRecompute.test.ts` (real SQLite and real repositories: after the winning Apple record is tombstoned, the manual-edit tap and the merge writer leave no row naming `apple_contacts`; with nothing to weigh the set is left alone).

**Changed existing test expectations and fixtures (each with its reason).**

- `tests/unit/handlers/entityHandlers.test.ts` (provenance-on-write block): the mock repo and the assertions use `replaceForEntity` instead of `upsertBatch`, because the manual-edit tap is a full recompute (DW-363). Same assertions otherwise.
- `tests/unit/services/kg/workflows/EntityMergeServiceProvenance.test.ts`, `EntityMergeService.test.ts`, `EntityMergeService.aggregationRuleTap.test.ts`: the mock `fieldProvenanceRepo` exposes `replaceForEntity`, and the provenance assertions (one call, rows per field, error propagation) read it instead of `upsertBatch`, because both merge writers replace now (DW-363). The real-repository seeding with `upsertBatch` is unchanged.
- `tests/unit/repositories/aiSuggestion/AISuggestionAuditRepository.test.ts` and `AISuggestionRepositoryFacade.graphChange.test.ts`: the narrow fixture schema gains a `relations` table, because `redactContact` now reads `has_email` / `has_phone` (DW-366). No assertion changed.
- Merge harnesses `tests/integration/kg/helpers/kg-test-setup.ts`, `deduplication-merge.integration.test.ts`, `merge-field-selection.integration.test.ts`, `deduplication/dedup-suggestions-conflicts.integration.test.ts`, `contact/DuplicateDetectionMerge.e2e.test.ts`, `kg/gapDisposition.test.ts`: they handed `FieldProvenanceRepository` a raw better-sqlite3 handle cast to `IDatabaseAccess`, which has no `withTransaction`; every merge then failed in `replaceForEntity`. They now wrap it with the new `tests/helpers/rawDatabaseAccess.ts` (`prepare`, `exec`, `withTransaction` via better-sqlite3's `transaction()`, which nests as a SAVEPOINT). Production passes `MainDatabaseService`. No assertion changed.
- No graph-change, approval, dedup or redaction expectation encoded the before-commit firing; none changed for DW-365.

**Deviations.** `EntityBatchService` also routes its `created` events through `deferToCommit` (not named in the spec; no production subscriber). The `ConsentService` header residual was corrected (broken window).

## Spec Change Log

## Review Triage Log
