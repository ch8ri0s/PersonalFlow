---
epicNumber: 54
title: 'Outlook Contacts Sync'
status: 'in-progress'
program: 'architecture-remediation'
programFile: './program-architecture-remediation.md'
sourceFile: '_bmad-output/planning-artifacts/epics-50-59-architecture-remediation.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 54: Outlook Contacts Sync

Microsoft 365 contacts sync via Graph per-folder delta queries — resync-first, throttle-aware, read-only v1, Graph-only (NFR-AR9: EWS blocking begins 2026-10-01). (Issue #575 part 2; FR-AR22, 47; depends on Epic 53.)

**Story-structure note (ADR-E2):** Story 54.0 is a foundation story and MUST land first — it is the ADR-E2 escalation raised before 54.2 rather than discovered inside it. A structured review of the Apple sync stack (2026-09-18) established that several ACs below assume shared-core capabilities that do not exist: 54.2 AC2 has nowhere to persist a per-folder `deltaLink`, and 54.2 AC4's `(source, ident)` upsert has no `source` column on `contact_source_records` to key on. 54.0 closes the scoping obstacle; its siblings (beads epic `PersonalFlow-9ik`) close the rest. Building 54.1–54.4 first would force exactly the engine fork ADR-E2 forbids.

### Story 54.0: Shared Sync Core — Source Scoping (foundation)

As the engineer about to build the Outlook connector,
I want the shared sync core scoped by sync source rather than by connector,
So that a provider with several accounts and several delta streams plugs into the frozen engine without forking it.

**Acceptance Criteria:**

**Given** `contact_source_records` is `UNIQUE(connector, remote_id)` with no account dimension, and the Apple cursor lives under a fixed settings key
**When** this story lands
**Then** `contact_source_records` carries `source TEXT NOT NULL` keyed `UNIQUE(source, remote_id)`, backfilled `source = connector` — a backfill that provably cannot violate the new constraint, since the tuple is byte-identical to the old one
**And** a `sync_cursors` table keyed by source replaces the fixed Apple settings keys, with the live Apple cursor carried over by the migration rather than dropped (dropping it would force a resync through `isFullResync()`, the mass-tombstone path `deferred-work.md` flags as unguarded)
**And** `LocalStore` is constructor-bound to one source and exposes `readonly source`, which `SyncEngine.run()` asserts against at run start
**And** `connector` remains untouched as the provenance key feeding survivorship priority — widening it would silently demote candidates in `candidateOrdering.ts` rather than erroring
**And** no Outlook code ships: this removes the structural obstacle to multi-account, it does not add multi-account

Design spec: `specs/012-sync-source-scoping/spec.md`. Issue: `PersonalFlow-bv4`.

### Story 54.1: Connect a Microsoft 365 Account

As a user with contacts in Outlook,
I want to connect my Microsoft account with clearly-scoped consent,
So that PersonalFLOW can read my Outlook contacts.

**Acceptance Criteria:**

**Given** a new `src/plugins/outlook` plugin accessing core services only via `IPluginContext` (ADR-011 — actually respected, verified by an architecture test, no relative imports into `src/services`)
**When** the user connects an account from Settings
**Then** OAuth runs with PKCE (RFC-8252 pattern already used for LinkedIn/Gmail) requesting the minimal `Contacts.Read` scope — read-only per v1 scope (FR-AR47, NFR-AR1: opt-in, clearly labeled cloud connection)
**And** tokens are stored via the existing secure token-store pattern; disconnect revokes local tokens and offers deletion of synced source records
**And** the connector registers in the existing connectors settings panel with i18n + a11y (NFR-AR6)
**And** a cancelled or failed OAuth leaves no partial connector state — no stored tokens, no half-registered connector
**And** no EWS or Outlook-REST endpoint appears anywhere (NFR-AR9)

### Story 54.2: Per-Folder Delta Sync into the Engine

As a user with a connected Microsoft account,
I want my Outlook contacts to appear and stay current in PersonalFLOW,
So that Outlook becomes a live freshness source.

**Acceptance Criteria:**

**Given** a connected account
**When** a sync runs
**Then** contact folders are enumerated (tracked via `contactFolder: delta`) and each folder syncs via `GET /me/contactFolders/{id}/contacts/delta`, following `@odata.nextLink` pages and persisting one `deltaLink` per folder (FR-AR22)
**And** events translate into the 53.1 engine stream: upserts idempotent by Graph `id` (duplicate/replayed entities converge — the 53.3 fixture scenarios pass against the real connector shape), `@removed` applied as tombstones; folder moves (remove+add) do not duplicate contacts
**And** contacts land as Outlook source records via the raw layer (FR-AR24), which flow through the 52.3 matcher for cross-source aggregation
**And** requests respect the throttle budget: ≤4 concurrent per mailbox, `Retry-After` honored on 429/503 (NFR-AR5)
**And** sync triggers are interval + app-focus + manual "Sync now" — no webhooks (FR-AR22)

### Story 54.3: Resync-First Hardening + Photos

As a user whose sync token expires (as Microsoft guarantees it will),
I want recovery to be invisible,
So that token loss never means duplicates or data loss.

**Acceptance Criteria:**

**Given** a delta request answered with `410 Gone` (fresh URL in `Location`) or `syncStateNotFound`
**When** the connector recovers
**Then** it runs the full-resync path (initial sync == resync with empty token) through the engine's reconciliation — zero duplicates, zero data loss, verified by an integration test that expires the token mid-stream (FR-AR23 for Outlook)
**And** contact photos are fetched as separate serialized `/photo/$value` requests only for contacts delta flagged as changed
**And** sync health (last sync per folder, token state, pending conflicts) appears in the per-connector readout from 53.6
**And** a long offline gap (app closed for weeks) is just a longer delta walk or a resync — proven by test

### Story 54.4: Outlook Write-Back (explicitly scoped; deferred until read-path v1 is validated)

As a user editing contacts in PersonalFLOW,
I want my edits optionally written back to Outlook,
So that both systems converge.

**Acceptance Criteria:**

**Given** the read path (54.2/54.3) has been in production long enough to validate sync health (gate, Epic 43-style)
**When** this story is opened
**Then** write-back uses the engine's existing upload path with `Contacts.ReadWrite` scope requested only at enable-time, default off (FR-AR47)
**And** echo suppression via stored `changeKey` comparison (Graph has no transaction-author equivalent — skip delta entries whose changeKey matches our own last write)
**And** the StorageEmpty rail and conflict policies apply unchanged
