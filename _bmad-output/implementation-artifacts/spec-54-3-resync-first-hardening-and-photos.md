---
title: 'Story 54.3 — Outlook resync-first hardening, nested folders, contact photos and sync health'
type: 'feature'
created: '2026-10-14'
status: 'done'
final_revision: '5ef1616c30156756e253c03924b4d7b6401bf7a7'
baseline_commit: '274e1ee01579e9561b2b3b294f52e3b1909554db'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-54-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-54-2-per-folder-delta-sync-into-the-engine.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Story 54.2 syncs Outlook contacts, but four gaps remain:

- **Token expiry is not hardened.** Recovery has never been proven on real storage. An empty re-listing after a 410 would tombstone every Outlook link.
- **Nested folders are invisible.** Contacts in nested contact folders are never synced, and a contact moved into one is tombstoned.
- **No photos.** Contact photos are not fetched.
- **No health readout.** The user cannot see the state of the sync.

**Approach:** Build on the 54.2 code; the shared engine stays frozen (ADR-E2). Source of truth: story file `54-3-resync-first-hardening-and-photos.md`, corrected to the 54.2 design:

- one `sync_cursors` cursor per account source;
- `isFullResync()` in place of a "resync sentinel";
- no `OutlookDeltaTokenStore` / `OutlookLocalStore`.

The work:

- Prove initial sync = resync = post-410 recovery on real SQLite, and add the empty-listing guard.
- Walk nested folders.
- Add a serialized, capped, best-effort photo pass, stored fill-only.
- Expose a read-only health readout.

**Owner decisions (Olivier):**

1. One source per Microsoft account (`outlook:<user id>`); any 410/`syncStateNotFound` or removed folder re-walks the whole account (already the 54.2 behavior).
2. **Empty full listing while live records exist → block the run.** It fails before anything is written, nothing is tombstoned, the old cursor is kept, and it retries next run. A genuinely emptied mailbox uses "Delete synced data".
3. **Photos fill gaps only.** An Outlook photo shows only when the contact has no photo from its own properties or from another source.
4. **Photo pass runs after the contact sync,** in the background, at most 50 photos per run. "Syncing…" ends when contacts are done, and a backlog drains over later runs.
5. Photos are stored as a ~96 px JPEG data URI on the Outlook source record (`avatar_url`) and are excluded from change detection.
6. **Walk nested subfolders,** so moves into them stop tombstoning.
7. Contact-detail-page survivorship is deferred. No re-consent prompt; only the manifest disclosure is updated.

## Boundaries & Constraints

**Always:**

- Nothing under `src/services/kg/sync/**` changes (`git diff --stat origin/dev -- src/services/kg/sync` stays empty).
- The strict plugin boundary holds: `src/plugins/outlook/**` imports nothing from `src/services`/`src/repositories`/`electron`.
- Host capabilities are added to `PluginContactSyncAccess` (`src/plugins/core/types.ts`) and implemented in `src/services/kg/integrations/contactSync/`.
- **Change detection never sees photo data.**
  - `SourceRecordLocalStore` strips `avatar_url` and `photo_change_key` from every payload it hands the engine (`list`, `read`, `write` return).
  - On `write` it carries the stored values of both keys over into the persisted payload.
- **Photo pending rule:**
  - A live record is photo-pending when its stored `photo_change_key` differs from its `sync_status.remote_version`, the Graph `changeKey`.
  - `setPhoto` records the change key it was given, including after a 404 (photo `null`).
  - This one rule covers four cases: fetched only for created or updated contacts, never for failed imports, failures retried next run, and no refetch of unchanged photos on a resync.
- **Photo fetch:**
  - `GET /me/contacts/{id}/photo/$value` through the existing `OutlookGraphClient` limiter, retry, timeout and ImmutableId header.
  - Serial, one at a time. A 404 means no photo. Responses over 4 MB are rejected.
  - A throttle (`GraphThrottledError`) ends the photo pass for this run. Any other per-photo error is logged without content and left pending.
  - A failed photo pass never fails or delays the contact sync result.
- **Downscaling** happens host-side through an injected `toJpegDataUri(bytes) → string | null` port: Electron `nativeImage`, longest side 96 px, JPEG. Undecodable bytes → `null`.
- **Survivorship** treats `avatar_url` from connector `outlook` as fill-only: it wins only when neither the contact's stored `avatar_url` nor any other source supplies one. The contact list and search therefore show it only in that case.
- **Nested folders:**
  - On every run, child folders of known folders are discovered via `GET /me/contactFolders/{id}/childFolders` (paged, recursive).
  - A newly found nested folder is walked from empty.
  - A known nested folder that disappears triggers the same full-account re-walk as a removed top-level folder.
  - All cursor links for nested folders live in the same `folders` map.
- **Health readout** (`outlook:getSyncHealth`, read-only) returns:
  - last completed sync time;
  - whether a cursor is stored;
  - the number of folders with a delta link;
  - open conflict count;
  - quarantined count;
  - photos pending;
  - last resync time and reason (`token-expired`/`folder-removed`), persisted by the plugin under `outlook.lastResync*` settings.

  The UI shows these as labelled text, never color alone, in en and fr.

- `OUTLOOK_MANIFEST` discloses contact photos, with en and fr strings.

**Never:**

- No write-back or `Contacts.ReadWrite`; no webhooks; no EWS; no `$expand`.
- No change to the engine, the conflict policies or 54.2's per-account source model.
- No photo bytes in logs.
- No contact-detail-page survivorship change (deferred).

## I/O & Edge-Case Matrix

| Scenario                       | Input / State                                                                        | Expected                                                                                                                                                                                               | Error handling             |
| ------------------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- |
| Mid-stream token expiry        | Incremental run; a folder's delta page answers 410 `syncStateNotFound` after N items | Same run re-walks all folders from empty through `isFullResync()`. Zero duplicates, zero loss, and a KG-only contact with no Outlook record survives. Same engine path as an initial sync (shared spy) | —                          |
| Long offline gap, link valid   | Stored cursor; 2,000 changes over many pages                                         | Converges; one cursor saved                                                                                                                                                                            | —                          |
| Long offline gap, link expired | Stored cursor; every folder answers 410                                              | Full re-walk converges, no duplicates and no loss                                                                                                                                                      | —                          |
| Empty full listing             | Full pass lists 0 contacts while the source holds ≥ 1 live record                    | Run fails before writing; no tombstones; old cursor kept                                                                                                                                               | Error surfaced on the card |
| Genuine StorageEmpty           | Incremental run, remote empty, no resync                                             | Engine aborts (existing rail)                                                                                                                                                                          | —                          |
| Nested folder                  | Contact in `F1/Sub`; then moved `F1` → `F1/Sub`                                      | Synced; the move keeps one record and is not tombstoned                                                                                                                                                | —                          |
| Nested folder removed          | `F1/Sub` deleted                                                                     | Full re-walk; its contacts tombstoned                                                                                                                                                                  | —                          |
| Photo, new contact             | Created contact with a photo                                                         | After the sync result, its record gets a 96 px data URI; card refreshes via `kg:change`                                                                                                                | —                          |
| Photo absent                   | Graph 404                                                                            | `photo_change_key` stored, no `avatar_url`, not refetched until `changeKey` changes                                                                                                                    | —                          |
| Photo throttled                | 429 on the 3rd photo                                                                 | Pass stops; remaining photos stay pending for the next run                                                                                                                                             | Logged                     |
| Photo vs LinkedIn              | Contact already has `avatar_url` from LinkedIn                                       | LinkedIn photo still shown                                                                                                                                                                             | —                          |
| Photo backlog                  | 500 pending                                                                          | 50 per run, drained over later runs                                                                                                                                                                    | —                          |
| Remote update                  | Contact name changes in Outlook                                                      | Name updates; stored photo carried over; engine never sees `avatar_url`                                                                                                                                | —                          |
| Health                         | Any connected account                                                                | Readout shows the fields above; resync reason after a 410                                                                                                                                              | —                          |

</frozen-after-approval>

## Code Map

- **54.2 code to extend:**
  - `src/plugins/outlook/services/graph/OutlookGraphClient.ts`: `GraphGoneError` :66-71, `request()` JSON-only :218-229, Accept :366-367, `getPaged` with cycle guard.
  - `src/plugins/outlook/sync/OutlookSyncConnector.ts`: incremental→full re-walk :242-252, `pass(null)` sets `fullResync` :284, deleted-on-rewalk :300-306, folder planning :317-335, folder failure :374-409.
  - `src/plugins/outlook/sync/OutlookSyncRunner.ts`: run :172-231 (B11 account binding added in review), photo hook after `runSync` :210-214.
  - Cursor helpers: `parseOutlookCursor`/`serializeOutlookCursor` in `src/plugins/outlook/sync/`.
- **Host:**
  - `src/plugins/core/types.ts` `PluginContactSyncAccess` :255-260.
  - `src/services/kg/integrations/contactSync/createContactSyncAccess.ts` :171-204 (cursor saved only on `newToken` :184-186).
  - `SourceRecordLocalStore.ts` (payload hash :74-79, full-replace write :120-136).
  - `src/electron/initialization/contactSyncWiring.ts`: the port wiring and `kg:change`.
- **Repositories:**
  - `ContactSourceRecordRepository` needs a payload-field setter.
  - `SyncStatusRepository` (`remote_version`, `countQuarantined` :343).
  - `SyncConflictRepository.listOpen` :198.
  - `SyncCursorStore`.
- **Engine reference (read-only):**
  - `SyncEngine.ts`: `isFullResync` read :135-141, rail skip :244, `newToken` only when `failed===0` :224-225.
  - `syncEngineState.ts` sweep :208-217.
  - `contentHash.ts`: the volatile-key list :31-49 does not include `avatar_url`.
- **Survivorship:**
  - `src/services/kg/workflows/survivorship/SurvivorshipService.ts` :148-203.
  - `deduplication/merge/strategies/FieldStrategyRegistry.ts` :21-42.
  - Display path: `EntityProjectionService.ts` :76-104 → `entityToContact.ts` :147.
- **Tests:**
  - `tests/unit/plugins/outlook/sync/fakes/FakeGraphMailbox.ts`: `pageSize` :156, `failOn` :305, `expire` :263 (stored next pages ignore `expire`, so use `failOn(/\/fake\/page\//, …)`). No photo or `childFolders` routes yet.
  - Real-SQLite template: `tests/integration/outlook-contact-sync-readback.test.ts` (node-db project).
  - Same-path spy precedent: `tests/unit/services/kg/sync/contract/resync-first.contract.test.ts` :52-83.
- **Health precedent:** `appleSyncHealth.ts` :11-16; renderer `ConnectorSyncHealthList.tsx` :25-30,180-191; `OutlookSyncSection.tsx`.
- **Manifest:** `src/services/kg/privacy/IntegrationManifest.ts` `OUTLOOK_MANIFEST` :159-186 (pinned by `IntegrationManifest.test.ts` and `outlookContactMapper.test.ts` :47-73).
- **IPC pins:** the contract snapshot, `outlookHandlers.test.ts`, `OutlookPlugin.lifecycle.test.ts` channel counts.

## Tasks & Acceptance

**Execution:**

- [x] `OutlookGraphClient.ts` -- binary `getPhoto(contactId): Promise<Uint8Array | null>` (404 → null, 4 MB cap, limiter/retry/timeout reused); `listChildFolders(folderId)` (paged) -- photos, nested folders.
- [x] `OutlookSyncConnector.ts` -- nested-folder discovery each run; `resyncReason()`; empty-full-listing guard (needs the host live-record count, passed in by the runner) -- decisions 2 and 6.
- [x] `src/plugins/core/types.ts`, `createContactSyncAccess.ts`, `SourceRecordLocalStore.ts`, `ContactSourceRecordRepository.ts` -- `liveRecordCount(source)`, `listPhotoPending(source, limit)`, `setPhoto(source, ident, changeKey, bytes|null)`, `getHealth(source)`; payload stripping and carry-over; payload-field setter -- photos and health.
- [x] `contactSyncWiring.ts` -- `toJpegDataUri` via `nativeImage`; `kg:change` after a photo pass that stored something.
- [x] `SurvivorshipService.ts` (+ strategy registry) -- `avatar_url` from `outlook` is fill-only -- decision 3.
- [x] `src/plugins/outlook/services/graph/OutlookPhotoFetcher.ts` (new) + `OutlookSyncRunner.ts` -- background capped photo pass after the result, single-flight; persist last resync time and reason -- decisions 4 and 5.
- [x] `outlookHandlers.ts`, `index.ts`, renderer (`OutlookSyncSection.tsx` health block, `ConnectorSyncHealthList.tsx` Outlook row, `outlookOperations.ts`), en/fr locales, IPC snapshot/count tests -- health readout.
- [x] `IntegrationManifest.ts` + en/fr -- photo disclosure.
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- detail-page survivorship entry.
- [x] Tests:
  - every matrix row;
  - `tests/integration/outlook-resync.integration.test.ts` (real SQLite: mid-stream 410, shared spy, KG-only survivor, long offline gap both variants);
  - `FakeGraphMailbox` photo and `childFolders` routes;
  - hash-exclusion test proving an engine run never attempts an upload after `setPhoto`;
  - the survivorship fill-only test.
- [x] Story file `54-3-…md` + `sprint-status.yaml` -- `review` → `done` together.

**Acceptance Criteria:**

- Given the source tree, when the boundary, types-purity, IPC contract, locale-parity, sprint-status and Apple sync suites run, then they pass, and `src/services/kg/sync` is unchanged.
- Given a connected account with photos, when two consecutive syncs run with no Outlook changes, then the second run makes zero photo requests and applies zero changes.

## Implementation Notes

- **Host surface.** `PluginContactSyncAccess` gained `liveRecordCount`, `listPhotoPending`, `setPhoto`, `getHealth`, plus `notifyPhotosStored(source, count)` — the one-shot `kg:change` after a photo pass that stored something (it reuses the wiring's existing `onContactsChanged` broadcast, so the graph-change ratchet is unchanged).
- **Empty-listing guard.** Thrown by the connector at the end of a full pass (`OutlookEmptyListingError`, `code: OUTLOOK_EMPTY_LISTING`); the engine drains all events before writing, so nothing is written and the cursor is kept. The runner forwards the code and the card shows `integrations.outlook.sync.emptyListing`.
- **Nested folders.** Discovery lists the child folders of every planned folder, the default included, breadth-first. With the default folder known, that tree is the whole mailbox, so a known folder missing from it re-walks the account (`folder-removed`). A `childFolders` 404/410 on an incremental pass re-walks; on a full pass a non-default folder confirmed gone is dropped.
- **Photo pass.** `OutlookPhotoFetcher` stops on throttling (`GraphThrottledError`, or a 429/503 the client's retries could not clear) and on any non-Graph error (no token, account changed); other Graph errors are left pending. A >4 MB photo is rejected (left pending).
- **Survivorship.** `avatar_url` from connector `outlook` is fill-only (`FILL_ONLY_FIELDS`); `photo_change_key` is never projected into the golden view.
- **Health.** Readout combines host counters with the cursor's folder count and the `lastResyncAt` / `lastResyncReason` / `lastResyncSource` plugin settings (a resync recorded for another account is ignored).

## Spec Change Log

## Review Triage Log

Iteration 0 — layers: blind-hunter (BH, 14), edge-case-hunter (EC, 7), verification-gap (VG, 2).

| #    | Finding                                                                                                                  | Verdict | Evidence                                                                                                                                                                                                                                                                                             | Route                 |
| ---- | ------------------------------------------------------------------------------------------------------------------------ | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| BH1  | Persistently failing photos sort first by `remote_id` and starve the 50-per-run backlog                                  | medium  | `listPhotoPending` is `ORDER BY r.remote_id LIMIT ?`; a left-pending failure (spec: "left pending") is re-listed first every run, so the intent's "backlog drains over later runs" fails once ≥50 such idents sort first. Order is free per spec; a non-deterministic order removes the starvation.  | patch (P1)            |
| EC1  | Same as BH1 (PhotoTooLarge / persistent 4xx never recorded)                                                              | medium  | Same root cause as BH1. Recording them as "no photo" would contradict the frozen "any other per-photo error … left pending"; the ordering fix keeps that rule and drains the backlog.                                                                                                                | patch (P1, with BH1)  |
| EC7  | AC "second run zero photo requests" violated by pending failures                                                         | false   | The AC's scenario is a mailbox with photos and no changes, which the integration test covers and passes; failed fetches are a different scenario the frozen intent says to retry.                                                                                                                    | reject                |
| BH2  | Oversized photo without Content-Length is re-downloaded every run                                                        | low     | Real only when Graph omits Content-Length on `/photo/$value`, which it does not do in normal use; fixing needs a new permanent-failure branch. Rare + added complexity.                                                                                                                              | reject                |
| EC2  | Outage / 401 / 5xx keeps the pass going through all 50 photos                                                            | low     | True, but the pass is background, capped at 50 and the frozen intent says non-throttle errors are "logged … left pending"; stopping on them adds branches beyond the spec.                                                                                                                           | reject                |
| BH3  | Undecodable bytes delete an already-stored photo                                                                         | low     | Happens only when the contact's changeKey changed and the new photo is undecodable; the spec defines undecodable → null (no photo). Dropping a stale photo of a changed contact is the specified outcome.                                                                                            | reject                |
| BH4  | Empty-listing guard only catches exactly zero, not partial listings                                                      | false   | Owner decision 2 scopes the guard to an empty full listing; a partial-listing threshold is not part of the intent.                                                                                                                                                                                   | reject                |
| BH5  | A manual sync during a photo pass runs a second `RequestLimiter`                                                         | low     | True (one client per run), but throttling ends the photo pass and the run retries; a shared limiter is new plumbing.                                                                                                                                                                                 | reject                |
| BH6  | Photo pass keeps running after plugin unload                                                                             | low     | After disconnect the bound-token check throws a non-Graph error and ends the pass; `setPhoto` on a deleted record returns false. Residual effect is at most one late `kg:change`.                                                                                                                    | reject                |
| BH7  | `OutlookSyncHealthBlock` shared `mounted` ref lets a stale response overwrite a newer one                                | low     | Cleanup sets the ref false and the next effect sets it true before the old promise settles. Direct correction (per-effect flag, as `OutlookSyncHealthRow` does).                                                                                                                                     | patch (P2)            |
| EC4  | Same as BH7                                                                                                              | low     | Same root cause.                                                                                                                                                                                                                                                                                     | patch (P2, with BH7)  |
| BH8  | Photos-pending count is stale right after a sync                                                                         | low     | True (block reloads on the sync notice, the photo pass starts after); cosmetic and the fix needs a new completion signal.                                                                                                                                                                            | reject                |
| BH9  | Diagnostics shows "sync position expired" for a null/unknown reason                                                      | low     | `ConnectorSyncHealthList` maps every non-`folder-removed` value to `resyncTokenExpired`; the detail block has an unknown key. Direct correction.                                                                                                                                                     | patch (P3)            |
| EC5  | Same as BH9                                                                                                              | low     | Same root cause.                                                                                                                                                                                                                                                                                     | patch (P3, with BH9)  |
| BH10 | Tracking files contradict (task ticked before done; `in-review` vs `review`)                                             | false   | `in-review` is this workflow's spec state and `review` the sprint vocabulary; the remaining fix would edit this build's spec.                                                                                                                                                                        | reject                |
| BH11 | `avatar_url` added to `SINGLE_FIELDS` is a no-op with a misleading comment                                               | low     | `defaultStrategyName` already returns `single` for unlisted fields; the comment implies the merge path enforces fill-only. Fix is a deletion.                                                                                                                                                        | patch (P4)            |
| BH12 | `OUTLOOK_EMPTY_LISTING_CODE` defined twice with no equality check                                                        | medium  | Plugin and renderer each hold a literal; a rename on one side silently turns the blocked-run notice into a generic failure and every test still passes.                                                                                                                                              | patch (P5)            |
| VG2  | Same as BH12 (pre-verified gap)                                                                                          | medium  | Same root cause.                                                                                                                                                                                                                                                                                     | patch (P5, with BH12) |
| BH13 | Inline tombstone SQL duplicates `NOT_TOMBSTONED`; conflict count loads every row                                         | low     | True; the alias differs (`r.`), and open conflicts per source are few. No named harm in everyday use.                                                                                                                                                                                                | reject                |
| BH14 | Resync settings written in three calls; a run failing after a re-walk records nothing                                    | low     | A partial failure needs a settings write to throw mid-sequence; a failed run not recording the resync only leaves the readout one run behind.                                                                                                                                                        | reject                |
| EC3  | An Outlook photo once filled becomes "stored" and blocks later Outlook photo changes                                     | false   | Survivorship is read-time: `ContactWorkflowFacade`, `manualEditSourceRecordTap` and `mergeProvenanceHelpers` keep only provenance, so the Outlook value is never written into `existingProperties` on the sync path. The form-save path is the deferred detail-page item (decision 7).               | reject                |
| EC6  | A folder `contactFolders/delta` lists live but `childFolders` traversal misses is treated as removed → re-walk every run | medium  | `assertKnownFoldersReached` only counts the default folder and traversed children as reached, ignoring `delta.live`; contradictory signals resolve to the destructive path. Removed top-level folders are already caught by `delta.removed`, so counting `delta.live` as reached loses no detection. | patch (P6)            |
| VG1  | `settings: ctx.settings` wiring in `OutlookPlugin` is untested                                                           | medium  | Pre-verified gap: deleting the line leaves every test green and the readout permanently shows no resync.                                                                                                                                                                                             | patch (P7)            |

## Design Notes

**Why `photo_change_key` and not a separate table.** The engine already stores the Graph `changeKey` per ident (`sync_status.remote_version`). Comparing it to the key the photo was fetched under gives "changed-only", "retry failed" and "resync-safe" with no new schema. The cost: `changeKey` may not change when only the photo changes; this is unverified on a live tenant. If it doesn't, a photo-only edit is picked up at the next field edit or resync.

## Verification

**Environment:** this worktree has its own `node_modules` (natives on the Node ABI). Run tests with `npx vitest run <paths>`. Never run `npm install`/`ci`, `npm test*` wrappers or `native-cache-manager`. Stage files by explicit path only.

**Commands:**

- `npm run typecheck` -- expected: 0 errors
- `npx eslint --max-warnings 0 <changed src files>` -- expected: clean
- `npx vitest run tests/unit/plugins tests/unit/services/kg/integrations tests/unit/services/kg/workflows tests/unit/electron tests/unit/components/settings tests/unit/ipc tests/unit/architecture tests/unit/shared tests/unit/services/kg/IntegrationManifest.test.ts` -- expected: all pass
- `npx vitest run tests/integration/outlook-resync.integration.test.ts tests/integration/outlook-contact-sync-readback.test.ts` -- expected: pass
- `node scripts/check-sprint-status.cjs && npm run check:circular && npm run check:components && npm run validate:i18n` -- expected: pass
- `git diff --stat origin/dev -- src/services/kg/sync` -- expected: empty
