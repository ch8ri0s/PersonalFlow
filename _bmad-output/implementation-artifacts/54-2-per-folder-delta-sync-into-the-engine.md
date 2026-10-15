# Story 54.2: Per-Folder Delta Sync into the Engine

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user with a connected Microsoft account,
I want my Outlook contacts to appear and stay current in PersonalFLOW,
so that Outlook becomes a live freshness source.

**Epic context:** Story 54.1 delivered the connection (OAuth, tokens, connector card). Story 54.2 is where **contacts actually flow in**. It builds an `OutlookSyncConnector` that implements the **Epic 53 `SyncConnector` interface** (`src/services/kg/sync/SyncConnector.types.ts`), enumerates contact folders, walks each folder's Microsoft Graph **delta query**, translates delta pages into the engine's `(created|updated|deleted, ident, payload)` `ConnectorEvent` stream, and runs the shared `SyncEngine` — landing contacts as **Outlook source records in the raw layer** (Epic 52.1) that flow through the 52.3 matcher for cross-source aggregation. Resync/`410`/photos are Story 54.3; write-back is 54.4.

**Audience:** Backend (Electron main). New Graph HTTP client, connector, local store, delta-token store, auto-sync scheduler, one migration, engine wiring. A thin renderer touch for a manual "Sync now" button and progress. No renderer sync logic.

**The single most important property (ADR-E2):** the shared `SyncEngine` is **frozen**. `OutlookSyncConnector` plugs into `SyncEngine.run(connector)` **without editing any file under `src/services/kg/sync/`**. Epic 53 Story 53.3 already proved the engine against a `FakeGraphDeltaConnector` fixture (replays, `@removed`, `410` mid-stream, resync-from-empty) precisely so 54.2 drops in the real connector and passes the same scenario matrix. If the real connector needs something the engine can't provide, that is an ADR-E2 escalation — do NOT fork the engine.

**Hard dependencies (delivered by prior epics — verify they exist before starting):**

- Epic 53: `SyncEngine`, `SyncConnector`/`LocalStore`/`ConnectorEvent`/`RawRecord` types, `SyncStatusRepository`, `sync_status` table, the `FakeGraphDeltaConnector` contract fixture + `graph-delta.contract.test.ts`.
- Epic 52.1: the raw **source-record layer** write API (per (person × connector) records with provenance) — the Outlook `LocalStore` writes here. Epic 52.3: the Fellegi-Sunter matcher that aggregates cross-source records into the golden view at read.
- Story 54.1: `OutlookOAuthService.getValidAccessToken(integrationId)` (auto-refresh, single-flight), the connected `Integration` entity, the registered `OutlookConnector`.

**Scope boundary (still read-only v1, still Graph-only):** `Contacts.Read` scope only (no write scope — 54.4). Only `graph.microsoft.com` for data. NO EWS / Outlook-REST (NFR-AR9). No webhooks (FR-AR22) — polling only.

## Acceptance Criteria

1. **AC1 — Contact folders enumerated and tracked via `contactFolder: delta` (FR-AR22).** On each sync the connector enumerates the user's contact folders: the **default** contacts folder (`GET /me/contacts/delta`) PLUS each custom contact folder discovered via `GET /me/contactFolders` (and tracked incrementally with `GET /me/contactFolders/delta` so new/deleted folders are picked up between runs). One `deltaLink` is persisted **per folder** (default folder counts as one folder).

2. **AC2 — Per-folder delta walk with `@odata.nextLink` paging and one persisted `deltaLink` per folder (FR-AR22).** Each folder syncs via its delta endpoint (`GET /me/contacts/delta` for the default folder, `GET /me/contactFolders/{id}/contacts/delta` for custom folders). The connector follows `@odata.nextLink` through all pages, then persists the terminal `@odata.deltaLink` as that folder's cursor. Next run resumes from the stored `deltaLink`. Exactly ONE opaque cursor string per folder is stored — no page cursors persisted.

3. **AC3 — Delta shapes translate into the engine's `ConnectorEvent` stream (53.1 contract).** The connector's `listChanges(sinceToken?)` yields `ConnectorEvent { kind, ident, remoteRef?, remoteVersion?, payload? }`:
   - **create** (full resource) → `{ kind: 'created', ident: <Graph contact id>, remoteRef: <folderId>, remoteVersion: <changeKey>, payload: <normalized contact> }`;
   - **update** (id + changed props) → `{ kind: 'updated', … }` (fetch/merge as needed to produce a full `RawRecord`);
   - **`@removed` tombstone** → `{ kind: 'deleted', ident: <id> }` (identifier only);
   - `ident` is the stable Graph contact **`id`**; `remoteVersion` is the Graph **`changeKey`** (stored now so Story 54.4 write-back echo-suppression has it).

4. **AC4 — Idempotent upsert by Graph `id`; replays converge; `@removed` applies as tombstone (FR-AR22, FR-AR23).** Graph guarantees **no ordering and entity repeats** ("your application must be prepared for replays"). Running a delta stream that repeats/replays entities converges to identical state with zero extra writes (the engine's `(source, ident)` upsert + content-hash change-detection handles this — the connector must NOT add its own dedup logic). `@removed` propagates as a tombstone and GCs the status row. This is exactly the `graph-delta.contract.test.ts` scenario matrix — the real connector must pass it.

5. **AC5 — Folder moves (remove+add) do not duplicate contacts.** A contact moved between folders surfaces as `@removed` in the old folder's delta and `created` in the new folder's delta. Because the engine keys on a flat `(source='outlook', ident=<Graph id>)` space (folder id folded into `remoteRef`, per 53.3 Open Q3), a stable Graph `id` across the move yields one entity, not two. **Verify the Graph `id` is stable across a folder move** — if Graph mints a new `id` on move (it can, for some mailbox types), fall back to content-hash convergence + the 52.3 matcher and surface the risk (Open Questions). Pin a folder-move test.

6. **AC6 — Contacts land as Outlook source records via the raw layer (FR-AR24); matcher aggregates.** The engine's `LocalStore` for Outlook writes each contact to the **raw source-record layer** (52.1) as the `outlook` connector's own record (keyed by Graph `id`; store `folder_id` + `change_key`), with provenance — **never** spread-merging onto a merged/golden contact (`{...incoming, ...existing}` is the stale-data-wins bug — project-context). Deletes write tombstones, never silent row removal. The 52.3 matcher recomputes cross-source aggregation at read; existing KG read paths keep working.

7. **AC7 — Throttle budget respected: ≤4 concurrent per mailbox, `Retry-After` honored on 429/503 (NFR-AR5).** The Graph HTTP client enforces **≤4 concurrent requests** per mailbox and honors the `Retry-After` header on `429 Too Many Requests` and `503 Service Unavailable` (exponential backoff with jitter as fallback when no `Retry-After`). The Graph mailbox budget is ~10,000 req / 10 min — the concurrency cap + backoff keeps well under it. Assert via a fake-transport test that a scripted 429 with `Retry-After: 2` delays and retries, and that concurrency never exceeds 4.

8. **AC8 — Sync triggers: interval + app-focus + manual "Sync now" — no webhooks (FR-AR22).** Syncs fire on (a) a background **interval** (an `OutlookAutoSyncScheduler` mirroring `CalendarAutoSyncScheduler`, default ~15 min, only when connected + auto-sync enabled), (b) **app-focus** (a debounced trigger on Electron `BrowserWindow` `'focus'`), and (c) a **manual "Sync now"** IPC action from the connector card. **No webhooks / Graph subscriptions** — polling only (webhooks need a public HTTPS endpoint, impractical for desktop; FR-AR22).

9. **AC9 — Engine untouched (ADR-E2).** `OutlookSyncConnector` runs on `SyncEngine.run(connector)` with **zero modifications** to `src/services/kg/sync/*`. Prove it: the connector passes the `graph-delta.contract.test.ts` scenario matrix (or a connector-level equivalent) with the shared engine unmodified. If a gap appears, escalate — do not branch the engine for Outlook.

10. **AC10 — Read-only: no write-back, no photos, no resync-hardening in this story.** `OutlookSyncConnector.upload`/`deleteRemote` are required by the `SyncConnector` interface but MUST be inert in v1 read-only: throw a typed `NotSupportedInReadOnlyMode` error (or no-op that never writes to Graph) with a `TODO(Story 54.4)` — do NOT silently succeed (zombie-feature anti-pattern). Contact **photos** (`/photo/$value`) are Story 54.3. Full `410`/`syncStateNotFound` **resync hardening** is Story 54.3 — 54.2 handles the happy-path delta walk and normal empty-token initial sync; a mid-stream `410` may be handled minimally here but the hardened, tested resync path is 54.3.

## Tasks / Subtasks

- [ ] **Task 1 — Graph HTTP client (throttle-aware)** (AC: 2, 7)
  - [ ] 1.1 Create `src/plugins/outlook/services/graph/OutlookGraphClient.ts` (commercial license) — a raw `fetch` client mirroring `src/plugins/gmail/services/gmailApiClient.ts`. Base `https://graph.microsoft.com/v1.0`. Injects the access token from `OutlookOAuthService.getValidAccessToken(integrationId)` (auto-refresh on 401 once).
  - [ ] 1.2 Concurrency limiter: ≤4 in-flight requests per mailbox (a small semaphore/queue). `Retry-After`-aware retry on 429/503; exponential backoff + jitter fallback. Surface a typed error for non-retryable failures.
  - [ ] 1.3 `getPaged(url)` helper: GET a delta/collection URL, return `{ value: [], nextLink?, deltaLink? }` from `@odata.nextLink`/`@odata.deltaLink`. Do NOT persist page cursors — only the terminal `deltaLink` (AC2).

- [ ] **Task 2 — Delta-token store + migration** (AC: 1, 2)
  - [ ] 2.1 Create a migration `src/database/migrations/<timestamp>-create-outlook-delta-tokens.ts` (timestamp AFTER `20260609000000`; SPDX `EUPL-1.2` — it is connector-agnostic storage, mirror the calendar-sync-state migration `20260417000000-add-calendar-sync-state.ts`). Table `outlook_delta_tokens` keyed by `(integration_id, folder_id)` with columns `delta_link TEXT`, `folder_display_name TEXT`, `last_synced_at DATETIME`, `created_at`/`updated_at`. Use `db.exec()` for DDL (MEMORY.md); `down()` drops the table. Forward-only.
  - [ ] 2.2 Create `src/plugins/outlook/services/OutlookDeltaTokenStore.ts` (commercial) over `IDatabaseAccess` — `getFolders(integrationId)`, `getDeltaLink(integrationId, folderId)`, `upsert(integrationId, folderId, deltaLink, displayName)`, `deleteFolder(integrationId, folderId)`, `deleteAll(integrationId)`. Mirror `SqliteCalendarSyncStateStore.ts` / `AppleSyncStateRepository.ts` conventions (Zod-validated inputs, snake_case columns, `INSERT … ON CONFLICT(integration_id, folder_id) DO UPDATE` — the composite PK provides the UNIQUE constraint; MEMORY.md).
  - [ ] 2.3 **Do NOT store the delta token in a `sync_status` column** — per 53.1 Open Q1 the per-source cursor is connector-owned state. `sync_status` is the engine's base-snapshot table; the `deltaLink` is Outlook connector state.

- [ ] **Task 3 — `OutlookSyncConnector implements SyncConnector`** (AC: 3, 4, 5, 9, 10)
  - [ ] 3.1 Create `src/plugins/outlook/sync/OutlookSyncConnector.ts` (commercial) implementing `SyncConnector` from `src/services/kg/sync/SyncConnector.types.ts`: `source = 'outlook'`, `listChanges(sinceToken?)`, `upload`, `deleteRemote`, `getNewToken()`, `capabilities`. Constructor takes `OutlookGraphClient`, `OutlookDeltaTokenStore`, the contact-normalizer, and the connected `integrationId`.
  - [ ] 3.2 `listChanges`: for each folder (enumerate per AC1), resume from stored `deltaLink` (or empty for initial), walk pages, translate each delta entry into a `ConnectorEvent` (AC3). Fold `folderId` into `remoteRef`; `ident = Graph id`; `remoteVersion = changeKey`. Yield lazily (`async *`). After a folder's terminal `deltaLink` is reached, stage it for persistence via `getNewToken()`/post-run hook (persist only after the engine reports a non-aborted run — mirror 53.1 Task 5.6).
  - [ ] 3.3 Contact normalizer (`src/plugins/outlook/sync/outlookContactMapper.ts`): map a Graph `contact` resource → the raw `RawRecord` shape the engine hashes (names, emailAddresses[], businessPhones/homePhones/mobilePhone, companyName, jobTitle, etc.), lowercased/trimmed emails, digit-only phones — matching the normalization the engine's `contentHash` expects (do NOT re-implement hashing; just produce the normalized record). Store `folder_id`, `change_key`, `graph_id` for the source record.
  - [ ] 3.4 `upload`/`deleteRemote`: inert in read-only v1 (AC10) — throw typed `NotSupportedInReadOnlyMode` with `TODO(Story 54.4)`. `capabilities = { resyncFromEmptyToken: true }`.

- [ ] **Task 4 — Outlook `LocalStore` over the raw source-record layer** (AC: 6)
  - [ ] 4.1 Create `src/plugins/outlook/sync/OutlookLocalStore.ts` (commercial) implementing the engine's `LocalStore` (53.1) for Outlook: reads/writes the `outlook` connector's raw source records (52.1, FR-AR24), keyed by Graph `id`, storing `folder_id` + `change_key`.
  - [ ] 4.2 Writes go through the 52.1 raw-layer API **with provenance** — never `{...incoming, ...existing}`; never mutate another connector's record or a merged/golden contact. Deletes create tombstones (project-context: deletion is an event).
  - [ ] 4.3 Verify the 52.1 API supports per-connector keyed upsert for `outlook` (hard dependency). If missing, that is a 52.1 gap to escalate, not a workaround here.

- [ ] **Task 5 — Compose connector + engine; auto-sync triggers** (AC: 8, 9)
  - [ ] 5.1 At the Outlook plugin composition root (`src/plugins/outlook/index.ts`), build `SyncEngine({ statusRepo: SyncStatusRepository, localStore: OutlookLocalStore, sink: <conflict sink from 53.2> })` and run it with `OutlookSyncConnector`. **No engine edits** (AC9). Depend on the EUPL `SyncEngine`/`SyncConnector` types from `src/services/kg/sync/` (allowed — engine is shared; connector is the Outlook translator).
  - [ ] 5.2 Create `src/plugins/outlook/services/OutlookAutoSyncScheduler.ts` (commercial) mirroring `CalendarAutoSyncScheduler` — interval poll (default `poll_ms ~ 900_000`), gated by connected + auto-sync-enabled setting; `start()`/`stop()`/`isRunning()`.
  - [ ] 5.3 App-focus trigger: subscribe to Electron `BrowserWindow` `'focus'` (via the host — check how the app exposes window focus; the plugin may need a small host hook or `ctx.electron`), debounced, to fire a "sync now". Manual "Sync now" via an `outlook:sync` IPC channel from the connector card.
  - [ ] 5.4 Concurrency guard: a sync-in-progress flag so interval + focus + manual triggers can't stack overlapping runs for the same mailbox.

- [ ] **Task 6 — IPC + renderer "Sync now" + progress** (AC: 8)
  - [ ] 6.1 Add `outlook:sync` (manual) and `outlook:getSyncStatus` (last sync per folder, counts) channels via `registerOutlookHandlers` (extend the 54.1 handler file). Update the registration-count test + IPC contract snapshot.
  - [ ] 6.2 Renderer: a "Sync now" button + last-sync display on the Outlook connector card (i18n keys; a11y). Progress events sent via `webContents.send('outlook:sync:progress', …)` mirroring `gmail:scan:progress`.

- [ ] **Task 7 — Tests** (AC: 1–10)
  - [ ] 7.1 `tests/unit/plugins/outlook/OutlookGraphClient.test.ts` — paging (`nextLink` → `deltaLink`), 429 `Retry-After` honored, 503 backoff, concurrency ≤4 (fake transport counting in-flight), 401 → single token-refresh retry.
  - [ ] 7.2 `tests/unit/plugins/outlook/OutlookSyncConnector.test.ts` — delta→`ConnectorEvent` mapping (create/update/`@removed`), `ident=Graph id`, `remoteVersion=changeKey`, lazy iteration, per-folder deltaLink persisted only after non-aborted run, `upload`/`deleteRemote` throw `NotSupportedInReadOnlyMode`.
  - [ ] 7.3 `tests/unit/plugins/outlook/OutlookLocalStore.test.ts` — writes route to the `outlook` raw source record with `folder_id`+`change_key`; no cross-connector mutation; no spread-merge; deletes tombstone.
  - [ ] 7.4 `tests/unit/plugins/outlook/OutlookDeltaTokenStore.test.ts` — per-folder upsert/get, ON CONFLICT idempotency.
  - [ ] 7.5 **Contract re-use (AC9):** drive `OutlookSyncConnector` through the Epic 53 `graph-delta.contract.test.ts` scenario matrix (replays, `@removed` tombstone propagation, idempotent convergence, folder-move no-dup) with the shared `SyncEngine` unmodified. This is the ADR-E2 proof.
  - [ ] 7.6 Folder-move no-duplicate test (AC5); throttle test (AC7); trigger-dedup test (overlapping interval+focus+manual don't double-run, AC8). Native-module-free; mock `fetch`/transport, `IDatabaseAccess`, the raw-layer API. Frozen-clock discipline (no wall-clock sync decisions). Explicit `.sort()` comparators (S2871).

## Dev Notes

### Runs on the engine — do not reinvent sync

The vdirsyncer decision table, content-hash change detection, StorageEmpty rail, per-item commit, and idempotent convergence are ALL in the Epic 53 engine. `OutlookSyncConnector` is a **translator**: Graph delta pages in → `ConnectorEvent` out. It has NO decision logic, NO dedup, NO conflict handling — the engine owns all of that. The connector's only jobs: enumerate folders, walk deltas, honor throttling, persist per-folder `deltaLink`, map Graph shapes to the normalized `RawRecord`. If you find yourself writing "if both changed…" logic in the connector, stop — that belongs to the engine.

### Graph delta specifics (get these exactly right)

- **Endpoints:** default folder `GET /me/contacts/delta`; custom folders `GET /me/contactFolders/{id}/contacts/delta`; folder tracking `GET /me/contactFolders/delta`. All under `https://graph.microsoft.com/v1.0`.
- **Paging:** follow `@odata.nextLink` until the response carries `@odata.deltaLink`; persist that as the folder cursor. One opaque string per folder.
- **Change shapes:** creates = full resource; updates = `id` + at least the changed props (you may need the full record for hashing — decide: refetch by id, or treat partial as the record and let content-hash + next full sync converge; refetch is simpler/correct, costs a request — factor into the throttle budget); deletes = `"@removed": { "reason": "deleted" }` with the `id`.
- **Replays are guaranteed:** no ordering, entities repeat. Idempotency is non-negotiable — the engine handles it via `(source, ident)` upsert; the connector must not fight it.
- **`$expand` of extended properties on delta is broken** and **photos do NOT come through delta** — photos are Story 54.3 (separate `/photo/$value`). Do not try to `$expand` in the delta query.
- **Throttling:** ~10,000 req / 10 min / mailbox, 4 concurrent. Serialize where possible; honor `Retry-After`. Photo fetches (54.3) must be serialized.

### Reuse map

- **Graph client shape:** mirror `src/plugins/gmail/services/gmailApiClient.ts` (raw fetch, token injection, error handling). Add the concurrency limiter + `Retry-After` handling Gmail doesn't need.
- **Delta-token store:** mirror `src/plugins/calendar/services/SqliteCalendarSyncStateStore.ts` + the `20260417000000-add-calendar-sync-state.ts` migration — the closest existing "persist an opaque sync cursor per resource" precedent.
- **Auto-sync scheduler:** mirror `src/plugins/calendar/services/CalendarAutoSyncScheduler.ts` (interval, enabled-gate, connected-gate). Add app-focus + manual triggers.
- **Repository conventions:** `AppleSyncStateRepository.ts` (Zod, snake_case, `this.db.prepare(sql).get/all/run`, `logger` on error).
- **Engine + fixtures (shared, EUPL):** `src/services/kg/sync/SyncEngine.ts`, `SyncConnector.types.ts`, `SyncStatusRepository.ts`; the contract fixture `tests/unit/services/kg/sync/fixtures/FakeGraphDeltaConnector.ts` + `contract/graph-delta.contract.test.ts` (from Epic 53) — the Outlook connector is judged against these.
- **Do NOT touch:** `src/services/kg/sync/*` (ADR-E2), Gmail/LinkedIn/Apple/Calendar plugins, the 52.1 raw-layer internals (use its API).

### Identity: Graph `id` vs folder move (the sharp edge)

The clean model is a flat `(source='outlook', ident=Graph id)` space (53.3 Open Q3), folder folded into `remoteRef`. This works IF the Graph contact `id` is stable across a folder move. It usually is for a single mailbox, but move semantics can vary. Mitigations already in place: content-hash convergence (a moved contact with identical content won't produce a spurious conflict) + the 52.3 matcher (cross-source/duplicate aggregation). Pin a folder-move test; if `id` proves unstable, the matcher is the safety net, not new connector logic. Flag in Open Questions.

### changeKey now, for 54.4 later

Store the Graph `changeKey` as `remoteVersion` on every event and as `change_key` on the source record **now**, even though read-only v1 doesn't use it. Story 54.4 write-back echo-suppression compares the `changeKey` its own PATCH returned against incoming delta entries (Graph has no `transactionAuthor`). Capturing it in 54.2 means 54.4 needs no re-sync/backfill.

### Naming / conventions

- Commercial license header on all `src/plugins/outlook/**` files; EUPL-1.2 on the migration (connector-agnostic storage).
- snake_case DB/source-record fields + Zod (`folder_id`, `delta_link`, `change_key`, `graph_id`, `integration_id`); camelCase TS methods.
- IPC channels bare `outlook:*` (per-plugin convention — NOT `kg:*`).
- Files under `src/plugins/outlook/sync/`, `.../services/graph/`, `.../services/`.

### Testing strategy

- Native-module-free: mock `fetch`/transport, `IDatabaseAccess`, `getValidAccessToken`, the raw-layer API. No real Graph calls.
- The **contract re-use test (AC9/7.5)** is the headline — it proves ADR-E2 (engine untouched). Reuse Epic 53's `graph-delta.contract.test.ts` rather than writing a parallel harness.
- Throttle + trigger-dedup assertions via call counts / fake timers, never wall-clock timing (project-context no-wall-clock ethos).
- Blocking unit suite; no `--coverage` on blocking renderer tests.

### What this story does NOT do (PR-review clarity)

- ❌ No write-back, no `Contacts.ReadWrite`, no real `upload`/`deleteRemote` — Story 54.4.
- ❌ No contact **photos** (`/photo/$value`) — Story 54.3.
- ❌ No hardened `410`/`syncStateNotFound` resync path with mid-stream token-expiry integration test — Story 54.3 (54.2 covers normal empty-token initial sync + normal delta resume).
- ❌ No per-connector sync-health UI readout (that's 53.6's readout extended in 54.3).
- ❌ No engine edits (ADR-E2). No new `sync_status` columns.
- ❌ No webhooks / Graph change subscriptions.

### Project Structure Notes

Files to CREATE:

- `src/plugins/outlook/services/graph/OutlookGraphClient.ts` (commercial)
- `src/plugins/outlook/services/OutlookDeltaTokenStore.ts` (commercial)
- `src/plugins/outlook/services/OutlookAutoSyncScheduler.ts` (commercial)
- `src/plugins/outlook/sync/OutlookSyncConnector.ts` (commercial)
- `src/plugins/outlook/sync/OutlookLocalStore.ts` (commercial)
- `src/plugins/outlook/sync/outlookContactMapper.ts` (commercial)
- `src/database/migrations/<timestamp>-create-outlook-delta-tokens.ts` (EUPL-1.2)
- Tests under `tests/unit/plugins/outlook/` (Task 7)

Files to UPDATE:

- `src/plugins/outlook/index.ts` — construct + wire the connector/engine/scheduler; register `outlook:sync`/`outlook:getSyncStatus` channels.
- `src/plugins/outlook/handlers/outlookHandlers.ts` — add sync channels.
- `src/renderer/src/ipc/clients/` — extend the `outlook:*` typed client.
- The Outlook connector card / `useSettingsLogic.ts` — "Sync now" + last-sync display.
- `src/renderer/src/i18n/locales/en.json` + `fr.json` — sync-related keys.
- Handler registration-count test + IPC contract snapshot.

NO file under `src/services/kg/sync/` modified (ADR-E2).

### References

- Epic source: `_bmad-output/planning-artifacts/epics/epic-54-outlook-contacts-sync.md` § "Story 54.2: Per-Folder Delta Sync into the Engine" (lines 724–738); FR-AR22 (67), FR-AR23 (69), FR-AR24 (70), NFR-AR5 (127), NFR-AR9 (131), ADR-E2 (252).
- Graph delta research (authoritative): `docs/05-implementation/2026-07-02-reference-implementations-contact-sync.md` §2 "Outlook: Microsoft Graph delta query" (99–107) and cross-cutting invariants #1/#3 (122–124).
- Engine + `SyncConnector`/`LocalStore`/`ConnectorEvent` contract: `_bmad-output/implementation-artifacts/53-1-two-way-sync-engine-with-base-snapshot-status-db.md` (AC3 interface, AC4 decision table, Task 5.6 token-persist-after-run).
- Contract fixture the connector must pass: `_bmad-output/implementation-artifacts/53-3-provider-contract-fixtures-engine-proven-against-both-shapes.md` (AC1 `FakeGraphDeltaConnector`, resync-first, flat-ident Open Q3); fixture path `tests/unit/services/kg/sync/fixtures/FakeGraphDeltaConnector.ts`, test `tests/unit/services/kg/sync/contract/graph-delta.contract.test.ts`.
- Apple connector-on-engine precedent (same shape, different provider): `_bmad-output/implementation-artifacts/53-5-apple-connector-on-the-engine-o-changes-sync.md` (LocalStore over raw layer, connector-owned token store, `getNewToken` persistence, ADR-E2 no-engine-edits).
- Reuse: `src/plugins/gmail/services/gmailApiClient.ts` (HTTP client), `src/plugins/calendar/services/SqliteCalendarSyncStateStore.ts` + `src/database/migrations/20260417000000-add-calendar-sync-state.ts` (per-resource cursor store), `src/plugins/calendar/services/CalendarAutoSyncScheduler.ts` (interval scheduler), `src/plugins/apple-contacts/repositories/AppleSyncStateRepository.ts` (repo conventions).
- Story 54.1 outputs: `_bmad-output/implementation-artifacts/54-1-connect-a-microsoft-365-account.md` (`OutlookOAuthService.getValidAccessToken`, `OutlookConnector`, `outlook:*` channels, plugin at `src/plugins/outlook/index.ts`).
- Project rules: `_bmad-output/project-context.md` (never spread-merge; deletion is a tombstone; no wall-clock in sync decisions; snake_case IPC + Zod; native-module-free tests; import leaf modules; S2871 comparator).

## Previous Story Intelligence (from 54.1)

_Updated 2026-10-06 against what 54.1 actually shipped (commit `0e540262e`; spec `spec-54-1-connect-a-microsoft-365-account.md`). This replaces the pre-implementation notes, which described files and channels that do not exist. The calendar overlap (DW-2) is closed: `CalendarAccountResolver` now ignores Outlook integrations without `Calendars.Read`, so setting `MICROSOFT_CLIENT_ID` for this story's testing no longer breaks calendar sync. Expect the Calendar plugin to log "Microsoft connector registered" while listing no Microsoft calendar account. That is correct: there is still no Microsoft calendar connect flow (`src/plugins/calendar/index.ts:327-356`)._

- **What exists:**
  - Plugin and lifecycle: `src/plugins/outlook/index.ts` (`OutlookPlugin`, rollback, `registeredChannels`, keychain-aware `healthCheck`). The connector registers only when `MICROSOFT_CLIENT_ID` is set.
  - OAuth: `services/oauth/OutlookOAuthService.ts` — `getValidAccessToken(integrationId)` has single-flight refresh via oauth-core `OAuthTokenProvider`, and it is **consent-gated**: it returns `{success:false, code:'CONSENT_REQUIRED'|'CONSENT_UNAVAILABLE'}`, which sync must treat as "skip, not error". Tokens live in oauth-core `OAuthTokenStore` under `personalflow-outlook-oauth`.
  - Connector: `OutlookConnector.ts` implements `IDataConnector` directly (no `BaseDataConnector`), with every capability `false` and `fetchData` returning an honest "not available yet". 54.2 turns those on.
  - Channels: `outlook:startOAuth`, `outlook:getStatus` (with `configured`), `outlook:disconnect`, plus the `outlook:oauth:completed` event. The event name is the `OUTLOOK_OAUTH_COMPLETED_EVENT` constant in `src/shared/ipcChannelAllowlist.ts`. There is no `completeOAuth` channel.
- **Strict plugin boundary (owner decision, 2026-10-06).** `src/plugins/outlook/**` has ZERO imports from `src/services/**` or `src/repositories/**`, type-only included. `tests/unit/plugins/outlook/outlook-boundary.test.ts` enforces this and has **no** whitelist. Shared sync-engine types and helpers must reach the plugin through `src/plugins/core`: type-only re-exports in `core/types.ts` (allowed by `types-purity.test.ts`), or a runtime bridge module like `core/activationConsent.ts`. Do NOT add a `src/services/kg/sync/*` whitelist.
- **Activation consent is live (Epic 62).** `outlook` is a consent-gated integration type end to end. Sync entry points must call `getValidAccessToken` (gated) and never read the keychain directly. Disconnect leaves the activation consent in place.
- **Delete synced data is this story's job** (owner decision, 2026-10-06). 54.1 deliberately shipped no "delete synced Outlook data" control because no Outlook source record could exist yet. The epic AC "disconnect … offers deletion of synced source records" lands here, with the first writer, along with `'outlook'` in `SourceConnector`.
- **No-EWS guard covers all of `src/`.** The boundary test bans EWS / Outlook-REST hosts anywhere in `src/`, and allows only `login.microsoftonline.com` / `graph.microsoft.com` in the outlook tree. 54.2's Graph URLs must keep it green.
- **`Contacts.Read` only.** Do not touch the scope (`upload`/`deleteRemote` stay inert).
- **Keychain-aware status pattern.** Reuse `hasStoredCredentials` / `reconcileMissingCredentials` before syncing.
- **Known 54.1 residuals that 54.2 makes live:**
  - One `Integration` entity is reused across different Microsoft accounts. Detect an account change (`user_id`) before keying delta cursors or provenance on the integration id.
  - A refresh that fails with `OAUTH_REAUTH_REQUIRED` does not yet reconcile the entity. 54.2 is the first caller of refresh.
- **`changeKey` capture decided.** Store it now (54.2) so 54.4 write-back echo suppression has it without a backfill.

## Open Questions for Architect (resolve before merging the story PR)

1. **Update deltas: refetch full record, or hash the partial?** Graph update deltas carry `id` + changed props only. Refetching the full contact by `id` gives a correct `RawRecord` for content-hashing but costs one request per update (throttle budget). Alternative: treat the partial as the record and rely on the next full delta + content-hash convergence. (Recommended: refetch — correctness over a modest request cost, well within the 10k/10min budget; revisit if update volume is high.)
2. **Graph `id` stability across folder moves (AC5).** Confirm whether the Graph contact `id` survives a folder move for the target mailbox types. If not, the 52.3 matcher is the dedup safety net. (Recommended: rely on flat-ident + matcher; pin the folder-move test; document the residual risk.)
3. **App-focus trigger plumbing.** The Outlook plugin needs an Electron `BrowserWindow` `'focus'` signal. Is there a host hook the plugin can subscribe to, or does `ctx.electron`/a new capability need extending? (Recommended: a small host focus-event hook shared by connectors, not a per-plugin `BrowserWindow` reach — keeps the plugin boundary clean.)
4. **`sink` for conflicts.** 54.2 wires `SyncEngine` with the 53.2 conflict sink. Confirm the read-only Outlook path can still produce conflicts (local edit vs remote change on the same source record) and should route to the same Review Inbox — or whether read-only-v1 conflicts are simply "remote wins" until write-back (54.4) exists. (Recommended: route to the Review Inbox; a read-only source can still disagree with a local edit.)

## Dev Agent Record

### Agent Model Used

bmad-build (2026-10-09, an abandoned session; commit never pushed). Landed and reviewed by Claude Opus 5.5 via bmad-review, 2026-10-14/15.

### Debug Log References

- Governing spec, triage and run log: `spec-54-2-per-folder-delta-sync-into-the-engine.md` (its owner decisions win over this story file: manual "Sync now" only, automatic triggers deferred; Apple-parity provisioning plus one dedup sweep after a first sync; one source per account, `outlook:<Graph user id>`).
- bmad-review 2026-10-14 (adversarial + edge-case-hunter + verification-gap) on the commit rebased onto dev: 26 findings → 21 actions; 8 confirmed, 2 plausible, 6 out of scope, 5 refuted.

### Completion Notes List

- Review follow-up, TDD, each fix mutation-checked (the fix reverted or mutated → its test fails):
  - B4: a sync broadcasts `kg:change` for `company` as well as `contact`.
  - B5: the phone dedup key is the stored E.164 form, so one number in two formats makes one Phone.
  - B11: a run is bound to its account: a disconnect or account switch mid-run fails it with no cursor saved.
  - B13: the unread `last_completed_at` run field is gone.
  - B14: quarantined items are reported as not retried.
  - B15: a non-default folder that answers 404 on a full pass is skipped only when Graph confirms it is gone.
  - B18: `getPaged` rejects a repeated `nextLink` and caps a walk at 100,000 pages.
  - Extra hardening: a stored cursor holding an empty link heals with a walk from empty.
  - B19, B20, B21: pins for the default-folder 404, the missing-deltaLink guards and the cursor pass-through.
- Deferred (deferred-work.md): B6 first-sync sweep gate, B7 later-run dedup, B8 sweep visibility, B9 singular email/phone blocking keys, B10 PII in the create-failure log. B17 (nested folders, cross-run moves) is in Story 54.3's spec.

### File List

See the commit; the review follow-up touched `src/plugins/outlook/{services/graph/OutlookGraphClient.ts,sync/OutlookSyncConnector.ts,sync/OutlookSyncRunner.ts}`, `src/electron/initialization/contactSyncWiring.ts`, `src/services/kg/integrations/contactSync/contactSyncEntityResolver.ts`, `src/renderer/src/{components/settings/panels/OutlookSyncSection.tsx,components/settings/panels/hooks/useOutlookSync.ts,ipc/operations/outlookOperations.ts,i18n/locales/en.json,i18n/locales/fr.json}`, and their tests.
