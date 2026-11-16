---
title: 'Story 80.2 — Entity and relationship writes announce themselves'
final_revision: 87e49ca75333cb26eabb9797023f59d236a663ae
type: 'feature'
created: '2026-11-15'
status: 'done'
baseline_revision: '384fba813c7182731c4b8ced95fe9ecbfb5d9500'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/planning-artifacts/epics/epic-80-every-change-shows-up-live.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-80-context.md'
  - '{project-root}/src/services/CLAUDE.md'
warnings: ['oversized']
deferred: []
---

<intent-contract>

## Intent

**Problem:** Contact, company, tag and relationship writes refresh the open app only because six IPC handlers call `broadcastKgChange` after the service returns. Any write that reaches the entity or relationship facade without those handlers (imports, sync, agents, a test harness) leaves live views stale, and 13 direct calls keep the AD-28 ratchet high.

**Approach:** Inject the `GraphChangePort` (Story 80.1) into `EntityServiceFacade` and `RelationshipServiceFacade` through the composition root; their write methods emit `{ entity_type, operation, entity_ids }` after the write succeeds, so the transaction scope delivers after COMMIT and drops on ROLLBACK. Delete the 13 handler-level calls and lower the ratchet baseline 37 → 24. Contact workflow, bulk contact operations, tagging and bulk import all write through these two facades, so they inherit emission without their own port.

## Boundaries & Constraints

**Always:**

- Emit only after the underlying write succeeded, synchronously inside the method's own `await` chain (never from a `void` promise — an emission that lands after the scope committed is lost).
- Payload is ids and types only; `entity_type` is the stored PascalCase type (the Electron adapter lowercases).
- Operations: create/createWithDuplicateCheck → `created`; update and markVerified → `updated` with the entity's real type; soft-delete → `deleted` with the type read before the delete; restore (both restore methods) → `created` (today's renderer contract for a restored row).
- A relation write (create, update, end, soft-delete) emits `updated` for each endpoint entity, grouped by that endpoint's type — never a `relation` cache key nobody listens to. Endpoints that no longer resolve (already soft-deleted) are skipped.
- Deliberate type policy: system/config entity types (`Setting`, `Preference`, `Consent`, `Integration`, `SyncState`, `SyncConfig`, `AuditLog`, `Session`) are not announced — no renderer listens to them and settings/audit writes would otherwise broadcast on every save. Every other type is announced. Pinned by a test.
- The port defaults to `NOOP_GRAPH_CHANGE_PORT`, so MCP, CLI, scripts and tests that build facades without it still work.
- Services keep importing no `electron`; port imports in constructors are type-only where possible.

**Never:**

- Route kg:change through `EntityEventEmitter` / `RelationshipEventEmitter` or reuse their pre-commit timing.
- Touch 80.3's files (mergeHandlers, suggestionHandlers, chatHandlers, chatHandlerHelpers, intelligenceHandlers, emailTagWorkflowHandlers, linkedinTabHandlers, integration-services, contactSyncWiring, src/plugins/**) or their baseline entries; their transient double announcement is tolerated (adapter coalesces per tick, renderer debounces).
- Change the ratchet script, `kgChangeBroadcast.ts`, `ElectronGraphChangePort.ts`, renderer code, `EntityAuditWriter.ts`.
- Add emission to unused `RelationshipHelperService` convenience methods (no production caller) or batch methods (not in this story's AC).

## I/O & Edge-Case Matrix

| Scenario                  | Input / State                     | Expected Output / Behavior                           | Error Handling            |
| ------------------------- | --------------------------------- | ---------------------------------------------------- | ------------------------- |
| Create outside tx         | `createEntity('Contact', …)`      | port gets `{Contact, created, [id]}` same tick       | failure → nothing emitted |
| Write inside tx, commit   | facade write in `withTransaction` | emitted once after COMMIT                            | —                         |
| Write inside tx, rollback | facade write then throw           | nothing emitted                                      | error propagates          |
| Delete                    | `deleteEntity(id)` on a Company   | `{Company, deleted, [id]}` (type read before delete) | not found → nothing       |
| Restore                   | `restoreEntity(id, at)`           | `{Contact, created, [id]}`                           | failure → nothing         |
| markVerified              | Company id                        | `{Company, updated, [id]}`                           | not found → nothing       |
| Relation create           | Contact → Tag `tagged_with`       | `{Contact, updated, [c]}` and `{Tag, updated, [t]}`  | failure → nothing         |
| System type               | `createEntity('Setting', …)`      | nothing emitted                                      | —                         |

</intent-contract>

## Code Map

- `src/services/kg/graphChange/` -- 80.1 port, `NOOP_GRAPH_CHANGE_PORT`, `createRecordingGraphChangePort`, `withAfterCommitDelivery`; add `entityGraphChange.ts` (silent-type policy + `emitEntityChanges(port, operation, entities)` grouping by type) and export it from `index.ts`.
- `src/services/kg/EntityServiceFacade.ts` -- `EntityServiceFacadeOptions` gains `graphChangePort?`; emission in `createEntity` (:119), `createEntityWithDuplicateCheck` (:198), `updateEntity` (:229, type from `result.data`), `markVerified` (:310, read type after stamping), `deleteEntity` (:327, reuses the existing pre-delete snapshot), `restoreEntity` / `restoreSoftDeletedEntityById` (:362/:380, `emitRestoreAsUpdate` becomes awaited so the port emission stays in the scope; the in-domain `updated` event keeps firing).
- `src/services/kg/RelationshipServiceFacade.ts` -- constructor gains `options: { graphChangePort? } = {}`; emission in `createRelation`, `updateRelation`, `endRelation` (endpoints from the returned relation) and `deleteRelation` (endpoints from a `getRelation` pre-read).
- `src/services/kg/relationship/RelationshipCRUDService.ts` -- add `getEntityTypes(ids): Map<id,type>` over its existing `entityRepo.batchGetByIds` (current rows only).
- `src/electron/initialization/core-services.ts:34` -- `initializeCoreKgServices` gains a 4th `options: { graphChangePort? } = {}`, passes it to both facades.
- `src/core/composition/CoreServiceRegistry.ts:264` -- `initKGCore` passes `{ graphChangePort: infra.graphChangePort }` (already the after-commit-wrapped Electron port in Electron, NOOP elsewhere).
- Handlers losing their calls: `src/electron/handlers/migrated/entityHandlers.ts` (create, markVerified, update, delete — delete's `getEntity?.()` pre-read goes too), `contact/contactCRUDHandlers.ts` (3), `contact/contactBulkOperationsHandlers.ts` (3), `contact/contactTagHandlers.ts` (1), `company/companyTaggingHandlers.ts` (1), `bulkImport/executionHandlers.ts` (1).
- Write paths that inherit emission (read-only evidence): `ContactCreationWorkflow` / `ContactUpdateWorkflow` (facade create/update inside `withTransaction`; IPC always sends `contact_data` ≥ `{}` so `updateEntity` always runs), `TagNormalizationService` (facade update + relation create/delete), `BulkImportEngine` (facade create/update), `GenericRelationCrud` / `ContactRelationsOrchestrator` / `CompanyRelationManager` (relation facade).
- `scripts/graph-change-ratchet-baseline.json` -- remove the six entries, total 24, keep `_comment`.
- `tests/helpers/facade-factory.ts` -- `createEntityServiceFacade` / `createRelationshipServiceFacade` accept an optional port.

## Tasks & Acceptance

**Execution:**

- `src/services/kg/graphChange/entityGraphChange.ts` (+ `index.ts`) -- silent-type set and `emitEntityChanges` -- one policy for both facades.
- `src/services/kg/EntityServiceFacade.ts` -- port option + emissions per the Always list -- AC1.
- `src/services/kg/relationship/RelationshipCRUDService.ts`, `src/services/kg/RelationshipServiceFacade.ts` -- endpoint-type resolution + emissions -- AC1.
- `src/electron/initialization/core-services.ts`, `src/core/composition/CoreServiceRegistry.ts` -- thread the port -- AC3.
- Six handler files -- delete the 13 `broadcastKgChange` calls, the imports, and the delete pre-read -- AC1.
- `scripts/graph-change-ratchet-baseline.json` -- 37 → 24 -- AC1.
- `tests/unit/services/kg/EntityServiceFacade.graphChange.test.ts` (new, real SQLite like the existing facade test) -- per-method recording-port assertions, rollback-in-`withTransaction` test per method, system-type policy test, failure-emits-nothing tests -- AC2.
- `tests/unit/services/kg/relationship/RelationshipServiceFacade.graphChange.test.ts` (new) -- create/update/end/delete endpoint emissions + rollback + missing-endpoint skip -- AC2.
- `tests/integration/graph-change-entity-writes.test.ts` (new, node-db) -- a facade write with no handler reaches `broadcastKgChange` through `createAppGraphChangePort`; contact workflow create/update, tag normalization and bulk import emit the types the renderer listens to; a rolled-back workflow emits nothing -- AC3/AC4.
- Rewrite handler tests (`entityHandlers`, `contactTagHandlers`, `contactBulkOperationsHandlers`, `bulkImport/executionHandlers`, `company/companyTaggingHandlers`, `observation-audit-trail`, `error-scenarios`) -- replace broadcast assertions with "handler no longer broadcasts" plus the service-level proofs above; `CoreServiceRegistry.test.ts` asserts the port reaches `initializeCoreKgServices`.

**Acceptance Criteria:**

- Given the entity/relationship facade write methods, bulk contact operations, tagging and bulk import, when each commits, then its service emits through the port and the six handlers contain no `broadcastKgChange`, and `npm run check:graph-change-ratchet` passes with total 24.
- Given each migrated write method, when its unit test runs with the recording port, then it asserts `entity_type`, `operation` and ids, and a rollback test asserts nothing was emitted.
- Given a facade write made in main without IPC, when it commits, then `broadcastKgChange` receives a lowercase `kg:change` with no handler involved.
- Given the renderer listeners (contact/company/tag/entity types), when the migrated paths write, then they receive the same entity types and `created`/`updated`/`deleted` operations as before, and the related integration tests pass.

## Spec Change Log

## Review Triage Log

### 2026-11-15 — Review pass

No subagent tool was available in this workflow run (the orchestrator authorized inline execution), so the four review layers (blind hunter, edge-case hunter, verification gap, intent alignment) were run inline by the implementing session against the diff from `baseline_revision`. That is weaker than independent reviewers; a human or `/code-review` pass on the PR is recommended.

- verdicts: 9 findings — high 0, medium 0, low 4, false 5, maybe-false 0 (plus 1 intent-alignment note)
- findings:
  - `[false]` `[reject]` blind: `updateEntity` announces nothing when the update succeeds without `data` — `EntityUpdateService.update` runs inside `safeExecute`, which returns the updated entity as `data` on every success path.
  - `[low]` `[reject]` edge: `markVerified` announces nothing if the post-stamp `getEntity` read fails although the stamp landed — a read of a row written microseconds earlier on the same connection; no everyday path, and the fix would add a fallback branch.
  - `[false]` `[reject]` edge: a `void` restore emission could land after the surrounding transaction committed and be lost — `emitRestore` is awaited inside `restoreEntity` / `restoreSoftDeletedEntityById`; rollback tests for both pass.
  - `[false]` `[reject]` edge: `deleteRelation` pre-read could throw and abort the delete — `RelationshipCRUDService.getRelation` returns a `ServiceResult` via `withRetryAndContext`; a missing relation yields `data: null` and the delete then fails as before (unit test "emits nothing when the relation does not exist").
  - `[low]` `[reject]` edge: each relation write now does one extra `SELECT *` on its two endpoints (embedding BLOB included) to resolve types — two primary-key reads per write, negligible next to the write's own validation reads; a lighter repository method would add public surface plus a repository test.
  - `[false]` `[reject]` deletion check: removing `entityHandlers`' `getEntity?.()` pre-read loses the 401 error-code behaviour pinned by `error-scenarios.test.ts` — the handler now returns `deleteEntity`'s result untouched; `tests/unit/handlers/error-scenarios.test.ts` passes.
  - `[false]` `[reject]` deletion check: `bulk-import:execute` used to refresh `merged` rows, now dropped — `BulkImportEngine` writes merges through `entityService.updateEntity` (BulkImportEngine.ts:243), which announces `updated`.
  - `[low]` `[reject]` verification gap: the `kg:workflow:*` handler tests do not assert the absence of a handler broadcast — the ratchet (`check:graph-change-ratchet`, total 24) fails CI if a direct call comes back, and the workflow emission itself is asserted in `tests/integration/graph-change-entity-writes.test.ts`.
  - `[low]` `[reject]` verification gap: the operation for bulk-import rows that were updated changed from `created` to `updated` — renderer listeners only distinguish `deleted` from the rest (`useGapReview.recompute.ts:178`, `useProfileGaps.ts:435`); the list caches invalidate per type.
  - `[note]` intent alignment: the diff implements the reading "facade-level emission, handlers delegate" with the deliberate system-type silence; AC4's e2e half was not run (Playwright needs a built app) — recorded as residual risk below, not a code finding.

## Design Notes

Emission placement: the Electron port is `withAfterCommitDelivery(createElectronGraphChangePort())`, so outside a scope it schedules a flush on `setImmediate`. Handler code that ran between the service call and the old broadcast (observation write, manual-edit source-record tap) is synchronous, so it still completes before the renderer is told. Inside `withTransaction` (contact workflow, bulk import batches) the scope holds every facade emission until COMMIT.

Restore keeps operation `created` because that is what `contact:bulkRestore` broadcast and what list views treat as "row reappeared"; `kg:entity:restore` gains an emission it never had.

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npm run check:graph-change-ratchet` -- expected: pass, total 24
- `npx vitest run tests/unit/services/kg tests/unit/handlers tests/unit/electron tests/unit/core tests/unit/architecture` -- expected: pass
- `npm run test:integration` -- expected: pass (or only pre-existing failures, verified red on origin/dev)
- `npm run check:circular` and `npm run check:repo-coverage` -- expected: pass

## Auto Run Result

Status: done (implementation, inline review, verification). Branch `feature/80-2-entity-relation-writes-emit`.

**Summary.** `EntityServiceFacade` and `RelationshipServiceFacade` take the `GraphChangePort` (options bag, default no-op) and announce each successful write inside their own await chain, so the `TransactionManager` scope delivers after COMMIT and drops on ROLLBACK. Entity: create / createWithDuplicateCheck → `created`, update / markVerified → `updated` (real type), soft-delete → `deleted` (type from the pre-delete snapshot), both restores → `created`. Relation create / update / end / soft-delete → `updated` on each endpoint, grouped by endpoint type. System/config types (`Setting`, `Preference`, `Consent`, `Integration`, `SyncState`, `SyncConfig`, `AuditLog`, `Session`) are deliberately silent (pinned by a test). `CoreServiceRegistry.initKGCore` passes `infra.graphChangePort` into `initializeCoreKgServices`. The 13 handler calls are gone; ratchet 37 → 24.

**Files changed.**

- `src/services/kg/graphChange/entityGraphChange.ts` (+ `index.ts`) — silent-type policy and per-type grouping helper.
- `src/services/kg/EntityServiceFacade.ts` — port option and emissions; restore emission awaited.
- `src/services/kg/RelationshipServiceFacade.ts` — port option and endpoint emissions.
- `src/services/kg/relationship/RelationshipCRUDService.ts` — `getEntityTypes(ids)`.
- `src/electron/initialization/core-services.ts`, `src/core/composition/CoreServiceRegistry.ts` — port threading.
- `src/electron/handlers/migrated/{entityHandlers,contact/contactCRUDHandlers,contact/contactBulkOperationsHandlers,contact/contactTagHandlers,company/companyTaggingHandlers,bulkImport/executionHandlers}.ts` — direct broadcasts (and the delete pre-read) removed.
- `scripts/graph-change-ratchet-baseline.json` — six entries removed, total 24.
- Tests: new `EntityServiceFacade.graphChange`, `RelationshipServiceFacade.graphChange`, `core-services.graphChange` (unit) and `graph-change-entity-writes` (integration); rewritten handler tests; `CoreServiceRegistry.test.ts`; helpers `facade-factory.ts`, `kg-core-schema.ts`, `kg-test-setup.ts`.

**Review.** 9 findings, 0 patches, 0 deferred, 9 rejected (5 false, 4 low) — reasons in the triage log. Review layers ran inline (no subagent tool). `followup_review_recommended: false` (no patched entries).

**Verification.**

- `npm run typecheck` — pass. `npm run lint` — pass (0 errors, 0 warnings after one fix).
- `npm run check:graph-change-ratchet` — pass, 24. `npm run check:circular` — no cycles. `npm run check:repo-coverage` — pass.
- Unit (`node` project, services/handlers/electron/core/architecture/mcp/plugins): 10686 passed; 8 failures all environmental and unrelated — `dependency-cve-floor` (installed versions in the shared parent `node_modules`) and `OfflineQueueService` (`better-sqlite3-multiple-ciphers` built for NODE_MODULE_VERSION 146, Node needs 147).
- `npm run test:integration`: 2176 passed; 16 failures in `database-encryption-persistence` and `vector/ensure-vec-entities-table`, same native-module ABI mismatch, unrelated to this change. All `tests/integration/kg/**`, `graph-change-entity-writes` and `observation-audit-trail` pass.
- Diff coverage vs origin/dev (subset lcov): 98.2% of changed executable lines.

**Residual risks.**

- e2e (Playwright) not run; renderer listeners verified only through the payload contract (`webContents.send('kg:change', …)` in `core-services.graphChange.test.ts`).
- 80.3's unmigrated handlers (merge, suggestions, chat, LinkedIn tab, email-tag, integration sync) now double-announce until 80.3 removes their calls; the adapter coalesces per tick.
- Relation writes cost one extra two-row entity read to resolve endpoint types.
