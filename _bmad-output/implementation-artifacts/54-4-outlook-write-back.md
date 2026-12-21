# Story 54.4: Outlook Write-Back

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user editing contacts in PersonalFLOW,
I want my edits optionally written back to Outlook,
so that both systems converge.

**Epic context:** Stories 54.1–54.3 delivered the **read path** (connect, per-folder delta sync, resync + photos). Story 54.4 turns on the **write path** — the second direction of two-way sync — by activating the engine's **existing upload path** for the Outlook connector. It is **explicitly scoped and gated** (FR-AR47, ADR-43-style readiness gate): opt-in, default **off**, `Contacts.ReadWrite` requested **only at enable-time**, and echo-suppressed via stored `changeKey` comparison (Graph has no `transactionAuthor` equivalent). The engine (Epic 53) already owns the decision table, StorageEmpty rail, conflicts, and the `upload`/`deleteRemote` invocation — 54.4 makes the Outlook connector's inert `upload`/`deleteRemote` (54.2 AC10) real, adds the incremental-consent scope upgrade, and adds echo suppression. **No new sync algorithm.**

**Audience:** Backend (Electron main) — activate the connector's write methods, add the write-scope OAuth upgrade, add `changeKey` echo suppression, wire the engine's upload path. Renderer: an enable-write-back toggle in the Outlook connector settings (default off, clearly labeled).

**Gate (read this — this story does not start until the gate passes):** Per the AC and FR-AR47, write-back opens **only after the read path (54.2/54.3) has been in production long enough to validate sync health** — an Epic-43-style readiness gate (no duplicate storms, no data-loss reports, resync proven in the wild, sync-health readout clean). Confirm the gate is satisfied before implementing. This is a deliberately conservative, reversible feature.

**The single most important property (echo suppression, FR-AR23 direction 2):** PersonalFLOW's own writes to Outlook **must never re-import as remote changes** (infinite ping-pong). Apple solves this with `CNSaveRequest.transactionAuthor`. **Graph has NO transaction-author equivalent.** The Graph analog: record the **`changeKey`** the write's response returned, and on the next delta **skip entries whose `changeKey` matches our own last write** for that `id`. The `changeKey` was already captured on read (54.2 AC3 stores it as `remoteVersion`/`change_key`) — 54.4 adds the write-side capture + skip.

**Hard dependencies:** Stories 54.1 (OAuth service — extended for scope upgrade), 54.2 (`OutlookSyncConnector` with inert `upload`/`deleteRemote`, `OutlookGraphClient`, `OutlookLocalStore`, `change_key` on source records, engine wiring), 54.3 (resync hardening — write-back must survive resync). Epic 53: the engine's **upload path** (`connector.upload`/`deleteRemote` invoked by the decision table), StorageEmpty rail, conflict policies (53.2).

**Scope boundary:** Graph-only (`graph.microsoft.com`), no EWS (NFR-AR9). Write scope `Contacts.ReadWrite` requested ONLY when the user enables write-back; read-only users keep `Contacts.Read`.

## Acceptance Criteria

1. **AC1 — Gated: read path validated in production first (FR-AR47, Epic-43-style gate).** Write-back is implemented only after the read path (54.2/54.3) has run in production long enough to validate sync health (clean sync-health readout, no duplicate/data-loss reports, resync proven). The feature ships **default OFF**; enabling it is a deliberate, reversible user action. Document the gate criteria in the PR (the read-path validation evidence).

2. **AC2 — `Contacts.ReadWrite` requested only at enable-time; default off (FR-AR47).** The Outlook connector requests only `Contacts.Read` until the user explicitly enables write-back. Enabling triggers an **incremental-consent** OAuth re-authorization requesting `Contacts.ReadWrite` (Microsoft supports incremental consent — request the widened scope; the user re-consents in the browser). Until then, no write scope is held. A per-connector setting `outlook.writeBackEnabled` (default `false`) gates all write behavior; disabling it stops writes immediately (and MAY optionally step back to read-only scope on next auth — see Open Questions).

3. **AC3 — Write-back uses the engine's EXISTING upload path (no new sync logic).** When write-back is enabled and the engine's decision table determines a local change must propagate to Outlook (one-side-change → copy; resurrection; delete propagation), the engine calls `OutlookSyncConnector.upload(ident, payload)` / `deleteRemote(ident)` — the same path Apple write-back uses (53.5). 54.4 makes these methods real: `create` = `POST /me/contacts` (or `POST /me/contactFolders/{id}/contacts` for a specific folder), `update` = `PATCH /me/contacts/{id}`, `delete` = `DELETE /me/contacts/{id}`. **No write logic in the connector beyond translating the engine's upload call into a Graph request** and returning `{ remoteRef, remoteVersion }`.

4. **AC4 — Echo suppression via stored `changeKey` (no transaction-author in Graph).** Every write captures the **`changeKey`** from the Graph response (POST/PATCH return the updated resource incl. `changeKey`) and stores it as "our last write's changeKey" for that contact `id`. On the next delta, an entry whose `changeKey` equals our stored last-write `changeKey` for that `id` is **skipped** (not emitted as a `ConnectorEvent`) — it's our own echo. A round-trip test proves it: write via the connector → next `listChanges` yields **zero** events for that write.

5. **AC5 — StorageEmpty rail and conflict policies apply unchanged (53.1/53.2).** Enabling write-back changes nothing about the engine's safety rails: the StorageEmpty rail still aborts a mass-delete glitch; both-sides-changed-different still produces a conflict record routed to the Review Inbox (53.2) with the configured policy (`prefer_local`/`prefer_remote`/`review`); resolving a conflict may now propagate to Outlook via the upload path. No Outlook-specific bypass of the rails.

6. **AC6 — Write failures are isolated and retried; no partial-write corruption.** A failed Graph write (429/503/5xx/network) for one contact is isolated (per-item commit + rollback — 53.1 AC8), logged, and retried next run; it does not block other items or corrupt sync state. `Retry-After`/backoff via the 54.2 `OutlookGraphClient`. A write that partially succeeds (e.g. contact created but changeKey capture failed) must reconcile to a consistent state on the next delta (the created contact re-appears; dedup by `id` prevents a duplicate).

7. **AC7 — Write-back survives resync (54.3 interplay).** A `410`/resync while write-back is enabled must not double-apply or lose local edits: pending local changes are propagated through the engine's upload path after reconciliation; the guarded mark-and-sweep never sweeps a locally-created-not-yet-uploaded record. Echo suppression's stored `changeKey` survives a resync (it's per-`id` state, not per-`deltaLink`). Verified by a test combining resync + a pending local write.

8. **AC8 — Graph-only, no EWS; write endpoints under `graph.microsoft.com` (NFR-AR9).** All write requests hit `https://graph.microsoft.com/v1.0/me/contacts…`. The no-EWS guard test (54.1 AC7b) stays green. No `outlook.office.com/api`, no EWS.

## Tasks / Subtasks

- [ ] **Task 1 — Enable-time scope upgrade (incremental consent)** (AC: 1, 2, 8)
  - [ ] 1.1 Add a per-connector setting `outlook.writeBackEnabled` (default `false`) via `ctx.settings`/`settingsService`. All write behavior gates on it.
  - [ ] 1.2 In `OutlookOAuthService` (from 54.1), add `upgradeToWriteScope(integrationId)` — an incremental-consent re-authorization requesting `Contacts.ReadWrite offline_access openid profile User.Read`. Reuse the existing PKCE loopback flow; on success store the widened scope on the token + `Integration` entity. Read-only users are untouched.
  - [ ] 1.3 IPC: `outlook:enableWriteBack` (runs the scope upgrade + sets the setting) and `outlook:disableWriteBack` (clears the setting; writes stop immediately). Update registration-count test + IPC contract snapshot.

- [ ] **Task 2 — Make `upload`/`deleteRemote` real** (AC: 3, 6, 8)
  - [ ] 2.1 In `OutlookSyncConnector` (from 54.2), replace the inert `upload`/`deleteRemote` (which threw `NotSupportedInReadOnlyMode`) with real implementations **gated on `outlook.writeBackEnabled`** (if disabled, they remain inert — the engine simply won't be given a write-capable connector, OR they throw a clear "write-back disabled" typed error; prefer not wiring the upload path at all when disabled).
  - [ ] 2.2 `upload(ident, payload)`: map the engine's `RawRecord` payload → a Graph contact body (reverse of 54.2's `outlookContactMapper`); `POST /me/contacts` for create (or the contact's folder), `PATCH /me/contacts/{id}` for update. Return `{ remoteRef: <folderId>, remoteVersion: <changeKey from response> }`. Capture the `changeKey` (Task 3).
  - [ ] 2.3 `deleteRemote(ident)`: `DELETE /me/contacts/{id}`. Handle `404` (already gone) as success (idempotent delete).
  - [ ] 2.4 All writes via the 54.2 `OutlookGraphClient` (concurrency cap + `Retry-After`). Per-item failures isolate + retry (AC6) — the engine's per-item commit (53.1 AC8) already provides this; the connector just surfaces typed errors.

- [ ] **Task 3 — Echo suppression via `changeKey`** (AC: 4, 7)
  - [ ] 3.1 On each successful write, store the response `changeKey` as the "last write changeKey" for that contact `id` (a small store: extend the Outlook source record with `our_last_write_change_key`, or a dedicated `outlook_write_echo` table keyed by `(integration_id, graph_id)`). Migration if a new table.
  - [ ] 3.2 In `OutlookSyncConnector.listChanges`, before emitting a `ConnectorEvent` for a delta entry, compare the entry's `changeKey` to the stored last-write `changeKey` for that `id`; if equal, **skip** (our echo) and clear the stored value (one-shot suppression — after we've seen our echo once, subsequent real edits must flow). Do NOT skip on `id` alone (only on matching `changeKey`) — a later genuine remote edit has a different `changeKey` and must import.
  - [ ] 3.3 Echo-suppression state is per-`id` and survives resync (AC7) — do not tie it to `deltaLink` lifetime.

- [ ] **Task 4 — Wire the upload path + conflict/rail passthrough** (AC: 3, 5, 7)
  - [ ] 4.1 At the Outlook plugin composition root, when `outlook.writeBackEnabled`, run `SyncEngine.run` with the write-capable `OutlookSyncConnector` + `OutlookLocalStore` surfacing local changes as the changed side (the engine's decision table drives `upload`/`deleteRemote`). No engine edits (ADR-E2).
  - [ ] 4.2 Conflicts (both-changed-different) route to the 53.2 Review Inbox unchanged; resolving a `review`/`prefer_local` conflict propagates to Outlook via the upload path. StorageEmpty rail unchanged (AC5).
  - [ ] 4.3 Resync interplay (AC7): a locally-created-not-yet-uploaded record is never swept by the guarded mark-and-sweep; pending writes propagate after reconciliation.

- [ ] **Task 5 — Renderer: write-back toggle** (AC: 1, 2)
  - [ ] 5.1 Add an "Enable write-back to Outlook" toggle to the Outlook connector settings/detail dialog — **default off, clearly labeled** as a two-way cloud write (NFR-AR1 opt-in labeling). Enabling calls `outlook:enableWriteBack` (browser re-consent for `Contacts.ReadWrite`); disabling calls `outlook:disableWriteBack`. i18n keys, a11y (`DialogDescription`, switch `aria-label`).
  - [ ] 5.2 Surface write-back status (on/off, last write, write errors) in the sync-health readout (54.3 Task 4).

- [ ] **Task 6 — Tests** (AC: 1–8)
  - [ ] 6.1 `tests/unit/plugins/outlook/OutlookSyncConnector.writeback.test.ts` — `upload` create→`POST`, update→`PATCH`, delete→`DELETE`, returns `{remoteRef, remoteVersion=changeKey}`, gated off when `writeBackEnabled=false`, `404` on delete = success.
  - [ ] 6.2 **Echo-suppression round-trip (AC4):** write via connector (captures `changeKey`) → next `listChanges` yields **zero** events for that write; a subsequent genuine remote edit (different `changeKey`) DOES emit. This is the ping-pong killer — pin it.
  - [ ] 6.3 `tests/unit/plugins/outlook/OutlookOAuthService.writescope.test.ts` — `upgradeToWriteScope` requests `Contacts.ReadWrite`, stores widened scope; read-only users unaffected; disable stops writes.
  - [ ] 6.4 Rails passthrough (AC5): both-changed-different → one conflict to Review Inbox under write-back; StorageEmpty still aborts a mass-delete glitch.
  - [ ] 6.5 Write-failure isolation (AC6): a 429/5xx on one contact retries next run, others unaffected, no state corruption.
  - [ ] 6.6 Resync + pending write (AC7): `410` mid-run with a locally-created record → record not swept, write propagates post-reconciliation, echo suppression survives.
  - [ ] 6.7 No-EWS guard stays green (AC8); write endpoints are `graph.microsoft.com`. Native-module-free; mock transport + DB + raw layer. Frozen-clock. S2871 comparators.

## Dev Notes

### Write-back is the engine's upload path — 54.4 just makes the connector's writes real

53.5 already runs Apple write-back on the engine's upload path (`connector.upload`/`deleteRemote` invoked by the decision table). 54.4 is the Graph equivalent: the engine is identical; only the connector's write methods and the echo-suppression mechanism differ. There is **no new two-way sync logic** — the engine decides _what_ to write; the connector just _does_ the Graph request. Do not re-implement the decision table.

### Echo suppression: `changeKey`, not `transactionAuthor` (the key Graph delta)

- Apple: write with `transactionAuthor: "PersonalFLOW"`, fetch with `excludedTransactionAuthors: ["PersonalFLOW"]` — the platform filters your echoes.
- **Graph has neither.** Your own PATCH/POST comes back in the next delta. The compliant analog (reference doc invariant #4): **record the `changeKey` your write returned; skip delta entries whose `changeKey` matches.** One-shot per write (clear after seeing the echo), per-`id`. A later genuine remote edit has a different `changeKey` → not skipped → imports.
- The `changeKey` for reads is already captured (54.2 AC3, `remoteVersion`/`change_key`). 54.4 adds the write-side capture (`our_last_write_change_key`) and the skip.

### Incremental consent (Microsoft)

- Microsoft supports incremental/dynamic consent: request the wider scope (`Contacts.ReadWrite`) at enable-time; the user re-consents in the browser; the new tokens carry the wider scope. Reuse the 54.1 PKCE loopback flow with the widened scope string. Read-only users never see it.
- Disabling write-back: clear the setting (writes stop). Optionally re-auth back to `Contacts.Read` — but the simplest correct behavior is "hold the wider token, but never write" (Open Questions). Default OFF means no writes regardless of held scope.

### Reuse map

- **Engine upload path + rails + conflicts:** `SyncEngine` (53.1 decision table drives `upload`/`deleteRemote`), StorageEmpty rail (53.1 AC7), conflicts (53.2 Review Inbox). Apple write-back precedent: `_bmad-output/implementation-artifacts/53-5-…md` (upload path, echo-suppression round-trip test shape).
- **Graph client:** the 54.2 `OutlookGraphClient` (POST/PATCH/DELETE via the same throttle-aware client).
- **OAuth:** the 54.1 `OutlookOAuthService` (add `upgradeToWriteScope`).
- **Contact mapper:** reverse of 54.2's `outlookContactMapper` (RawRecord → Graph body).
- **Do NOT touch:** `src/services/kg/sync/*` (ADR-E2), other plugins.

### Naming / conventions

- Commercial license header on all `src/plugins/outlook/**` files; EUPL-1.2 on any new migration.
- snake_case DB fields (`write_back_enabled`, `our_last_write_change_key`, `graph_id`, `integration_id`); camelCase TS methods.
- IPC bare `outlook:*`.
- Product name **PersonalFLOW** in user-facing toggle labels.

### Testing strategy

- The **echo-suppression round-trip (AC4 / 6.2)** is the headline — without it, PersonalFLOW's own writes ping-pong forever. Mirror 53.5's Apple round-trip test shape (write → next listChanges yields zero events for that write).
- Native-module-free; mock transport + DB + raw layer. No real Graph writes. Frozen-clock.
- Rails/conflict passthrough tests confirm write-back doesn't weaken 53.1/53.2 safety.
- The gate (AC1) is a process/PR-evidence item, not a code test — document the read-path validation in the PR.

### What this story does NOT do (PR-review clarity)

- ❌ No engine edits (ADR-E2) — write-back is the engine's existing upload path.
- ❌ No new decision-table/conflict logic — reuse 53.1/53.2.
- ❌ No EWS, no webhooks — Graph writes only.
- ❌ No write-back ON by default — default off, opt-in, reversible.
- ❌ No group/category write-back, no photo write-back (contact fields only in v1 write; scope tightly).

### Project Structure Notes

Files to CREATE:

- `src/plugins/outlook/sync/outlookWriteEchoStore.ts` OR a migration `src/database/migrations/<timestamp>-create-outlook-write-echo.ts` (EUPL-1.2) if a dedicated echo table is chosen (vs. a column on the source record).
- Tests under `tests/unit/plugins/outlook/` (Task 6).

Files to UPDATE:

- `src/plugins/outlook/services/oauth/OutlookOAuthService.ts` — `upgradeToWriteScope`.
- `src/plugins/outlook/sync/OutlookSyncConnector.ts` — real `upload`/`deleteRemote`; `changeKey` capture; echo-skip in `listChanges`.
- `src/plugins/outlook/sync/OutlookLocalStore.ts` — never sweep a not-yet-uploaded local record (AC7).
- `src/plugins/outlook/sync/outlookContactMapper.ts` — add RawRecord → Graph body mapping.
- `src/plugins/outlook/index.ts` — wire the write-capable engine run when enabled; `outlook:enableWriteBack`/`disableWriteBack` channels.
- `src/plugins/outlook/handlers/outlookHandlers.ts` — write-back channels.
- Outlook connector settings/detail dialog + `useSettingsLogic.ts` — write-back toggle; `src/renderer/src/ipc/clients/` typed client.
- `src/renderer/src/i18n/locales/en.json` + `fr.json` — write-back keys.
- Handler registration-count test + IPC contract snapshot.

NO file under `src/services/kg/sync/` modified (ADR-E2).

### References

- Epic source: `_bmad-output/planning-artifacts/epics/epic-54-outlook-contacts-sync.md` § "Story 54.4: Outlook Write-Back" (lines 755–767); FR-AR47 (68), FR-AR23 (69), NFR-AR1 (123), NFR-AR9 (131), ADR-E2 (252).
- Echo-suppression-for-Graph research (authoritative): `docs/05-implementation/2026-07-02-reference-implementations-contact-sync.md` cross-cutting invariant #4 (125: "for Graph, record the `changeKey` your own PATCH returned and skip matching delta entries") + §2 Outlook (99–107).
- Engine upload path + rails + conflicts: `_bmad-output/implementation-artifacts/53-1-…md` (AC4 decision table incl. upload/delete propagation, AC7 StorageEmpty, AC8 per-item commit), `53-2-conflicts-as-first-class-data.md` (Review Inbox, policies).
- Apple write-back precedent (same engine path, `transactionAuthor` analog): `_bmad-output/implementation-artifacts/53-5-apple-connector-on-the-engine-o-changes-sync.md` (AC3 echo-suppression round-trip; `upload`/`deleteRemote`).
- Read-path stories extended here: `54-2-per-folder-delta-sync-into-the-engine.md` (inert `upload`/`deleteRemote`, `change_key` capture, `OutlookGraphClient`, `OutlookLocalStore`, mapper), `54-3-resync-first-hardening-and-photos.md` (resync interplay).
- OAuth to extend: `_bmad-output/implementation-artifacts/54-1-connect-a-microsoft-365-account.md` (`OutlookOAuthService`, PKCE loopback, scope handling).
- Gate precedent (Epic-43-style readiness gate): the epic text ("read path … in production long enough to validate sync health").
- Project rules: `_bmad-output/project-context.md` (no wall-clock; every applied field writes provenance; never spread-merge; opt-in cloud writes clearly labeled — NFR-AR1; native-module-free tests; S2871).

## Previous Story Intelligence (from 54.3, chaining 54.2 → 54.1)

- **The read path is complete and hardened (54.1–54.3).** `OutlookOAuthService` (PKCE), `OutlookSyncConnector` (inert `upload`/`deleteRemote` awaiting THIS story), `OutlookGraphClient` (throttle + `Retry-After`), `OutlookLocalStore` (raw-layer, guarded mark-and-sweep), `OutlookDeltaTokenStore`, resync path, photos. 54.4 flips `upload`/`deleteRemote` from inert to real and adds the write-scope + echo suppression — nothing else structural.
- **`change_key` is already on every source record (54.2 AC3/AC6).** Read-side capture exists; 54.4 adds `our_last_write_change_key` for echo suppression. Minimal new schema.
- **Throttle client handles writes too (54.2 AC7).** POST/PATCH/DELETE reuse the same concurrency-capped, `Retry-After`-honoring client. No second client.
- **Resync is proven and must be survived (54.3).** Echo-suppression state is per-`id` (survives `deltaLink` reset); a locally-created-not-yet-uploaded record must not be swept on resync (AC7).
- **Engine is frozen (ADR-E2) across the whole epic.** 54.2/54.3 touched no engine file; 54.4 must not either — write-back is the engine's _existing_ upload path (proven by Apple in 53.5).
- **Read-only scope was deliberate (54.1/54.2).** Write scope is a separate, gated, opt-in upgrade — do not widen the default scope; do not enable write-back by default.

## Open Questions for Architect (resolve before merging the story PR)

1. **Disable-write-back scope behavior.** On disable, hold the `Contacts.ReadWrite` token but never write (simplest, correct given the setting gate), OR re-auth down to `Contacts.Read` (tighter, but Microsoft incremental consent doesn't cleanly _narrow_ scope without a fresh consent)? (Recommended: hold the token, gate all writes on `outlook.writeBackEnabled=false`; document that the granted scope persists until disconnect.)
2. **Echo store: column vs. table.** `our_last_write_change_key` as a column on the Outlook source record, or a dedicated `outlook_write_echo` table keyed by `(integration_id, graph_id)`? (Recommended: a column on the source record — one fewer table, naturally lifecycle-tied to the contact; add a migration to extend the 54.2 source-record shape if the raw layer allows connector-specific columns, else a small side table.)
3. **Create-in-which-folder.** A new local contact written to Outlook goes to the default contacts folder (`POST /me/contacts`) or a specific folder? Read imported contacts carry a `folder_id`; a net-new local contact has none. (Recommended: default folder for net-new; preserve `folder_id` for updates to already-synced contacts.)
4. **Conflict resolution direction under write-back.** When a `review` conflict resolves `prefer_local`, propagate to Outlook via upload immediately, or on the next sync run? (Recommended: on the next run through the normal decision table — keeps one write path; resolution just updates the local side + base snapshot.)
5. **Gate evidence (AC1).** What concrete signals close the readiness gate (duration in production, sync-health-clean threshold, zero data-loss reports)? Define with the Epic-43 gate owner before opening this story.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
