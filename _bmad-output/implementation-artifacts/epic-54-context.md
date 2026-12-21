# Epic 54 Context: Outlook Contacts Sync

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Sync Microsoft 365 / Outlook contacts into PersonalFLOW so Outlook becomes a live freshness source alongside Apple, LinkedIn and Gmail. The connector is built on the shared two-way sync engine from Epic 53, using Microsoft Graph per-folder delta queries. It is designed resync-first, respects Graph throttling, uses only Graph (EWS blocking started 2026-10-01), and v1 is read-only. Its main architectural job is to prove the engine is genuinely provider-neutral: Outlook plugs into the frozen core without forking it, and token loss never causes duplicates or data loss.

## Stories

- Story 54.0: Shared Sync Core — Source Scoping (foundation; done)
- Story 54.1: Connect a Microsoft 365 Account
- Story 54.2: Per-Folder Delta Sync into the Engine
- Story 54.3: Resync-First Hardening + Photos
- Story 54.4: Outlook Write-Back (explicitly scoped; deferred until read-path v1 is validated)

## Requirements & Constraints

- **Graph delta only.** Enumerate contact folders through folder delta. Sync each folder through its own contacts delta endpoint, follow `@odata.nextLink` pages, and persist one `deltaLink` per folder. No EWS or Outlook-REST endpoint may appear anywhere in the code.
- **Idempotent upserts by Graph `id`.** Replayed or duplicate entities converge. `@removed` becomes a tombstone. A folder move (remove + add) must not duplicate the contact.
- **Resync is a first-class path.** `410 Gone` (fresh URL in `Location`) and `syncStateNotFound` trigger a full resync. Initial sync and resync are the same code path (empty cursor). Resync is pure reconciliation: upsert by stable source id plus guarded mark-and-sweep, never wipe-and-reimport. Tests must expire the token mid-stream and cover a weeks-long offline gap, with zero duplicates and zero data loss.
- **Throttle budget per mailbox:** at most 10k requests per 10 minutes and at most 4 concurrent requests. Honor `Retry-After` on 429 and 503. Fetch photos as separate, serialized `/photo/$value` requests, and only for contacts the delta flagged as changed.
- **Triggers:** interval polling, app focus, and a manual "Sync now". No webhooks (this is a desktop app).
- **v1 scope is read plus tombstones.** OAuth uses PKCE with the minimal `Contacts.Read` scope. Write-back (54.4) is a separate, gated story. It requests `Contacts.ReadWrite` only when the user enables it, and is off by default.
- **Consent and privacy:** the connection is opt-in, clearly labeled as a cloud connection, revocable and audit-logged. A cancelled or failed OAuth leaves no partial state (no tokens, no half-registered connector). Disconnect revokes local tokens and offers to delete the synced source records.
- **Sync correctness:** idempotent under replay. Wall-clock time never decides a conflict. Tombstones are kept until every target acknowledges them. The StorageEmpty rail blocks mass deletion when a non-empty side suddenly comes back empty.
- **Conventions and gates:** snake_case backend / camelCase frontend; i18n keys plus the a11y checklist for the settings and connector UI; typecheck, lint with 0 warnings, diff coverage, the dedup mutation baseline. New IPC channels update the contract-integrity snapshot and the handler-count test in the same PR.

## Technical Decisions

- **Do not reopen core sync files.** The engine was proven Outlook-shaped through contract fixtures: per-folder deltas, replays, `@removed`, a 410 mid-stream. The Graph connector must pass those same fixture scenarios against its real shape. If a core gap turns up, raise it as a separate foundation story *before* the connector story that needs it. Do not fork the engine inside a connector story.
- **`source` and `connector` are orthogonal (54.0).** `connector` is the provenance key that feeds survivorship priority and same-source matching. It stays a closed union, and Outlook adds `'outlook'`. `source` is the opaque name of a delta stream that `SyncEngine`, `sync_status` and `sync_conflicts` key on, for example `outlook:<accountId>` or `outlook:<accountId>:<folderId>`. Never widen `connector` to carry account or folder ids, because survivorship would silently demote those candidates. Each `source` must match exactly one delta stream's scope of authority. Otherwise a full resync sweeps idents that stream never owned. Since Graph deltas are per folder, per-folder sources are likely.
- **`LocalStore` is bound to one source** in its constructor, and the engine asserts this at run start. Source records are `UNIQUE(source, remote_id)`. Cursors (the Graph `deltaLink`) live in the source-keyed `sync_cursors` table. The core term is "cursor", not "token", so it doesn't get confused with OAuth tokens.
- **Writes land in the raw source-record layer**, one record per person × connector, never directly on merged contacts. From there they flow through the Fellegi-Sunter matcher for cross-source aggregation. Records from the same source are never auto-joined.
- **Conflicts are stored data,** resolved by policy (`prefer_local` / `prefer_remote` / `review`). Conflicts that need review go to the unified Review Inbox. Unresolved conflicts never block later runs. The poison-item quarantine in `sync_status` applies.
- **Plugin boundary:** new code lives in `src/plugins/outlook`. It receives host capabilities through `PluginContext` and never constructs core services. The host owns OAuth, secure storage, settings namespace and DB access. 54.1 sets a stricter bar than the repo-wide lint rule: an architecture test must verify there are no relative imports into `src/services`.
- **Credentials:** tokens use the existing secure token-store pattern backed by Electron `safeStorage`, never keytar or plaintext. OAuth follows the RFC-8252 loopback/PKCE pattern already used for Gmail and LinkedIn.
- **Network allowlist:** the Microsoft hosts must be added to `NetworkAllowlistService` with a justification. The allowlist guards main-process `fetch` as well as Chromium.
- **Registries:** the plugin owns its lifecycle through `PluginRegistry`. The user-facing data source registers in `ConnectorRegistry` (the existing connectors settings panel).
- **Scheduling:** the polling loop stays inside the sync domain. Do not add a generic job table.
- **Graph-change broadcast:** this comes from the services through the injected port. The connector does not broadcast `kg:change` by hand.
- **Write-back echo suppression (54.4):** Graph has no transaction-author equivalent. Store the `changeKey` of our own last write and skip delta entries that match it.

## UX & Interaction Patterns

- Connect and disconnect happen from the existing connectors settings panel. Consent copy states that v1 is read-only and that this is a cloud connection.
- Per-connector sync health uses the existing readout: last sync per folder, cursor/token state, pending conflicts. It must not convey status through color alone.
- Sync conflicts appear as typed accept/reject cards in the existing unified Review Inbox, never as a modal storm or a new bespoke inbox.

## Cross-Story Dependencies

- Depends on Epic 53: the engine, conflicts-as-data, the provider contract fixtures, the sync-health readout, and the upload path and quarantine from 53.7. It also depends on Epic 52 foundations: the raw source-record layer and the aggregation-exceptions store.
- 54.0 (done) had to land before 54.1–54.4. The remaining core gaps the Epic 54 ACs assume are tracked as sibling seams under beads epic `PersonalFlow-9ik`: the cursor-vocabulary rename, the partial-resync ratio rail that guards `isFullResync()`, and the conflict-policy prefix fallback keyed on `source.split(':')[0]`. Before relying on one of them, check that it has landed.
- 54.1 → 54.2 → 54.3. 54.3 hardens 54.2's delta walk and adds photos.
- 54.4 is gated. It opens only after the read path has run in production long enough to validate sync health. It reuses the engine's upload path, StorageEmpty rail and conflict policies unchanged.
- This epic supersedes the old Epic 37 (Outlook 365 plugin).
