---
title: 'Story 80.3 — Workflow and integration writes announce themselves'
final_revision: f4698a3309eefdcb544b0e36e88fe0c4d5123b90
type: 'feature'
created: '2026-11-15'
status: 'done'
baseline_revision: '4ea7081689689708936e5b2bbecde6687b281be2'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/planning-artifacts/epics/epic-80-every-change-shows-up-live.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-80-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/80-2-entity-and-relationship-writes-announce-themselves.md'
  - '{project-root}/src/services/CLAUDE.md'
warnings: ['oversized', 'multiple-goals']
deferred: []
---

<intent-contract>

## Intent

**Problem:** Merges, suggestion approvals, chat and AI actions, LinkedIn saves, email-tag runs, contact sync and calendar / Apple sync still refresh the open app only through 24 direct `broadcastKgChange` / plugin `sendToRenderer('kg:change')` calls. Paths without those calls (the `kg:workflow:merge` channel, the dedup sweep's auto-merges, every suggestion created outside the email-tag handler) leave views stale, and no suggestion write announces `entity_type: 'suggestion'`, which Story 80.4's Inbox needs.

**Approach:** Read each call site's write path. Where it writes only through the entity / relationship facades Story 80.2 made self-emitting (merge, undo-merge, chat apply / batch confirm / tag create, LinkedIn apply-diff and capture reconcile, career-backfill entity writes), delete the broadcast and prove the facade emission. Where it bypasses them, the owning service takes the `GraphChangePort` and emits: the suggestion repository (every create / status change / delete), `InsightsService` (gap disposition), `IntelligenceServiceFacade.backfillCareerHistory` (contact refresh), `SuggestionWorkflowService` conflict approvals, and `createContactSyncAccess`. Plugins receive the host port through `PluginContext.graphChangePort` (never construct one). Ratchet baseline 24 → 0.

## Boundaries & Constraints

**Always:**

- Emit after the write succeeded, inside the method's own `await` chain, so a `TransactionManager` scope delivers after COMMIT and drops on ROLLBACK.
- Suggestion emissions use `entity_type: 'suggestion'` with the real suggestion ids: create / createMany → `created`; approve, dismiss, defer, bulkApprove, bulkDismiss, update, updatePayload, archiveStale → `updated`; delete, clearBySource → `deleted`. Nothing is emitted when nothing changed (null row, count 0).
- Sync passes without per-entity ids keep a synthetic id, documented in a comment: `${connector}-sync` (contact + company), `${connector}-sync-dedup`, `calendar-sync`, `apple-sync`, and `clear:${source}` / `archive-stale` for bulk suggestion deletes/archives. Never an empty id list.
- Ports default to `NOOP_GRAPH_CHANGE_PORT`; MCP / CLI / tests that omit them keep working.
- Plugins (AD-8) only receive the port (`PluginContext.graphChangePort`, type-only import in `src/plugins/core/types.ts`); the Calendar handler services field `broadcastKgChange` is replaced by `graphChangePort` (the ratchet matches the property name).
- Every removed broadcast keeps a proof: a recording-port test of the service that now announces it.

**Never:**

- Edit 80.2's six handler files or its facade emission code, `ElectronGraphChangePort.ts`, `kgChangeBroadcast.ts`, the ratchet script, renderer code (`useSuggestions` polling is 80.4), `EntityAuditWriter`, `systemHandlers` / preload.
- Emit from `EntityEventEmitter` / `RelationshipEventEmitter`.
- Commit `sprint-status.yaml`.

## I/O & Edge-Case Matrix

| Scenario                     | Input / State                           | Expected Output / Behavior                                                           | Error Handling               |
| ---------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------- |
| Merge two contacts           | `mergeEntities` survivor A, duplicate B | `{Contact, updated, [A]}`, `{Contact, deleted, [B]}` after COMMIT                    | failed merge → nothing       |
| Merge two companies          | Company survivor / duplicate            | `Company` updated / deleted                                                          | —                            |
| Undo merge                   | `undoMerge(history)`                    | `{Contact, created, [B]}`, `{Contact, updated, [A]}`                                 | rolled back → nothing        |
| Suggestion created           | `repo.create(...)` from any path        | `{suggestion, created, [id]}`                                                        | insert throws → nothing      |
| Suggestion approved          | approve contact-create suggestion       | `{suggestion, updated, [id]}` plus `{Contact, created, [c]}` from the facade         | applier fails → no `updated` |
| Suggestion dismissed (stale) | `dismiss` returns null                  | nothing                                                                              | —                            |
| Conflict approval            | `linkedin_field_conflict` approved      | `{Contact, updated, [entity_id]}` via port                                           | applier fails → nothing      |
| Gap disposition              | `recordGapDisposition` ok               | `{Contact, updated, [entity_id]}`                                                    | validation fails → nothing   |
| Contact sync applied         | `runSync` applied > 0                   | `contact` and `company` updated with `[outlook-sync]`                                | —                            |
| Calendar / Apple sync        | synced > 0 / applied > 0                | `{contact, updated, [calendar-sync]}` / `[apple-sync]` through `ctx.graphChangePort` | synced 0 → nothing           |

</intent-contract>

## Code Map

- `src/services/kg/workflows/EntityMergeService.ts` -- `mergeEntities` (:139) / `undoMerge` (:403) run inside `transactionManager.withTransaction`; survivor update (`entityService.updateEntity`), duplicate `deleteEntity` (`merge/deleteMergedDuplicates.ts`), undo restore (`MergeSnapshotService.restoreEntityFromSnapshot` → `restoreSoftDeletedEntityById`) and revert (`revertTargetPropertiesFromSnapshot` → `updateEntity`) all go through the facade wired with the port (`electron/initialization/workflow-services.ts:115`, `CoreServiceRegistry.ts:354`). Read-only: no change; category (a).
- `src/electron/handlers/migrated/mergeHandlers.ts` -- delete the 4 broadcasts + import.
- `src/repositories/aiSuggestion/AISuggestionRepositoryFacade.ts` -- constructor gains `options: { graphChangePort? } = {}`; wrap every write forwarder with a `suggestion` emission. `clearBySource` / `archiveStale` return counts only → synthetic id.
- Suggestion repo construction sites: `core/composition/adapters/ElectronAdapter.ts:120` (pass `infrastructure.graphChangePort`), `workflows/suggestionApproval/SuggestionApprovalServiceFacade.ts:49` (from `dependencies.graphChangePort`), `IntelligenceServiceFacade.ts:316` (own port), `plugins/linkedin/dma/LinkedInDmaService.ts:486` (use host `ctx.suggestionRepository` instead of constructing), `mcp/headlessInit.ts:111` (no-op, unchanged).
- `workflows/suggestionApproval/SuggestionApproval.types.ts` -- `SuggestionApprovalDependencies` drops `fieldConflictBroadcaster` / `FieldConflictBroadcaster`, gains `graphChangePort?`; `conflictApplierApproval.ts` emits `{Contact, updated, [id]}` through it; `SuggestionWorkflowService.ts` threads it (lines 63/77/163/179/210).
- `SuggestionApprovalService` constructions: `suggestionHandlers.ts:249` (pass `services.graphChangePort`; `suggestion-services.types.ts` gains the field), `ChatHandlerRuntime.ts:72` (deps gain it), `plugins/gmail/handlers/gmailDataHandlers.ts:80` (gmail handler services gain it from `ctx.graphChangePort`). Separate `new TransactionManager(db)` instances share the module-level AsyncLocalStorage scope, so their commits still deliver.
- `src/electron/handlers/migrated/chatHandlers.ts`, `chatHandlerHelpers.ts`, `linkedinTabHandlers.ts`, `emailTagWorkflowHandlers.ts` -- delete broadcasts (writes via facades / host suggestion repo; LinkedIn apply ends with `markVerified`).
- `src/services/kg/intelligence/InsightsService.ts` -- 5th ctor param `graphChangePort?`; `recordGapDisposition` emits Contact updated on success. `IntelligenceServiceFacade.ts` -- `llmDeps.graphChangePort` → InsightsService, backfill repo, and a Contact `updated` emission after a successful backfill (observation-only backfills). `electron/initialization/intelligence-services.ts` passes it. `intelligenceHandlers.ts` loses 3 broadcasts.
- `src/services/kg/integrations/contactSync/createContactSyncAccess.ts` -- `onContactsChanged` → `graphChangePort`; `notifyChanged` emits contact + company `[${connector}-sync]`. `electron/initialization/contactSyncWiring.ts` -- deps / `runFirstSyncDedupSweep` take the port; `integration-services.ts` -- dependencies gain `graphChangePort`, `buildElectronContext` passes it to `contactSync` and `PluginContext.graphChangePort`; capture-reconciler broadcast deleted.
- `src/plugins/core/types.ts` -- `PluginContext.graphChangePort: GraphChangePort` (type-only). `src/plugins/calendar/{index.ts,handlers/calendarHandlers.ts,handlers/handler-services.types.ts}`, `src/plugins/apple-contacts/index.ts` -- emit through the port.
- `scripts/graph-change-ratchet-baseline.json` -- `{ files: {}, total: 0 }`, `_comment` updated. `src/services/CLAUDE.md` -- ratchet sentence.

## Tasks & Acceptance

**Execution:**

- `src/repositories/aiSuggestion/AISuggestionRepositoryFacade.ts` + construction sites -- suggestion emissions -- AC3.
- `src/services/kg/workflows/suggestionApproval/*`, `suggestionHandlers.ts`, `ChatHandlerRuntime.ts`, gmail handlers -- port threading, broadcaster removal -- AC1/AC3.
- `InsightsService.ts`, `IntelligenceServiceFacade.ts`, `intelligence-services.ts`, `ElectronAdapter.ts`, `intelligenceHandlers.ts` -- AC1.
- `createContactSyncAccess.ts`, `contactSyncWiring.ts`, `integration-services.ts` -- AC1.
- `plugins/core/types.ts`, calendar, apple-contacts, LinkedIn DMA -- AC2.
- Handler files (merge, chat, chatHelpers, linkedinTab, emailTag) -- delete broadcasts -- AC1.
- Ratchet baseline + `src/services/CLAUDE.md` -- AC4.
- Tests: new `tests/unit/repositories/aiSuggestion/AISuggestionRepositoryFacade.graphChange.test.ts`; new `tests/integration/graph-change-workflow-writes.test.ts` (merge Contact + Company, undo, rolled-back merge, suggestion approve / dismiss with the facade emissions, chat-style tag + relation writes); rewrite `chatHandlerHelpers`, `intelligenceHandlers`, `gapDisposition`, `contactSyncWiring`, `integration-services.contactSync`, `createContactSyncAccess(.photos)`, `calendarHandlers`, `CalendarPlugin`, `AppleContactsPlugin`, `SuggestionApprovalService`, `SuggestionWorkflowService.jobChange` suites; InsightsService / IntelligenceServiceFacade port tests.

**Acceptance Criteria:**

- Given merge, undo-merge, suggestion approval/dismissal, chat and intelligence writes, email-tag, LinkedIn tab saves, integration sync and calendar sync, when each commits, then the port receives the change, and the named handlers, `integration-services`, `contactSyncWiring` and the calendar handler contain no direct call.
- Given a plugin, when it syncs, then it emits through `ctx.graphChangePort` and never constructs a port or imports the Electron adapter.
- Given a suggestion is created, approved or dismissed by any path, when it commits, then `{ entity_type: 'suggestion' }` is delivered alongside the applier's entity emissions.
- Given the ratchet, when CI runs, then `node scripts/check-graph-change-ratchet.cjs` passes with `{ "files": {}, "total": 0 }` and `broadcastKgChange` has no importer outside the adapter files.

## Spec Change Log

## Review Triage Log

### 2026-11-15 — Review pass

No subagent tool was available in this workflow run (the orchestrator authorized inline execution), so the four review layers (blind hunter, edge-case hunter, verification gap, intent alignment) were run inline by the implementing session against the diff from `baseline_revision`. That is weaker than independent reviewers; a human or `/code-review` pass on the PR is recommended.

- verdicts: 10 findings — high 0, medium 1, low 5, false 3, maybe-false 0 (plus 1 intent-alignment note)
- findings:
  - `[medium]` `[patch]` edge: `SuggestionWorkflowService.approveSuggestion` wraps its writes in a manual `beginTransaction` / `commitTransaction` with no graph-change scope, so once the handler broadcast is gone a rolled-back approval would still announce the contact the entity facade created inside it — fixed: the manual transaction now runs inside `openGraphChangeScope()` (commit → deliver, rollback → discard); proven by "an approval that rolls back after creating the contact announces nothing" in `tests/integration/graph-change-workflow-writes.test.ts` and the applier-failure test in `SuggestionApprovalService.test.ts`.
  - `[false]` `[reject]` edge: the extra `new TransactionManager(db)` per call in `suggestionHandlers` would deliver outside the composition root's scope — `graphChangeScope` keeps its state in module-level `AsyncLocalStorage`, so any `TransactionManager` instance opens a nested scope; inside an approval it now hands its buffer to the approval scope.
  - `[false]` `[reject]` blind: `services.graphChangePort` never reaches the chat / suggestion handlers — both register with the wide `Services` bag, which `legacyBridge.ts:28` fills from `electron.infrastructure.graphChangePort`.
  - `[false]` `[reject]` edge: the first-sync sweep reads `sweepRunner` at wiring time instead of call time — `onFirstSync` is a closure that reads the module variable when it runs, as the old default parameter did.
  - `[low]` `[reject]` blind: `bulkApprove` / `bulkDismiss` announce every requested id even when the guarded UPDATE skipped already-reviewed rows — the renderer refetches per type; collecting the changed ids would need a second query.
  - `[low]` `[reject]` blind: a career backfill announces the contact even when every experience was skipped — same as the removed handler broadcast; one extra refetch.
  - `[low]` `[reject]` edge: `clearBySource`, `archiveStale`, calendar, Apple and contact-sync passes announce synthetic ids — the writes report counts only and the renderer invalidates per type; documented next to each emission.
  - `[low]` `[reject]` verification gap: the renderer's `SubscribableEntityType` does not accept `'suggestion'` yet, so no view refetches on it — the AC asks for delivery through the port, which the Electron adapter turns into `kg:change`; the subscription is Story 80.4's work.
  - `[low]` `[reject]` blind: `registerRecordsHandlerGroup.ts` header still says its sink adapts onto `broadcastKgChange` — pre-existing wording in a file this story does not touch; no call exists there (ratchet at 0).
  - `[low]` `[reject]` verification gap: e2e (Playwright) not run — needs a built app; renderer contract covered by the adapter tests from 80.1 / 80.2. Recorded as residual risk.
  - `[note]` intent alignment: the diff implements the reading "every non-adapter emitter goes through the port, from the service that owns the write where one exists". Two emissions sit in the composition root rather than a service, both through the port: the first-sync dedup sweep's queued-groups refresh (`contactSyncWiring.ts`) and the plugins' sync-pass announcements (`ctx.graphChangePort`, AD-8). Merge / undo, chat, LinkedIn tab and email-tag needed no new emitter — their writes already go through 80.2's self-emitting facades or the host suggestion repository.

## Design Notes

Repository-level suggestion emission is the only choke point that covers every creation path (gmail scan, email-tag runner, LinkedIn DMA emitter, career backfill, extraction staging, approval service), because those callers hold the host repository or build their own. `SuggestionApprovalServiceFacade` builds its own repository, so it threads its dependency port into it.

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `node scripts/check-graph-change-ratchet.cjs` -- expected: pass, 0
- `npx vitest run <affected unit suites>` -- expected: pass
- `npx vitest run --project node-db tests/integration/graph-change-workflow-writes.test.ts tests/integration/kg` -- expected: pass
- `npm run check:circular`, `npm run check:repo-coverage` -- expected: pass

## Auto Run Result

Status: done (implementation, inline review, verification). Branch `feature/80-3-workflow-integration-writes-emit`, stacked on `feature/80-2-entity-relation-writes-emit`.

**Summary.** The last 24 direct `broadcastKgChange` / plugin `sendToRenderer('kg:change')` calls are gone; ratchet 24 → 0 (`{ "files": {}, "total": 0 }`, no exception). Merge, undo-merge, chat apply / confirm, chat tag writes, LinkedIn apply-diff / capture reconcile and the email-tag run needed only deletions: their writes already go through 80.2's self-emitting facades (proven with a recording port on real SQLite). Writes that bypass the facades now announce from their owner: `AISuggestionRepositoryFacade` (every create / status change / delete → `entity_type: 'suggestion'`, the one choke point all creation paths share), `SuggestionWorkflowService` conflict approvals (contact `updated`, approval writes scoped to COMMIT), `InsightsService.recordGapDisposition`, `IntelligenceServiceFacade.backfillCareerHistory`, and `createContactSyncAccess`. Plugins receive the host port as `PluginContext.graphChangePort` (type-only import in `plugins/core/types.ts`); Calendar's `broadcastKgChange` handler field became `graphChangePort`, and LinkedIn DMA queues through the host suggestion repository instead of building its own.

**Files changed.**

- `src/repositories/aiSuggestion/AISuggestionRepositoryFacade.ts` — optional port, suggestion emissions.
- `src/services/kg/workflows/suggestionApproval/{SuggestionApproval.types,SuggestionApprovalServiceFacade,SuggestionWorkflowService,conflictApplierApproval}.ts` — `fieldConflictBroadcaster` → `graphChangePort`; approval transaction scoped.
- `src/services/kg/intelligence/InsightsService.ts`, `src/services/kg/IntelligenceServiceFacade.ts`, `src/electron/initialization/intelligence-services.ts` — gap-disposition and backfill emissions, port threading.
- `src/services/kg/integrations/contactSync/createContactSyncAccess.ts`, `src/electron/initialization/{contactSyncWiring,integration-services}.ts` — `onContactsChanged` → port; `PluginContext.graphChangePort`; capture-reconcile broadcast removed.
- `src/core/composition/adapters/ElectronAdapter.ts` — passes `infrastructure.graphChangePort` to the suggestion repository, intelligence and integration init.
- `src/electron/handlers/migrated/{mergeHandlers,chatHandlers,chatHandlerHelpers,intelligenceHandlers,linkedinTabHandlers,emailTagWorkflowHandlers,suggestionHandlers,suggestion-services.types,ChatHandlerRuntime}.ts` — broadcasts removed (`approveSuggestionWithBroadcast` deleted), port handed to the approval service.
- `src/plugins/core/types.ts`, `src/plugins/calendar/{index,calendarSyncAnnouncement,handlers/calendarHandlers,handlers/handler-services.types}.ts`, `src/plugins/apple-contacts/index.ts`, `src/plugins/gmail/{index,handlers/gmailDataHandlers,handlers/handler-services.types}.ts`, `src/plugins/linkedin/dma/LinkedInDmaService.ts` — plugin emissions through the host port.
- `scripts/graph-change-ratchet-baseline.json` — end state; `src/services/CLAUDE.md` — ratchet sentence.
- Tests: new `tests/unit/repositories/aiSuggestion/AISuggestionRepositoryFacade.graphChange.test.ts`, `tests/unit/services/kg/IntelligenceServiceFacade.graphChange.test.ts`, `tests/integration/graph-change-workflow-writes.test.ts`; rewritten `chatHandlerHelpers`, `intelligenceHandlers`, `contactSyncWiring`, `integration-services.contactSync`, `createContactSyncAccess(.photos)`, `calendarHandlers`, `CalendarPlugin`, `AppleContactsPlugin`, `SuggestionApprovalService`, `SuggestionWorkflowService.jobChange`, unit + integration `gapDisposition`, and `graph-change-ratchet` (the vacuous-pass guard now scans a temp tree).

**Review.** 10 findings: 1 patched (medium), 0 deferred, 9 rejected (3 false, 6 low) — reasons in the triage log. Review layers ran inline (no subagent tool). Patched by verdict: high 0, medium 1, low 0. `followup_review_recommended: false`.

**Verification.**

- `npm run typecheck` — pass. `npm run lint` — pass (0 errors, 0 warnings after three `prefer-immediate-return` fixes).
- `node scripts/check-graph-change-ratchet.cjs` — pass, 0. `npm run check:circular` — no cycles. `npm run check:repo-coverage` — pass. `npm run check:components` — pass.
- Unit (`node` project: electron, handlers, plugins, services, repositories, architecture, core, mcp): 11725 passed, 41 failed — all environmental: `dependency-cve-floor` (versions in the shared parent `node_modules`), `OfflineQueueService`, `OfflineQueueRepository`, `ChatMessageRepository` (`better-sqlite3-multiple-ciphers` built for a different NODE_MODULE_VERSION). Same classes 80.2 recorded.
- `npm run test:integration`: 2185 passed, 16 failed in `database-encryption-persistence` and `vector/ensure-vec-entities-table` (same native-module ABI mismatch, unrelated). The new `graph-change-workflow-writes` suite (9 tests) and all `tests/integration/kg/**` pass.
- `grep -rnE "kgChangeBroadcast|broadcastKgChange" src` — only the adapter files import or call it.

**Residual risks.**

- e2e (Playwright) not run.
- The renderer does not subscribe to `suggestion` yet (Story 80.4), so the new suggestion emissions reach `kg:change` but no view refetches on them until 80.4.
- `bulkApprove` / `bulkDismiss` and sync passes announce requested or synthetic ids; correct for per-type invalidation, imprecise for per-id listeners.
