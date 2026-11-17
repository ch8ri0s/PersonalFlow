---
title: 'Story 72.1: Mark a contact or company as sensitive'
type: 'feature'
created: '2026-11-16'
status: 'in-review'
baseline_commit: '4957720dcd788529d69ec592345afb05c6417270'
route: 'dispatch'
review_loop_iteration: 1
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-72-context.md'
  - '{project-root}/src/services/kg/CLAUDE.md'
  - '{project-root}/src/electron/CLAUDE.md'
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Users cannot mark a contact or company as private from AI assistants, and Epic 72.5's `AgentReadScope` has no source of truth to exclude. AD-22 requires one global Sensitive flag in an `entity_sensitivity` satellite that only the renderer can write.

**Approach:** Add the `entity_sensitivity` table, a repository, and an `EntitySensitivityService` behind three Zod-validated `kg:sensitivity:*` IPC channels. Writes emit through `GraphChangePort` and audit a PII-free `consent_change`. Merge and undo-merge carry the flag. The UI gets a header toggle on both detail pages and a lock indicator in both lists. Agent read filtering is 72.5, not this story.

## Boundaries & Constraints

**Always:**

- Row presence means sensitive. Unmarking deletes the row. FK to `entities(id) ON DELETE CASCADE`.
- Only `Contact` and `Company` entities that are current can be flagged. Anything else returns a validation error.
- Setting the value it already has is a no-op: no audit, no emit.
- The flag write and its audit entry share one transaction, so a failed audit rolls the flag back. The audit row uses `integration: 'entity_sensitivity'` (kept distinct from integration consent history), a generic description, and `metadata_json` `{entity_id, sensitive}` only.
- Merge: the winner is sensitive if any input was. Undo never lowers privacy (amended 2026-11-16): it re-marks every snapshotted entity whose pre-merge flag was `true` and never unmarks, so a winner that is sensitive only because of the merge, or that the user marked after the merge, stays sensitive. Snapshots older than this story leave flags untouched.
- en and fr i18n keys; `aria-label`; text alternative on the lock; stable React keys.

**Never:**

- No flag in entity properties.
- No write reachable from `src/mcp/**` or `src/electron/main/agentLedger/**`.
- No agent read filtering (72.5).
- No direct `broadcastKgChange`.
- No growth of `VirtualizedContactTable.tsx`, and no growth of the baselined `CompanyDetailViewHeader` function.

## I/O & Edge-Case Matrix

| Scenario                            | Input / State                                                                      | Expected                                                             | Error                                      |
| ----------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------ |
| Mark                                | `set {entity_id, sensitive:true}`, unflagged Contact                               | row inserted, 1 audit, 1 emit `Contact/updated`                      | N/A                                        |
| Unmark                              | `sensitive:false`, flagged Company                                                 | row deleted, audit, emit `Company/updated`                           | N/A                                        |
| Unchanged                           | set to current value                                                               | success, no audit, no emit                                           | N/A                                        |
| Wrong type / missing / soft-deleted | Note id, unknown id                                                                | no write                                                             | validation/not-found `ServiceResult` error |
| Audit fails                         | `logEvent` returns failure                                                         | flag unchanged                                                       | error returned                             |
| Undo after merge                    | winner unflagged pre-merge, then sensitive (carry-over or user toggle after merge) | winner stays sensitive; losers with a pre-merge `true` are re-marked | N/A                                        |
| Batch read                          | `getMany` with >500 ids                                                            | —                                                                    | Zod rejects                                |

## Decisions (Olivier, 2026-11-16, step-02 checkpoint)

- Size gate: KEEP the full spec (merge and undo-merge carry-over stays in this story).
- Q1 toggle UI: Option A — lock icon button that opens a popover with a Switch and the always-visible explanation.
- Q2 merge audit: Option A — merge and undo-merge flag changes do NOT write a `consent_change`; only direct toggles are audited.
- Q3 turning privacy off: Option A — no confirmation; saves immediately, toast on failure.
- Intent amendment (Olivier, 2026-11-16, review pass 1 intent gap B1/E5): Option A — undo-merge never lowers privacy. Undo restores `true` flags but never unmarks; a winner that is sensitive only because of the merge stays sensitive after undo. Apply as a patch on top of the committed code (no revert).

</frozen-after-approval>

## Code Map

- `src/database/migrations/20261018300000-add-relationship-scores.ts` -- migration template: sync `up`/`down`, ESM, no app imports. Migrations are discovered by glob in `migrationConfig.ts`, so there is no index to update.
- `src/repositories/RelationshipScoreRepository.ts` + `tests/unit/repositories/RelationshipScoreRepository.test.ts` -- repository and repository-test template (`IDatabaseAccess` constructor, `:memory:` DB, `up(raw)`). Lazy getter pattern: `RepositoryManager.ts:227`.
- `src/services/kg/graphChange/GraphChangePort.ts` -- `emit({entity_type, operation, entity_ids})`, `NOOP_GRAPH_CHANGE_PORT`, `createRecordingGraphChangePort`. Precedent for emitting after a satellite transaction: `records/AttributeValueService.ts:84-91`.
- `src/services/kg/privacy/AuditLogService.ts:88` -- `logEvent('consent_change', description, {integration, metadata_json})`. Throw-on-failure precedent: `ConsentService.ts:783`.
- `src/electron/handlers/migrated/strengthHandlers.ts` + `tests/unit/electron/handlers/strengthHandlers.test.ts` -- small `factory.register({channel, schema, …})` template. Group wiring with `changes`: `registerRecordsHandlerGroup.ts:27` and `registerHandlerGroups.ts:~140`. The `kg:` prefix is already allowlisted (`src/shared/ipcChannelAllowlist.ts:20`). Snapshot: `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap`.
- `src/renderer/src/ipc/clients.ts:756` (`privacyClient`) and `ipc/operations/strengthOperations.ts` -- client template (camelCase at the bridge).
- `src/services/kg/workflows/EntityMergeService.ts` -- both merge choke points: `mergeEntities` :142 (UI merge, `kg:workflow:mergeEntities`, company SmartMergeDialog, dedup `HistoricalDedupSweep.ts:451`) and `mergeWithFieldSelections` :483. Both call `merge/deleteMergedDuplicates.ts:20` inside the transaction, after snapshots are taken. Hook the carry-over there; `rehomeDuplicates` runs before snapshots, so the winner snapshot would record the post-merge flag. The `hasSatellite` probe in `merge/carryOverAttributeValues.ts` is reusable.
- `src/repositories/ContactSnapshotRepository.ts:72-90` -- reserved-key precedent (`__moved_interaction_ids` in the `snapshot_relationships` JSON, stripped on read). `MergeSnapshotService.createMergeSnapshots` :145 writes one snapshot per loser plus one for the winner.
- `src/services/kg/workflows/merge/executeUndoMerge.ts` -- the restore sequence. Add the flag restore after the pins and source-records step (~:116). Losers are soft-deleted, so their own rows survive.
- `tests/integration/kg/merge-interactions.test.ts` -- template for a satellite merge, undo, and rollback test.
- `tests/unit/mcp/catalog/catalogBindings.test.ts:117` (forbidden-regex test) and `tests/unit/architecture/consent-single-writer.test.ts` (AST caller pin) -- templates for the agent-cannot-write tests.
- `src/renderer/src/components/DetailPage/DetailPageHeader.tsx:21-53` -- `actions[]` with a custom `render`. Contact actions are built in `ContactDetail/contactDetailHeaderActions.tsx`. Company actions are built inline in `CompanyDetail/CompanyDetailViewHeader.tsx:72-121`, which is baselined at 117 lines in `.component-size-baseline.json`.
- `src/renderer/src/components/ContactTable/useContactTableColumns.tsx:87-135` (464/500 lines) and `CompaniesTable/cells/NameCell.tsx:35` -- where the name cells render. `components/records/recordHooks.ts:58` (`useRecordValues`) is the template for batch-by-visible-ids with latest-wins. Refetch on change: `dataService.subscribe` plus `changeTouches` (`hooks/domain/useRecordTimeline.ts:101`).
- `src/renderer/src/i18n/locales/{en,fr}.json` -- single namespace. Checked by `npm run validate:i18n`.

## Tasks & Acceptance

**Execution:**

- [x] `src/database/migrations/20261116000000-add-entity-sensitivity.ts` -- create `entity_sensitivity(entity_id TEXT PK FK→entities ON DELETE CASCADE, marked_at TEXT NOT NULL)` -- the AD-22 satellite
- [x] `src/repositories/EntitySensitivityRepository.ts` (+`.types.ts`), `RepositoryManager.ts`, `tests/unit/repositories/EntitySensitivityRepository.test.ts` -- add `isSensitive`, `getSensitiveIds(ids)`, `mark`, `unmark`, and a getter -- repository-coverage gate
- [x] `src/services/kg/privacy/EntitySensitivityService.ts` + unit test -- add `getSensitivity`, `getSensitiveIds`, `setSensitive` (validate, no-op if unchanged, write + audit in one transaction, then emit) -- covers the I/O matrix
- [x] `src/electron/handlers/migrated/sensitivityHandlers.ts` (+ services type), registration in `registerHandlerGroups.ts`, handler test, IPC snapshot -- add `kg:sensitivity:get|set|getMany` (Zod; `getMany` capped at 500) -- the renderer-only write path
- [x] `src/renderer/src/ipc/operations/sensitivityOperations.ts`, `operations/index.ts`, `clients.ts` -- add `sensitivityClient`
- [x] `src/services/kg/workflows/merge/carrySensitivity.ts`, `deleteMergedDuplicates.ts`, `MergeSnapshotService.ts`, `ContactSnapshotRepository.ts`, `executeUndoMerge.ts` -- carry the flag to the winner, record a `__sensitive` reserved key per snapshot, re-mark each entity whose pre-merge flag was `true` on undo (never unmark)
- [x] `tests/integration/kg/merge-sensitivity.test.ts` -- one test each for `mergeEntities`, `mergeWithFieldSelections`, dedup auto-merge (`HistoricalDedupSweep`), and undo (N-way: losers' pre-merge `true` flags come back; the winner is never unmarked), plus rollback
- [x] `tests/unit/mcp/catalog/catalogBindings.test.ts`, `tests/unit/architecture/sensitivity-single-writer.test.ts` -- no tool or ledger file references sensitivity writes; the repository's `mark`/`unmark` callers are pinned to the service and `carrySensitivity`/undo
- [x] `src/renderer/src/hooks/domain/useEntitySensitivity.ts`, `useSensitiveIds.ts`, `components/privacy/EntitySensitivityControl.tsx`, `components/privacy/SensitiveLockIndicator.tsx` + tests -- add the hooks (refetch on `contact`/`company` change) and components
- [x] `ContactDetail/contactDetailHeaderActions.tsx`, new `CompanyDetail/companyDetailHeaderActions.tsx` (extracted from `CompanyDetailViewHeader.tsx`; shrink its baseline entry) -- add the toggle action to both
- [x] `ContactTable/useContactTableColumns.tsx`, `CompaniesTable/cells/NameCell.tsx` (+ the ids feed from the list pages) -- show the lock beside the name
- [x] `i18n/locales/en.json`, `fr.json` -- add a new `aiPrivacy.*` group: toggle label, explanation, aria labels, lock text, error toast

**Acceptance Criteria:**

- Given a fresh database, when migrations run, then `entity_sensitivity` exists and the repository test passes `check:repo-coverage`.
- Given a contact or company detail page, when the header actions render, then a "Keep private from AI assistants" control shows its current state, its explanation that the entity and everything attached to it are invisible to every assistant, and an `aria-label`, in en and fr.
- Given the user changes the toggle, when it saves, then `kg:sensitivity:set` persists the flag, the views refresh through `kg:change`, and exactly one `consent_change` holds only `{entity_id, sensitive}`.
- Given the Agent Surface code, when the architecture tests run, then no tool or ledger path can write the flag.
- Given a merge (UI, field-selection, or dedup auto-merge) with any sensitive input, when it commits, then the winner is sensitive; and given undo, then every entity whose pre-merge flag was `true` is sensitive again and no entity is unmarked by the undo.
- Given contact and company lists, when sensitive rows render, then a lock icon with a text alternative appears beside the name.

## Implementation Notes

**Working rules for this build (orchestrator):** test-first — write each failing test, run it and see it fail, then implement. Work only inside this worktree (relative paths; never the main checkout path). Do not commit, push, or edit `sprint-status.yaml`. Update the IPC contract snapshot only if its diff is exactly the three new `kg:sensitivity:*` channels.

**Pre-implementation verification (orchestrator, 2026-11-16, baseline 4957720dc):**

- _Shared transaction is feasible, with conditions._ `AuditLogService.logEvent` is async: it calls `entityService.createEntity('AuditLog', …)` on the shared connection. So `IDatabaseAccess.withTransaction`, which takes a sync callback, cannot hold it. Use the async `TransactionManager.withTransaction` (`src/services/kg/TransactionManager.ts:45`). It runs BEGIN on the shared connection, buffers `GraphChangePort` emits until COMMIT, and drops them on ROLLBACK. This is the precedent `ConsentService.runConsentWrite` follows (`ConsentService.ts:60-102, 660-684`).
  - Required: serialise every sensitivity transaction on one module-level `AsyncMutex` with a global key, lock outer and transaction inner. The reason is that concurrent async transactions share one connection-level depth counter.
  - Keep the awaits inside the transaction sequential and DB-only.
  - Test fixture: pass the same `createTransactionEnabledDatabaseWrapper(db)` to both the entity facade and the service, and assert `db.inTransaction === false` after every outcome.
  - Accepted residual: a non-sensitivity async write that interleaves joins the open transaction (same connection-level limit ConsentService documents).
  - `logEvent` returns a `ServiceResult` and does not throw. Throw when `success !== true` so that the rollback actually happens.
- _Stored entity types are verified._ They are exactly `'Contact'` and `'Company'` (`src/types/kg/entity.types.ts:11-15`; production `createEntity('Contact'|'Company'`). The only lowercase writer is `src/renderer/src/utils/cache-test.js`, a dev util. Compare exactly.
- _The `node_modules` used is the main checkout's._ The worktree has no `node_modules` of its own, and resolution walks up to the main checkout. `package-lock.json` is identical, so this resolution is trustworthy.

## Spec Change Log

- **2026-11-16, review pass 1 → iteration 2 (intent_gap B1/E5, resolved by Olivier).** Trigger: undo-merge wrote every snapshot value, so a survivor marked Sensitive after the merge was silently unmarked and became visible to assistants again. Amended: the frozen `Always` merge bullet, a new I/O row "Undo after merge", the merge AC, and the merge tasks, so undo never unmarks (Option A). Known-bad state avoided: a privacy flag lowered by undo with no audit. KEEP: carry-over in `deleteMergedDuplicates` after the snapshots; the `__sensitive` snapshot key; no audit for merge or undo flag changes (Q2); losers keep their own rows through the soft delete. Code was not reverted (human instruction); the change is a patch on top.

## Review Triage Log

Review pass 1 (2026-11-16). Layers: Blind Hunter (B), Edge Case Hunter (E), Verification Gap (V).

| #        | Finding                                                                                                                                                                                 | Verdict | Evidence                                                                                                                                                                                                                                                                                                                                                                      | Route                                                       |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| B1 / E5  | Undo of a merge unmarks a survivor the user marked Sensitive AFTER the merge (snapshot says `false`), silently and without an audit, so the contact becomes visible to assistants again | medium  | `restoreSensitivityFromSnapshots` (`carrySensitivity.ts`) writes every snapshot value unconditionally; `executeUndoMerge` calls it with no check on the current row or `marked_at`. The frozen intent says undo restores "its own pre-merge flag" and did not consider a toggle between the merge and its undo: two readings (strict restore vs. never lower privacy on undo) | intent_gap                                                  |
| B2 / E3  | When the first `kg:sensitivity:get` fails, the control shows "Visible to AI assistants" and leaves the Switch enabled                                                                   | medium  | `useEntitySensitivity` leaves `sensitive=null` and `isLoading=false` on failure; `EntitySensitivityControl` computes `isOn = sensitive === true`, never reads `error`, and disables only on `isLoading`/`isSaving`                                                                                                                                                            | patch (moot: loopback)                                      |
| B3 / E4  | A failed `getMany` chunk silently drops locks for those rows                                                                                                                            | medium  | `useSensitiveIds` keeps only successful chunks and replaces the set; a test pins "failed batch = no locks"; nothing logs it                                                                                                                                                                                                                                                   | patch (moot: loopback)                                      |
| B4       | Migration and repository doc claim the FK cascade erases the row with the entity (GDPR)                                                                                                 | low     | `grep "DELETE FROM entities" src` finds only migrations for Setting rows, a seed, a dev script and `resetTestState`; there is no hard-delete or purge path, so entities are only soft-deleted. The comment overstates; fix is a direct comment correction                                                                                                                     | patch (moot: loopback)                                      |
| B5       | Undo and carry-over re-stamp `marked_at` with `now()`                                                                                                                                   | low     | Real, but `marked_at` is shown nowhere and read by nothing; the fix adds a snapshot field                                                                                                                                                                                                                                                                                     | rejected (low, unlikely to be met, not a direct correction) |
| B6       | Popover dialog has no accessible name; trigger hand-sets `aria-haspopup`/`aria-expanded` that Radix manages; Switch is named twice                                                      | low     | `PopoverContent` carries no `aria-labelledby` (it sits on the inner group); manual aria props on `PopoverTrigger`; Switch has both `aria-label` and `<label htmlFor>`. Direct corrections                                                                                                                                                                                     | patch (moot: loopback)                                      |
| B7       | Header control ignores `iconOnly`/`withTooltip`, so it has no tooltip                                                                                                                   | low     | `buildSensitivityAction.render` ignores its context. The trigger has an `aria-label`; the company Add Tag action ignores it too. The fix adds a tooltip wrapper                                                                                                                                                                                                               | rejected (low, adds complexity)                             |
| B8       | Merge carry-over and undo restore leave no trace                                                                                                                                        | low     | Decision Q2 removed the audit on purpose; `merge_history` records the merge that caused it. Adding a log is new behaviour beyond Q2                                                                                                                                                                                                                                           | rejected (low; Q2 decision)                                 |
| B9       | `consent_change` rows with a second metadata shape; AuditLog rows carry the Sensitive entity id                                                                                         | false   | The spec mandates `consent_change` with `integration:'entity_sensitivity'`; `ConsentService.queryConsentAuditRows` filters by integration (`ConsentService.ts:758-770`); AD-22 already excludes `AuditLog` entities from every agent read, so the id cannot leak through 72.5                                                                                                 | rejected                                                    |
| B10 / E6 | No-op check reads outside the transaction; merge carry-over and undo are not under `sensitivityWriteMutex`, so a concurrent merge can give `changed:true` plus an audit for a no-op     | low     | Real interleaving, but it needs a toggle and a merge of the same entity within one await window; this is the documented accepted residual (Implementation Notes)                                                                                                                                                                                                              | rejected (low, unlikely)                                    |
| B11      | Hooks called inside argument and object expressions (`VirtualizedCompaniesTable`, `useContactRowSignals`)                                                                               | low     | Legal and unconditional today; no named harm, only a future-edit risk                                                                                                                                                                                                                                                                                                         | rejected (cosmetic, no named harm)                          |
| B12      | Unwrapped JSDoc line in `deleteMergedDuplicates.ts`                                                                                                                                     | low     | Line exceeds the wrap width; direct fix                                                                                                                                                                                                                                                                                                                                       | patch (moot: loopback)                                      |
| E1       | `entityId` changes while a save is in flight: the old entity's value is shown for the new one and `isLoading` stays true                                                                | low     | `setSensitive` closes over the old `entityId`, bumps `seq` (discarding the new load) and sets state. It needs a navigation within the save's round trip; the fix adds a guard                                                                                                                                                                                                 | rejected (low, unlikely, adds guard)                        |
| E2       | A load dropped as stale (seq bumped by a save) leaves `isLoading` true forever                                                                                                          | false   | The Switch is disabled while `isLoading`, so no save can start during the initial load; a later refetch runs with `isLoading` already false                                                                                                                                                                                                                                   | rejected                                                    |
| V1       | Concurrency test still passes with the mutex removed                                                                                                                                    | medium  | Pre-verified by the layer: the all-success case survives savepoint nesting; no test makes one of two concurrent toggles fail                                                                                                                                                                                                                                                  | patch (moot: loopback)                                      |
| V2       | `registerSensitivityHandlerGroup` wiring is never asserted (null db, audit service, graph port)                                                                                         | medium  | Pre-verified: only `registerSensitivityHandlers` is tested, with a hand-built service bag                                                                                                                                                                                                                                                                                     | patch (moot: loopback)                                      |
| V3       | No test feeds the sensitive ids from the real tables to the columns (glue in `VirtualizedContactTable`/`useContactRowSignals`/`VirtualizedCompaniesTable`)                              | medium  | Pre-verified: column tests inject `sensitiveIds` directly; table tests have no lock assertion                                                                                                                                                                                                                                                                                 | patch (moot: loopback)                                      |

## Design Notes

The carry-over runs in `deleteMergedDuplicates`, after the snapshots. That way the winner's snapshot captures its pre-merge flag, and a merge rollback discards both the carry-over and the snapshots. The flag goes in the reserved key, not in a new `contact_snapshots` column, so the many hand-written test schemas of that table keep working (precedent: `MOVED_INTERACTION_IDS_KEY`). The list shows the lock from a batch `getMany` over the visible ids, not from new row fields. Adding a row field would touch unified-data `get`, text search, and `normalizeCompany`.

## Verification

**Commands:**

- `npm run typecheck && npm run lint` -- expected: clean
- `npx vitest run tests/unit/repositories/EntitySensitivityRepository.test.ts tests/unit/electron/handlers/sensitivityHandlers.test.ts tests/unit/mcp/catalog tests/unit/architecture` -- expected: pass (IPC snapshot updated)
- `npm run test:integration -- merge-sensitivity` -- expected: pass
- `npm run check:repo-coverage && npm run check:components && npm run check:circular && npm run validate:i18n && npm run check:graph-change-ratchet` -- expected: pass
