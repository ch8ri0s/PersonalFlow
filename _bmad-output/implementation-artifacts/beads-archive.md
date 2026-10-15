# Beads issue archive

Beads (`bd`) was removed from PersonalFlow on 2026-10-15. This file is the full export of its 47 issues at removal time: 27 open or in progress, 20 closed. IDs such as `PersonalFlow-b1f` that appear in code comments, specs, stories and `sprint-status.yaml` resolve here.

New follow-up work goes to `deferred-work.md` and `sprint-status.yaml` in this directory. When you pick up one of the open issues below, move it there (or into a story) and mark it here as migrated.

## Open and in progress (27)

Sorted by priority, then ID.

### PersonalFlow-4i6 — Sync C: provider-neutral cursor invalidation

- Status: open · Priority: P1 · Type: task · Labels: contract, outlook, sync · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`
- Blocked by: `PersonalFlow-bv4`

> Add SyncCursorInvalidError with a reason, thrown by both AppleSyncConnector and a future Graph connector; move runAppleSyncOnce into a generic runSyncOnce(engine, connector, cursorStore) that clears the persisted cursor.
>
> Recovery is currently an instanceof AppleChangeHistoryTokenError check in the Apple composition root, so a 410 Gone from Graph has no neutral signal.
>
> Sites: composeAppleSyncEngine.ts:425, SyncConnector.types.ts:60-104. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

Notes:

> VOCABULARY COMMITMENT (from bv4 design, 2026-09-19): the core speaks cursor, not token. bv4 lands the sync_cursors table and SyncCursorStore. This issue owns completing the rename so the vocabulary is not left half-migrated: SyncConnector.getNewToken -> getNewCursor, advanceToken -> advanceCursor, currentToken -> currentCursor, capabilities.resyncFromEmptyToken -> resyncFromEmptyCursor. Rationale: token is overloaded against oauth_tokens and OAuthTokenStore, and the Outlook connector holds both an OAuth token and a delta cursor in one class. Connectors may keep provider terms internally (Apple history token, Graph deltaLink); the core exposes one neutral word.

### PersonalFlow-4rq — Sync: Graph delta semantics in the shared contract

- Status: open · Priority: P1 · Type: task · Labels: contract, outlook, sync · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`
- Blocked by: `PersonalFlow-bv4`

> Three related gaps a Graph connector hits immediately: add an event kind for an item leaving scope so removed-reason-changed does not become a tombstone; extend the volatile-key set to Graph metadata (changeKey, lastModifiedDateTime, createdDateTime, parentFolderId, odata fields) or require a neutral projection; pin source to the exact scope of one delta stream so a per-folder 410 cannot sweep other folders.
>
> Sites: SyncConnector.types.ts:28, contentHash.ts:31, syncEngineState.ts:208. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-567 — Sync G: open the SourceConnector union to outlook

- Status: open · Priority: P1 · Type: task · Labels: contract, outlook, sync · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`
- Blocked by: `PersonalFlow-bv4`

> Add outlook to SourceConnector and VALID_SOURCE_CONNECTORS and to the contact_source_records connector CHECK via a new migration; make the prefix map table-driven; make writeTarget account-aware rather than first-record-of-connector.
>
> The union is closed today, so the first remote-side resolution for an Outlook source throws UnmappedSyncSourceError.
>
> Sites: ConflictResolutionService.ts:137,313-327, src/types/merge-source.ts. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-9ik — Sync core: Outlook-ready contract

- Status: open · Priority: P1 · Type: epic · Labels: architecture, outlook, sync · Created: 2026-09-19
- Children: `PersonalFlow-0ba`, `PersonalFlow-112`, `PersonalFlow-4i6`, `PersonalFlow-4ml`, `PersonalFlow-4rq`, `PersonalFlow-567`, `PersonalFlow-9ka`, `PersonalFlow-b1f`, `PersonalFlow-bdw`, `PersonalFlow-bqx`, `PersonalFlow-bv4`, `PersonalFlow-cg0`, `PersonalFlow-d67`, `PersonalFlow-hjh`, `PersonalFlow-icx`, `PersonalFlow-ni6`, `PersonalFlow-tc4`, `PersonalFlow-u5z`, `PersonalFlow-u7a`, `PersonalFlow-ydi`

> Make src/services/kg/sync provider-neutral before a second connector exists, so an Outlook/Office365 (Microsoft Graph) contacts connector plugs in without copying the Apple plugin.
>
> Source: BMad Review of the Apple Contacts sync stack (Adversarial + Edge-Case Hunter + Verification Gap lenses, 76 findings), 2026-09-18. Full report: .scratch/bmad-review-apple-sync-outlook-foundation.md
>
> Rationale for sequencing: every contract change here is breaking. Today there is exactly one SyncConnector implementation to migrate. After Outlook exists there are two that must move in lockstep, and the Apple workarounds (ident-map store, Apple-typed token error, 'apple' string literals) get copied into Outlook before they get fixed.

Notes:

> BMAD linkage (2026-09-19): this epic is the shared-core foundation for BMAD Epic 54 (Outlook Contacts Sync), which is in-progress with 54.1-54.4 written and no src/plugins/outlook on disk. Several Epic 54 ACs already assume core capabilities that do not exist: 54.2 AC2 per-folder deltaLink persistence (needs bv4 sync_cursors), 54.2 AC4 (source, ident) upsert (needs bv4 source column), 54.2 AC3 changeKey as remoteVersion (needs d67), 54.2 Retry-After on 429/503 (needs icx), 54.3 410 Gone recovery (needs 4i6), 54.3 per-connector health readout (needs cg0), 54.1 PluginContext (needs ni6). bv4 is captured in BMAD as Story 54.0; the remaining seams stay beads-only until scheduled. deferred-work.md:103 already independently flagged the isFullResync mass-tombstone vector that icx subsumes.

### PersonalFlow-b1f — Sync F: conflict resolution must reach the provider

- Status: open · Priority: P1 · Type: bug · Labels: bug, contract, sync · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`
- Blocked by: `PersonalFlow-bv4`

> After a resolution, write the merged result to the connector row and advance only the remote stamp, so the next run decides COPY_LOCAL_TO_REMOTE.
>
> applyResolution currently converges both stamps and never uploads, so prefer_local is marked resolved while the provider keeps the losing value forever. This is a live Apple data-divergence bug, not only an Outlook blocker.
>
> Sites: ConflictResolutionService.ts:236-267,244. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-bqx — Apple: write-back tap races an in-flight engine run

- Status: open · Priority: P1 · Type: bug · Labels: apple, bug, sync · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`

> Serialise tap writes with the runner lock, and route the manual IPC handlers (macContacts sync, import, processWriteBackQueue, resetAllImports) through the same single-flight runner.
>
> The tap writes the local store after a run has already snapshotted listLocal, so an in-flight COPY_REMOTE_TO_LOCAL overwrites the user edit and stamps the base from a stale snapshot. Manual handlers bypass _syncRunner entirely and can double-create on Apple.
>
> Sites: AppleWriteBackTap.ts:166-225, apple-contacts/index.ts:171-176, macContactHandlers.ts:190-196,398-407, syncConflictHandlers.ts:69-72. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-bv4 — Sync A: scope the engine by source, not by connector

- Status: in_progress · Priority: P1 · Type: task · Labels: contract, outlook, sync · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`
- Blocks: `PersonalFlow-4i6`, `PersonalFlow-4rq`, `PersonalFlow-567`, `PersonalFlow-b1f`, `PersonalFlow-d67`, `PersonalFlow-icx`, `PersonalFlow-tc4`

> LocalStore.list(source); add a source column plus index to contact_source_records; replace the fixed settings keys with a sync_cursors table keyed by source.
>
> Today the local side is enumerated with getBySourceConnector(APPLE_SOURCE_CONNECTOR) and cursors/ident maps live under single fixed settings keys, so two accounts of one provider collide. Largest seam; B-G assume it.
>
> Sites: AppleLocalStore.ts:105, SyncConnector.types.ts:120-133, AppleSyncTokenStore.ts:28-52, AppleIdentMapStore.ts:31-35, ConflictResolutionService.ts:284-299. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

Notes:

> BMAD: captured as Story 54.0 (_bmad-output/implementation-artifacts/54-0-shared-sync-core-source-scoping.md), foundation story of Epic 54 Outlook Contacts Sync; registered in epics-50-59-architecture-remediation.md and sprint-status.yaml as ready-for-dev. Design spec: specs/012-sync-source-scoping/spec.md (approved 2026-09-19). Framing: this is the ADR-E2 escalation Story 54.2 prescribes — the SyncEngine is frozen and anything a real connector needs that the engine cannot provide is escalated, not forked. Raised before 54.2 starts.
> Implemented 2026-09-20 on branch feature/sync-source-scoping, 12 commits (34ef6b4..64bbade). All 7 plan tasks complete, each task-reviewed; final whole-branch review (opus) found no Critical, central connector-vs-source invariant verified held. One fix wave applied (6 findings incl. a real user-visible bug: SyncCursorStore.clear() was DELETE, erasing last_completed_at, so retryQuarantined made the health readout report 'never synced'). Gates: typecheck 0, check:repo-coverage clean, check:circular clean, 117 files / 1983 tests green. NOT merged and NOT pushed — awaiting user review.

### PersonalFlow-d67 — Sync E: make remoteVersion non-optional on ConnectorEvent

- Status: open · Priority: P1 · Type: task · Labels: contract, outlook, sync · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`
- Blocked by: `PersonalFlow-bv4`

> Either type-enforce remoteVersion or treat null as differing in contentHash.
>
> A connector that omits it never has a remote edit detected after the first write: both versions null, versionDiffers false, REFRESH absorbs the new hash while the base advances. Silent data loss with no conflict and no log. No test executes this cell.
>
> Sites: SyncConnector.types.ts:38, contentHash.ts:146-154, syncEngineState.ts:170-173. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-epic4 — Epic 4: Duplicate Detection & Merge

- Status: open · Priority: P1 · Type: epic · Created: 2026-02-09
- Children: `PersonalFlow-epic4.1`, `PersonalFlow-epic4.2`, `PersonalFlow-epic4.3`, `PersonalFlow-epic4.4`

> Implement AI-powered duplicate detection and contact merging features to keep the Knowledge Graph clean and accurate

### PersonalFlow-icx — Sync D: throttling, paging, backoff and batching seam

- Status: open · Priority: P1 · Type: task · Labels: contract, outlook, sync · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`
- Blocked by: `PersonalFlow-bv4`

> Add ConnectorThrottledError with retryAfterMs; extend SyncRunSummary with outcome and retryAfterMs; allow an intermediate resumable cursor at page boundaries; add a partial-resync ratio rail; add optional uploadMany with capabilities.maxBatch; add backoff to the trigger.
>
> drainRemote materialises the whole delta before any write and a 429 on page N throws with nothing persisted, so a large mailbox restarts from zero every poll.
>
> Sites: syncEngineState.ts:74-92,202-217, SyncEngine.ts:117-132,226-240,277, AppleSyncTrigger.ts:101-108. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-ni6 — Sync: expose a sync capability on PluginContext

- Status: open · Priority: P1 · Type: task · Labels: architecture, outlook, sync · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`

> Add PluginContext.sync providing createEngine, statusRepo, conflictRepo, sourceRecords, hydration and cursorStore; rewrite composeAppleSyncEngine to consume it.
>
> The Apple plugin constructs core repositories and services directly, including two separate ContactHydrationService instances, because no capability exists. Proving it sufficient against Apple is cheaper than discovering it insufficient mid-Outlook.
>
> Sites: apple-contacts/index.ts:123, plugins/core/types.ts. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-tc4 — Sync B: pass the base remote_ref to upload and deleteRemote

- Status: open · Priority: P1 · Type: task · Labels: contract, outlook, sync · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`
- Blocked by: `PersonalFlow-bv4`

> upload(ident, payload, base?) and deleteRemote(ident, base?), filled from applyItem which already holds base.remote_ref. Then delete AppleIdentMapStore, knownRemoteIdents and isKnownOnAppleSource.
>
> Every id-assigning provider currently has to keep a private rekey index; the Apple stack needed three patches for the resulting duplicate-on-second-edit bugs. A Graph connector would then do remoteRef ? PATCH with If-Match : POST.
>
> Sites: SyncConnector.types.ts:72, SyncEngine.ts:277,300, AppleSyncConnector.ts:504-515. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-ydi — Apple: write-back queue uploads outside the engine

- Status: open · Priority: P1 · Type: bug · Labels: apple, bug, sync · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`

> Retire the legacy queue transport now the tap is live, or route queue entries through localStore.write so the engine owns the upload. Do not carry write_back_queue into the Outlook design.
>
> executeSyncToApple uploads a partial payload via connector.upload and never advances sync_status, and the drain runs on every engine pass, so the two write paths interleave on the same ident. The next remote delta then reports PersonalFLOW own write as a foreign edit. Rows left in processing by a crash are also never reset.
>
> Sites: AppleContactsWriteBack.ts:479-484, WriteBackQueueRepository.ts:123-163,252-275, apple-contacts/index.ts:475. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-0ba — Sync: extract WriteBackTap out of the Apple plugin

- Status: open · Priority: P2 · Type: task · Labels: outlook, refactor, sync · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`

> Move the tap to src/services/kg/sync taking a project function, a connector and a consent key; keep only the Apple field map in the plugin.
>
> Only the subscription is generic today; the projection, consent key and Apple method shape are inline, so a second provider copies the class and the two projections drift.
>
> Sites: AppleWriteBackTap.ts:63. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-112 — Tests: quarantine is dormant in every real-repo engine test

- Status: open · Priority: P2 · Type: task · Labels: sync, tests · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`

> Add the 20260719 quarantine migration to the schema setup in composeAppleSyncEngine.test.ts, policySink.test.ts and apple-sync-cutover.test.ts, then assert a five-failure loop quarantines, the next run skips and advances the token, and the inert row trips neither the storage rail nor a GC decision.
>
> hasQuarantineColumns is false in all of them so quarantine never runs; only FakeStatusStore pins it, and it documents its own divergence from the real inert-row behaviour.
>
> Sites: SyncEngine.ts:189-195,458-481, SyncStatusRepository.ts:214-340. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-4ml — CI: run the darwin bridge harness on a macOS runner

- Status: open · Priority: P2 · Type: task · Labels: apple, ci, tests · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`

> Add a macos-latest vitest job, or fail when the darwin describe reports zero tests on a darwin runner.
>
> The only test of the real ContactsHelper subprocess bridge is describe.runIf(darwin) and every vitest job runs on ubuntu-latest, so a wire-shape regression (contact_id renamed, new_token dropped) ships unseen. Also worth reviewing the cutover migration test gaps: the duplicate branch is seeded but never asserted, and the orphan branch is never seeded.
>
> Sites: AppleChangeHistoryBridge.darwin.harness.test.ts:48-51, optimized-unified-ci-cd.yml:350-388, apple-sync-cutover.test.ts:367-418. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-9ka — Apple: scheduler stops permanently on a permission or auth failure

- Status: open · Priority: P2 · Type: bug · Labels: apple, bug, sync · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`

> Give the scheduler an authProbe seam returning ok, reauth_required or denied that pauses rather than stops, plus a resume the OAuth callback invokes after token storage. Restart the change watch when permission is granted after onLoad. Clamp the poll interval against zero, NaN and negative values from IPC.
>
> stop() is permanent until a settings toggle or restart, which does not model an OAuth reauth cycle at all.
>
> Sites: AppleContactsAutoSyncScheduler.ts:102-108,153-160, apple-contacts/index.ts:442,498-518. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-bdw — Apple: retire the pre-engine import path

- Status: open · Priority: P2 · Type: task · Labels: apple, cleanup, sync · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`

> Re-point importContacts and syncContacts at runAppleSyncOnce after clearing the cursor; delete AppleContactsImportSync.syncFromApple, mapAppleContact and the apple_sync_state writers. Do not port an import path to Outlook, since initial import is the empty-token resync.
>
> The legacy path still writes apple_identifier and apple_sync_state rows the engine has no source record for, so Import after cutover duplicates every contact on the next resync.
>
> Sites: AppleContactsSyncService.ts:372. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-cg0 — Sync: generic per-source health and IPC channels

- Status: open · Priority: P2 · Type: task · Labels: ipc, outlook, sync · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`

> Add kg:sync:health and kg:sync:retryQuarantined taking a source, backed by a generic getSyncHealth(source); have the Apple handlers delegate.
>
> Health, quarantine retry and conflict listing hardcode apple and live only on macContacts channels, so Outlook would need a parallel handler family for identical data.
>
> Sites: AppleContactsSyncService.ts:730, syncConflictHandlers.ts. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-epic4.1 — 4.1: AI-powered duplicate detection

- Status: open · Priority: P2 · Type: feature · Labels: ready-for-dev · Created: 2026-02-09
- Parent: `PersonalFlow-epic4`
- Blocks: `PersonalFlow-epic4.2`
- External ref: 4-1-ai-powered-duplicate-detection

> Automatically detect potential duplicate contacts using multi-strategy matching (email, name fuzzy, embeddings)

### PersonalFlow-epic4.2 — 4.2: View duplicate suggestions

- Status: open · Priority: P2 · Type: feature · Labels: ready-for-dev · Created: 2026-02-09
- Parent: `PersonalFlow-epic4`
- Blocked by: `PersonalFlow-epic4.1`
- Blocks: `PersonalFlow-epic4.3`
- External ref: 4-2-view-duplicate-suggestions

> Display duplicate suggestions in an inbox with confidence scores and match reasons

### PersonalFlow-epic4.3 — 4.3: Merge duplicate contacts

- Status: open · Priority: P2 · Type: feature · Labels: ready-for-dev · Created: 2026-02-09
- Parent: `PersonalFlow-epic4`
- Blocked by: `PersonalFlow-epic4.2`
- Blocks: `PersonalFlow-epic4.4`
- External ref: 4-3-merge-duplicate-contacts

> Merge two duplicate contacts by consolidating their data and relationships

### PersonalFlow-epic4.4 — 4.4: Undo contact merge

- Status: open · Priority: P2 · Type: feature · Labels: ready-for-dev · Created: 2026-02-09
- Parent: `PersonalFlow-epic4`
- Blocked by: `PersonalFlow-epic4.3`
- External ref: 4-4-undo-contact-merge

> Undo a contact merge within 30 seconds to restore the original entities and relationships

### PersonalFlow-hjh — Apple: restore after delete leaves the contact unlinked forever

- Status: open · Priority: P2 · Type: bug · Labels: apple, bug, sync · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`

> Add a restored operation that un-tombstones the source record so the engine re-uploads. Also have DELETE_LOCAL act on the KG entity rather than only tombstoning the source record.
>
> A KG soft-delete propagates DELETE_REMOTE and tombstones the source record; undoing the delete never re-links, and a remote deletion leaves the KG entity current and visible with no sync link.
>
> Sites: AppleWriteBackTap.ts:176-179, AppleLocalStore.ts:158-191. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-tk8 — crm-summary MCP tool queries e.entity_type; entities has no such column

- Status: open · Priority: P2 · Type: bug · Labels: epic-49, mcp · Created: 2026-10-14
- **Migrated → story 49-2 (2026-10-15)**: Task 0 of `49-2-graph-wide-gap-rollup.md` owns the fix and the real-SQLite test.

> src/mcp/plugins/maintenance/tools/crmSummary.ts:32,53,77 filter on e.entity_type = 'Contact', but the entities table names that column 'type' (src/database/migrations/20251001000000-create-kg-core-tables.ts:11). SQLite raises 'no such column', the try/catch swallows it and returns 0, so crm-summary always reports 0 orphans and 0 missing-info contacts. crmSummary.test.ts mocks prepare(), so the test never runs the SQL. Story 49-2 (AC4/AC7) tells the dev to lift this SQL verbatim and match its output byte for byte, so fix it here or in 49-2's story before 49-2 starts. Add a real-SQLite test. Found by the 2026-10-14 bmad-sprint-planning readiness gate.

### PersonalFlow-u5z — Tests: pin the engine contract provider-agnostically

- Status: open · Priority: P2 · Type: task · Labels: sync, tests · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`

> Build a contract suite a new connector opts into, driven by the existing FakeGraphDeltaConnector rather than Apple fixtures, and cover the two decision-table cells no test exercises (remote-stamped base with no local record; both absent with no base).
>
> Today a second connector inherits no guarantees, only fixtures. Flipping syncDecisionTable.ts:47 to COPY_REMOTE_TO_LOCAL would write a null payload every run and pin the cursor, and no current test fails.
>
> Sites: syncDecisionTable.ts:43-47,78, SyncEngine.decision-table.test.ts, fixtures/FakeGraphDeltaConnector.ts. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

### PersonalFlow-u7a — Tests: multi-source coverage for the status and conflict repos

- Status: open · Priority: P2 · Type: task · Labels: sync, tests · Created: 2026-09-19
- Parent: `PersonalFlow-9ik`

> Add two-source cases: getBySource, countBySource, tombstone and deleteRow on SyncStatusRepository, and one-open-conflict-per-source-ident on SyncConflictRepository with the SAME ident under two sources.
>
> Source scoping is only ever exercised with apple, and tombstone and deleteRow are executed by no test found. Loosening a WHERE source clause passes every current test but would let one account sweep another.
>
> Sites: SyncStatusRepository.ts:46-171, SyncConflictRepository.ts:106-133. Report: .scratch/bmad-review-apple-sync-outlook-foundation.md

## Closed (20)

| ID                   | Title                                                                                 | Closed     | Reason                                                                                                |
| -------------------- | ------------------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------- |
| `PersonalFlow-tht.1` | 3.1: Text search for contacts                                                         | 2026-02-08 | Closed                                                                                                |
| `PersonalFlow-tht.2` | 3.2: Semantic search across knowledge graph                                           | 2026-02-08 | Code review passed. Core functionality complete with 57 tests.                                        |
| `PersonalFlow-tht.3` | 3.3: Cmd+K command palette                                                            | 2026-02-08 | Code review passed. ESLint max-lines fixed. 45 tests passing.                                         |
| `PersonalFlow-tht.4` | 3.4: View last interaction date                                                       | 2026-02-08 | All tasks complete. 31 tests passing.                                                                 |
| `PersonalFlow-tht.5` | 3.5: Traverse knowledge graph for connections                                         | 2026-02-08 | Code review passed. Path caching and timeout implemented.                                             |
| `PersonalFlow-tht.8` | 3.8: Recent and frequent navigation                                                   | 2026-02-08 | Implementation complete. Recent and frequent navigation working.                                      |
| `PersonalFlow-tht.7` | 3.7: View relationship chain between entities                                         | 2026-02-09 | Code review approved - all ACs verified, 31 tests passing                                             |
| `PersonalFlow-tht.6` | 3.6: Explore 2nd and 3rd degree connections                                           | 2026-02-09 | Story 3.6 completed per sprint-status.yaml                                                            |
| `PersonalFlow-tht.9` | 3.9: Save relationship paths                                                          | 2026-02-09 | Story 3.9 completed per sprint-status.yaml                                                            |
| `PersonalFlow-tht`   | Epic 3: Search & Discovery                                                            | 2026-02-09 |                                                                                                       |
| `PersonalFlow-3xs`   | MCP find-duplicates always fails: calls nonexistent DuplicateDetectionService methods | 2026-10-05 | Fixed in PR #909 (merged a1cd72f3): find-duplicates runs runFullScan with persist:false               |
| `PersonalFlow-sbc`   | MCP get-network always fails: relationshipService.getRelations is not a function      | 2026-10-05 | Fixed in PR #909 (merged a1cd72f3): get-network uses getEntityRelations and skips attribute relations |
| `PersonalFlow-tks`   | fix(oauth): Gmail refresh adopt storeIfGeneration (PR #935 Tier0)                     | 2026-10-14 | Gmail refreshTokens uses storeIfGeneration; mid-refresh tests green on PR #935                        |
| `PersonalFlow-8u6`   | fix(linkedin): harden findOrCreateCompany name match (PR #934 Tier0)                  | 2026-10-14 | Hardened findOrCreateCompany on PR #934; tests green                                                  |
| `PersonalFlow-8v6`   | fix(consent): Tier0 #929 Gmail codes + grandfather decode + wiring pin                | 2026-10-14 | Tier0 #929 fixes landed on fix/epic-62-retro-hardening                                                |
| `PersonalFlow-4bw`   | fix(consent): Tier0 #928 e2e remount + status load deps                               | 2026-10-14 | Tier0 #928 tRef + e2e anchor landed                                                                   |
| `PersonalFlow-4a6`   | test(deps): raise CVE floors on PR #936                                               | 2026-10-14 | duplicate bead                                                                                        |
| `PersonalFlow-jbg`   | chore(deps): Tier1 #936 CVE floors raised                                             | 2026-10-14 | CVE floors raised on PR #936                                                                          |
| `PersonalFlow-rlb`   | fix(deps): Tier1 #937 dotenv override + claim accuracy                                | 2026-10-14 | dotenv override + claim/ADR fixes on PR #937                                                          |
| `PersonalFlow-a0r`   | fix(ui): Tier1 #938 TanStack v9 sorting/select-all + tests                            | 2026-10-14 | Select-all AllRows APIs + filter/remount/manualSorting tests on #938                                  |
