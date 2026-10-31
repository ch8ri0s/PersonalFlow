# Story 54.3: Resync-First Hardening + Photos

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user whose sync token expires (as Microsoft guarantees it will),
I want recovery to be invisible,
so that token loss never means duplicates or data loss.

**Epic context:** Story 54.2 delivered the happy-path per-folder delta walk. Story 54.3 **hardens** it: token expiry (`410 Gone` / `syncStateNotFound`) becomes an **invisible full resync** through the engine's reconciliation (zero duplicates, zero data loss — proven by an integration test that expires the token mid-stream), contact **photos** are fetched as separate serialized `/photo/$value` requests only for changed contacts, per-folder **sync health** surfaces in the connector readout (from Story 53.6), and a **long offline gap** is proven to be just a longer delta walk or a resync. Write-back is still Story 54.4.

**Audience:** Backend (Electron main) — hardening the 54.2 connector + Graph client, adding photo fetch, extending the sync-health readout. A thin renderer touch for the sync-health display. No engine edits (ADR-E2).

**The single most important property (FR-AR23):** **initial sync == resync == post-410 recovery — the same code path.** Microsoft _guarantees_ token expiry; it is not an edge case. Resync must be **pure reconciliation** — upsert by stable Graph `id` + **guarded mark-and-sweep** (guarded by the StorageEmpty rail so a de-auth glitch can't mass-delete) — **never wipe-and-reimport**, which would destroy local-only KG data. Epic 53 Story 53.3 already proved this on the shared engine with the `FakeGraphDeltaConnector` (`410` mid-stream, resync-from-empty, zero-dup/zero-loss, StorageEmpty distinction). 54.3 maps the **real** Graph `410`/`syncStateNotFound` to the same engine resync sentinel and proves it end-to-end against the live connector shape.

**Hard dependencies:** Story 54.2 (`OutlookSyncConnector`, `OutlookGraphClient`, `OutlookDeltaTokenStore`, `OutlookLocalStore`, engine wiring). Epic 53: the engine's resync path + the `dropEverything`/resync sentinel seam (53.3 AC4/AC5) + StorageEmpty rail (53.1 AC7). Story 53.6: the per-connector sync-health readout to extend.

**Scope boundary:** still read-only v1 (`Contacts.Read`), Graph-only (`graph.microsoft.com`, no EWS — NFR-AR9). Photos use `GET /me/contacts/{id}/photo/$value` (Graph) — still no EWS, no webhooks.

## Acceptance Criteria

1. **AC1 — `410 Gone` / `syncStateNotFound` → full-resync path, same code path as initial sync (FR-AR23).** When a delta request returns `410 Gone` (with a fresh empty-token URL in the `Location` header) or the body signals `syncStateNotFound`, the connector: (a) clears that folder's stored `deltaLink` (`OutlookDeltaTokenStore.deleteFolder` / reset), (b) emits the engine's **resync sentinel** (the `dropEverything`-equivalent from 53.3 AC4/AC5) so the engine runs its reconciliation path, (c) re-enumerates that folder from an **empty token** (full delta). The initial-sync path (empty token) and the post-410 path execute the **same** `SyncEngine.run` reconciliation branch — no separate "reimport" routine (assert via the shared spy the 53.3 `resync-first.contract.test.ts` uses).

2. **AC2 — Resync produces zero duplicates and zero data loss (FR-AR23).** After a token loss + full re-enumeration, the final state has **zero duplicate entities** and **zero data loss**: remote-matched contacts converge by stable Graph `id` (upsert, not re-create); **local-only KG data survives** (guarded mark-and-sweep only sweeps records the `outlook` source claims to own, never local-only or other-connector records). Verified by an integration test that seeds state (including a local-only contact with no Outlook counterpart), expires the token **mid-stream**, resyncs, and asserts no dup / no loss / local-only survives.

3. **AC3 — Resync does NOT trip the StorageEmpty rail (53.3 AC5).** A legitimate `410`/resync (which transiently looks like "the folder returned a fresh full list") is distinguishable from the StorageEmpty glitch (NFR-AR4): the resync sentinel tells the engine "full enumeration follows — this is expected", so it proceeds; a genuine "folder went empty while status non-empty and NO resync signal" still aborts. Reuse the exact seam 53.3 built — do NOT invent an Outlook-specific bypass.

4. **AC4 — Contact photos fetched separately, serialized, only for changed contacts.** Photos do NOT come through the delta feed. For each contact the delta flags as **created or updated** (not tombstoned, not unchanged), the connector fetches `GET /me/contacts/{id}/photo/$value` as a **separate, serialized** request (concurrency 1 for photos — never parallel; they count against the throttle budget). A missing photo (`404`) is a normal no-op (many contacts have none), not an error. The photo is stored on / associated with the Outlook **source record** (not spread onto a golden contact). Photos are fetched only after the contact's delta record is reconciled (don't fetch a photo for a contact that failed to import).

5. **AC5 — Photo fetch respects the throttle budget and never blocks the delta walk (NFR-AR5).** Photo requests are queued and drained serially behind the delta sync, honoring `Retry-After` on 429/503 like all Graph requests (reuse the 54.2 `OutlookGraphClient` limiter). A large photo backlog must not stall or fail the contact-data sync — photos are a best-effort secondary pass; a photo-fetch failure is logged and retried next run, never aborts the contact sync.

6. **AC6 — Sync health appears in the per-connector readout (extends 53.6).** The per-connector sync-health readout (last sync per folder, token/cursor state, pending conflicts — seeded by Story 53.6) shows Outlook: **last successful sync per folder**, whether each folder's `deltaLink` is present/expired (token state), pending conflict count, and last-resync timestamp/reason if a resync occurred. i18n + a11y (NFR-AR6). This is a readout, not new sync logic.

7. **AC7 — A long offline gap is just a longer delta walk or a resync — proven by test (FR-AR23).** The app being closed for weeks results in either (a) a longer delta walk (the stored `deltaLink` still valid → many pages) or (b) a `410` → resync (token expired while offline) — both converge with no dup / no loss. A test scripts a large accumulated backlog (many pages) AND a token-expired-while-offline scenario and asserts convergence for both. No special "we were offline a long time" branch — it falls out of AC1/AC2.

8. **AC8 — Engine untouched (ADR-E2).** All resync behavior runs on the **unmodified** shared engine via the 53.3 resync sentinel. `src/services/kg/sync/*` is NOT edited. The Outlook connector maps `410`/`syncStateNotFound` to the existing sentinel — if the engine can't express the resync, that's a 53.3 gap to escalate (it should not be — 53.3 built this seam for exactly Graph `410`).

## Tasks / Subtasks

- [ ] **Task 1 — Detect `410`/`syncStateNotFound` and emit the resync sentinel** (AC: 1, 3, 8)
  - [ ] 1.1 In `OutlookGraphClient` (from 54.2), classify `410 Gone` and `syncStateNotFound` (body/error code) as a typed, non-fatal `DeltaTokenExpired` result carrying the fresh empty-token URL from the `Location` header when present.
  - [ ] 1.2 In `OutlookSyncConnector.listChanges`, on `DeltaTokenExpired` for a folder: clear that folder's `deltaLink` via `OutlookDeltaTokenStore`, emit the engine's **resync sentinel** (the 53.3 `dropEverything`-equivalent event/flag on the `ConnectorEvent` stream), then re-enumerate the folder from empty token. Per-folder — one folder's expiry does not force a resync of others.
  - [ ] 1.3 Ensure the sentinel routes through the **same** `SyncEngine.run` reconciliation branch as an initial sync (AC1). Do NOT add an Outlook resync routine — reuse the engine's path (AC8).

- [ ] **Task 2 — Resync correctness: zero dup / zero loss** (AC: 2, 7)
  - [ ] 2.1 Confirm `OutlookLocalStore`'s mark-and-sweep is **guarded**: on resync it only tombstones `outlook` source records the current full enumeration did NOT re-list (and only for folders that actually resynced), never local-only or other-connector records. This is the engine's contract (53.3) — verify the Outlook `LocalStore` honors it; do not sweep beyond the `outlook` source scope.
  - [ ] 2.2 Upsert by stable Graph `id` (never re-create) so replays/resync converge (54.2 AC4 already establishes this; 54.3 re-verifies under resync).

- [ ] **Task 3 — Contact photos (serialized, changed-only)** (AC: 4, 5)
  - [ ] 3.1 Create `src/plugins/outlook/services/graph/OutlookPhotoFetcher.ts` (commercial) — given a set of changed contact ids, fetch `GET /me/contacts/{id}/photo/$value` **serially** (concurrency 1) via the 54.2 `OutlookGraphClient` (reusing its `Retry-After` handling). `404` → no photo (no-op). Return `{ id, photoBytes | null, contentType }`.
  - [ ] 3.2 Collect the "changed contact ids" from the reconciled delta run (created/updated only — exclude tombstones + unchanged). Run the photo pass **after** contact reconciliation (AC4), as a best-effort secondary pass that never aborts the contact sync (AC5).
  - [ ] 3.3 Store the photo on the Outlook **source record** (via the 52.1 raw-layer API — an avatar/photo field or blob associated with the source record). Verify how contact photos/avatars are represented in the KG today (search for existing avatar/photo handling — Apple/Gmail may already import photos); reuse that representation rather than inventing one. Never spread the photo onto a golden/merged contact.
  - [ ] 3.4 Photo failures are logged + retried next run (queue/flag on the source record: `photo_synced_at` / `photo_pending`), never fatal.

- [ ] **Task 4 — Sync-health readout for Outlook** (AC: 6)
  - [ ] 4.1 Extend the per-connector sync-health readout (Story 53.6's seed) to include Outlook: per-folder last-sync, `deltaLink` present/expired, pending conflict count, last-resync reason/timestamp. Source this from `OutlookDeltaTokenStore` (+ the engine's conflict store from 53.2). Read-only aggregation — no new sync logic.
  - [ ] 4.2 Renderer: surface the readout on the Outlook connector card / detail dialog (i18n keys, a11y checklist). Reuse whatever component 53.6 introduced for the Apple readout if generic.

- [ ] **Task 5 — Tests** (AC: 1–8)
  - [ ] 5.1 `tests/integration/plugins/outlook/outlook-resync.integration.test.ts` — expire the token **mid-stream** (`410` after N pages), assert resync converges: zero duplicates, zero data loss, **local-only KG contact survives**, and initial==post-410 take the same reconciliation branch (shared spy, mirroring 53.3 `resync-first.contract.test.ts`).
  - [ ] 5.2 `tests/unit/plugins/outlook/OutlookSyncConnector.resync.test.ts` — `410`/`syncStateNotFound` → clears folder `deltaLink`, emits resync sentinel, re-enumerates from empty; per-folder isolation (one folder's expiry doesn't resync others); StorageEmpty NOT tripped by resync but IS tripped by a genuine empty-without-signal (AC3).
  - [ ] 5.3 `tests/unit/plugins/outlook/OutlookPhotoFetcher.test.ts` — serial (concurrency 1) fetch, `404`→no-op, `Retry-After` honored, only changed ids fetched, photo failure non-fatal + retried-next-run flag set.
  - [ ] 5.4 `tests/unit/plugins/outlook/outlook-long-offline-gap.test.ts` (AC7) — large accumulated backlog (many pages) converges; token-expired-while-offline → resync converges. Both no-dup/no-loss.
  - [ ] 5.5 Sync-health readout test — per-folder last-sync/token-state/conflicts render correctly.
  - [ ] 5.6 Native-module-free; mock `fetch`/transport, `IDatabaseAccess`, raw-layer API. Frozen-clock (no wall-clock decisions). Reuse Epic 53's `graph-delta.contract.test.ts` assertions for the resync scenarios so behavior stays contract-locked. Explicit `.sort()` comparators (S2871).

## Dev Notes

### Resync is already solved by the engine — 54.3 just wires the real trigger

53.3 built and proved the resync-first path on the shared engine: `dropEverything`/resync sentinel → pure reconciliation → zero dup / zero loss, distinguishable from StorageEmpty. 54.3's job is to map the **real** Graph signals (`410 Gone`, `syncStateNotFound`) to that existing sentinel. There is NO new resync algorithm here. If you find yourself writing reconciliation logic in the Outlook connector, stop — reuse the engine path (AC8).

### Graph `410` mechanics

- A delta request against a stale `deltaLink` returns **`410 Gone`** with a **fresh URL in the `Location` header** (that URL restarts the delta with an empty token) or the body carries **`syncStateNotFound`**. Either → full resync for that folder.
- Clear the folder's stored `deltaLink`, resync from empty, persist the new terminal `deltaLink` after a non-aborted run (same persist-after-run rule as 54.2).
- **Initial sync IS a resync** (both start from empty token) — you already have the code path from 54.2's initial sync; 54.3 makes `410` route into it.

### Photos: separate, serialized, best-effort

- `GET /me/contacts/{id}/photo/$value` returns raw image bytes (or `404` if none). NOT in the delta feed; `$expand` on delta is broken.
- **Serialize** photo requests (concurrency 1) — they're the easiest way to blow the throttle budget if parallelized. Drain them behind the contact sync.
- Fetch **only** for created/updated contacts (delta-flagged as changed) — never re-fetch unchanged contacts' photos every run.
- Best-effort: a photo failure never aborts the contact sync; flag + retry next run. Contact data is the product; photos are a nice-to-have.
- Reuse the existing KG photo/avatar representation (Apple/Gmail import may already handle contact photos — check before inventing storage).

### Reuse map

- **Resync sentinel + StorageEmpty seam:** the engine's `dropEverything`/resync flag from `_bmad-output/implementation-artifacts/53-3-…md` (AC4/AC5) and `src/services/kg/sync/SyncConnector.types.ts`. Map `410` to it.
- **Graph client + throttling:** the 54.2 `OutlookGraphClient` (reuse its `Retry-After`/backoff/concurrency limiter for photos).
- **Delta-token store:** the 54.2 `OutlookDeltaTokenStore` (`deleteFolder`/reset on `410`).
- **Sync-health readout:** Story 53.6's per-connector readout component + the 53.2 conflict store.
- **Resync assertions:** Epic 53's `tests/unit/services/kg/sync/contract/resync-first.contract.test.ts` + `graph-delta.contract.test.ts` (shared-spy same-path proof, zero-dup/zero-loss).
- **Do NOT touch:** `src/services/kg/sync/*` (ADR-E2), other plugins.

### Naming / conventions

- Commercial license header on all `src/plugins/outlook/**` files.
- snake_case DB/source-record fields (`photo_synced_at`, `photo_pending`, `last_resync_at`, `resync_reason`); camelCase TS methods.
- IPC bare `outlook:*`.
- Files under `src/plugins/outlook/services/graph/`, `.../sync/`.

### Testing strategy

- The **mid-stream token-expiry integration test (AC2 / 5.1)** is the headline FR-AR23 proof — it must assert zero dup, zero loss, AND local-only survival AND same-code-path. Reuse the 53.3 shared-spy technique.
- Native-module-free; mock transport + DB + raw-layer. No real Graph. Frozen-clock.
- Photo serialization asserted by call-order/count, never wall-clock timing.
- Blocking unit suite for the connector tests; the resync integration test goes in the blocking integration path (it's deterministic with a scripted transport).

### What this story does NOT do (PR-review clarity)

- ❌ No write-back, no `Contacts.ReadWrite` — Story 54.4.
- ❌ No engine edits (ADR-E2) — resync reuses the 53.3 seam.
- ❌ No new sync algorithm — pure reuse of the engine reconciliation path.
- ❌ No webhooks. No EWS. No `$expand` on delta.
- ❌ No new `sync_status` columns (delta tokens stay in `outlook_delta_tokens` from 54.2).

### Project Structure Notes

Files to CREATE:

- `src/plugins/outlook/services/graph/OutlookPhotoFetcher.ts` (commercial)
- Tests under `tests/unit/plugins/outlook/` + `tests/integration/plugins/outlook/` (Task 5)

Files to UPDATE:

- `src/plugins/outlook/services/graph/OutlookGraphClient.ts` — classify `410`/`syncStateNotFound` as `DeltaTokenExpired`.
- `src/plugins/outlook/sync/OutlookSyncConnector.ts` — map `DeltaTokenExpired` → resync sentinel + folder deltaLink reset + re-enumerate; collect changed-ids for the photo pass.
- `src/plugins/outlook/sync/OutlookLocalStore.ts` — verify guarded mark-and-sweep on resync; store photo on the source record.
- `src/plugins/outlook/index.ts` — wire the photo pass after reconciliation; wire the sync-health readout.
- The per-connector sync-health readout (from 53.6) + its renderer component — add Outlook.
- `src/renderer/src/i18n/locales/en.json` + `fr.json` — sync-health + photo keys.

NO file under `src/services/kg/sync/` modified (ADR-E2).

### References

- Epic source: `_bmad-output/planning-artifacts/epics/epic-54-outlook-contacts-sync.md` § "Story 54.3: Resync-First Hardening + Photos" (lines 740–753); FR-AR22 (67), FR-AR23 (69), NFR-AR4 (126), NFR-AR5 (127), NFR-AR6 (128), NFR-AR9 (131), ADR-E2 (252).
- Graph `410`/resync + photos research: `docs/05-implementation/2026-07-02-reference-implementations-contact-sync.md` §2 "Outlook: Microsoft Graph delta query" (103–105: `410`/`syncStateNotFound`, photos separate, initial==resync) and cross-cutting invariant #3 resync-first (124).
- Resync seam the connector maps onto: `_bmad-output/implementation-artifacts/53-3-provider-contract-fixtures-engine-proven-against-both-shapes.md` (AC4 same-code-path, AC5 StorageEmpty distinction, Open Q1 explicit `dropEverything` sentinel). Fixtures: `tests/unit/services/kg/sync/contract/resync-first.contract.test.ts`, `graph-delta.contract.test.ts`.
- StorageEmpty rail: `_bmad-output/implementation-artifacts/53-1-two-way-sync-engine-with-base-snapshot-status-db.md` (AC7).
- Sync-health readout seed: `_bmad-output/implementation-artifacts/53-6-retire-the-applescript-scan-cutover-and-state-migration.md` (per-connector last-sync/token-state/pending-conflicts readout).
- Story 54.2 outputs (extended here): `_bmad-output/implementation-artifacts/54-2-per-folder-delta-sync-into-the-engine.md` (`OutlookGraphClient`, `OutlookSyncConnector`, `OutlookDeltaTokenStore`, `OutlookLocalStore`, engine wiring, `outlook_delta_tokens`).
- Project rules: `_bmad-output/project-context.md` (deletion is a tombstone; never wipe-and-reimport; guarded mark-and-sweep; no wall-clock; native-module-free tests; never spread-merge photos onto golden contact).

## Previous Story Intelligence (from 54.2, chaining 54.1)

- **The connector, Graph client, token store, local store, and engine wiring exist (54.2).** 54.3 extends them: add `410` classification to `OutlookGraphClient`, resync-sentinel emission to `OutlookSyncConnector`, a `OutlookPhotoFetcher`, and sync-health aggregation. No new engine wiring beyond what 54.2 stood up.
- **`changeKey`/`folder_id`/`graph_id` are already on source records (54.2 AC6).** The photo pass and sync-health readout read from the same source records — no new schema beyond photo flags.
- **Throttle client already honors `Retry-After` and caps concurrency at 4 (54.2 AC7).** Photos reuse it at concurrency 1. Do not build a second HTTP client.
- **Flat `(source='outlook', ident=Graph id)` space + 52.3 matcher are the identity model (54.2 AC5).** Resync upserts by the same `id`; the matcher remains the cross-source dedup net. Folder-move + resync interplay: a resync re-lists all folders, so a moved contact re-lands under its current folder with the same `id` — no dup.
- **Read-only still holds.** `upload`/`deleteRemote` stay inert (54.2 AC10); 54.3 adds no write path. Photo fetch is a GET.
- **Contract fixtures are the behavior lock.** 54.2 proved the connector against `graph-delta.contract.test.ts`; 54.3 adds the resync/long-offline scenarios reusing 53.3's `resync-first` assertions. Keep behavior contract-locked — the engine must stay unmodified.

## Open Questions for Architect (resolve before merging the story PR)

1. **Photo storage representation.** Where do contact photos/avatars live in the KG today (Apple/Gmail import)? Reuse that (source-record blob, an observation, an avatar URL/field) vs. add an Outlook-specific store? (Recommended: reuse the existing avatar representation on the source record; add only `photo_synced_at`/`photo_pending` flags for retry.)
2. **`410` mid-multi-folder-walk semantics.** If folder B's delta returns `410` while folder A synced cleanly, resync ONLY folder B (per AC1 per-folder isolation) — confirm the engine's per-source status handles a partial-source resync without tripping StorageEmpty for the whole `outlook` source. (Recommended: per-folder resync; the resync sentinel is scoped to the re-enumerated idents, StorageEmpty evaluates the whole source listing which is still non-empty.)
3. **Photo pass cadence.** Fetch photos every sync for changed contacts, or batch/defer to reduce request pressure on large initial syncs? (Recommended: changed-only every run, serialized + best-effort; the initial full sync's photo backlog drains over subsequent runs via the `photo_pending` flag if it can't complete in one pass.)
4. **Sync-health readout genericness.** Is 53.6's readout component generic enough to add an `outlook` connector row, or does it hardcode Apple? (Recommended: generalize once in 53.6-style; if it's Apple-specific, this story generalizes it — flag as a small refactor.)

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (bmad-build dispatch, 2026-10-31). Implemented from `spec-54-3-resync-first-hardening-and-photos.md`, which corrects this story to the 54.2 design (one `sync_cursors` cursor per account source, `isFullResync()` instead of a resync sentinel, no `OutlookDeltaTokenStore` / `OutlookLocalStore`). Where this story and the spec differ, the spec governs.

### Debug Log References

### Completion Notes List

- Resync-first: unchanged engine (`git diff --stat origin/dev -- src/services/kg/sync` empty). The connector reports `resyncReason()` (`token-expired` / `folder-removed`); the runner records it under the `lastResync*` plugin settings.
- Empty-listing guard (owner decision 2): a full pass that lists zero contacts while the source holds live records throws `OutlookEmptyListingError` before the engine writes anything; the run fails with `code: OUTLOOK_EMPTY_LISTING` and the card says nothing was changed.
- Nested folders (owner decision 6): `childFolders` discovery every run; a known folder missing from the tree re-walks the account.
- Photos (owner decisions 3–5): background, serialized, at most 50 per run, after the result; stored fill-only as a ≤96 px JPEG data URI on the source record; `avatar_url` / `photo_change_key` never reach change detection.
- Health readout: `outlook:getSyncHealth` (read-only) in the Outlook detail dialog and the Diagnostics connector list, en + fr.
- Manifest discloses contact photos (en + fr). Detail-page survivorship deferred (deferred-work.md).

### File List

- src/plugins/core/types.ts, src/plugins/core/index.ts
- src/plugins/outlook/services/graph/OutlookGraphClient.ts, OutlookPhotoFetcher.ts (new)
- src/plugins/outlook/sync/OutlookSyncConnector.ts, OutlookSyncRunner.ts, outlookSyncHealth.ts (new)
- src/plugins/outlook/handlers/outlookHandlers.ts, src/plugins/outlook/index.ts
- src/repositories/ContactSourceRecordRepository.ts
- src/services/kg/integrations/contactSync/SourceRecordLocalStore.ts, createContactSyncAccess.ts
- src/services/kg/workflows/survivorship/SurvivorshipService.ts, src/services/kg/workflows/deduplication/merge/strategies/FieldStrategyRegistry.ts
- src/services/kg/privacy/IntegrationManifest.ts
- src/electron/initialization/contactSyncWiring.ts, contactPhotoEncoder.ts (new)
- src/renderer/src/components/settings/panels/OutlookSyncSection.tsx, OutlookSyncHealthBlock.tsx (new), hooks/useOutlookSync.ts, diagnostics/ConnectorSyncHealthList.tsx
- src/renderer/src/ipc/operations/outlookOperations.ts, src/renderer/src/ipc/clients.ts
- src/renderer/src/i18n/locales/en.json, fr.json
- tests (new): tests/integration/outlook-resync.integration.test.ts, tests/unit/plugins/outlook/OutlookPhotoFetcher.test.ts, tests/unit/plugins/outlook/sync/OutlookSyncConnector.resync.test.ts, tests/unit/plugins/outlook/sync/OutlookSyncRunner.hardening.test.ts, tests/unit/services/kg/integrations/contactSync/createContactSyncAccess.photos.test.ts, tests/unit/electron/initialization/contactPhotoEncoder.test.ts
- tests (updated): FakeGraphMailbox (photo + childFolders routes), OutlookGraphClient, OutlookSyncConnector, OutlookSyncRunner, outlookHandlers, OutlookPlugin.lifecycle, outlookContactMapper, IntegrationManifest, SourceRecordLocalStore, ContactSourceRecordRepository, SurvivorshipService, contactSyncWiring, securityConfig, DiagnosticsPanel, OutlookSyncSection tests; IPC contract snapshot
