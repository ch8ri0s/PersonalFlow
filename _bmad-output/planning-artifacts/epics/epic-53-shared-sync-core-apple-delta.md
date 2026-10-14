---
epicNumber: 53
title: 'Shared Sync Core + Apple Contacts Delta Rework'
status: 'done'
program: 'architecture-remediation'
programFile: './program-architecture-remediation.md'
sourceFile: '_bmad-output/planning-artifacts/epics-50-59-architecture-remediation.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 53: Shared Sync Core + Apple Contacts Delta Rework

One vdirsyncer-style engine (base snapshots, content-hash change detection, StorageEmpty rail, conflicts as data); Apple sync becomes O(changes) via CNChangeHistoryFetchRequest with transactionAuthor echo suppression. Contract fixtures prove the engine Outlook-shaped before Epic 54 begins (ADR-E2). (Issue #575 part 1; FR-AR19–21, 23–24; depends on Epic 52 stories 52.1/52.2 only.)

### Story 53.1: Two-Way Sync Engine with Base-Snapshot Status DB

As a user syncing contacts with external sources,
I want changes on either side detected and propagated correctly,
So that my local graph and my address books converge without surprises.

**Acceptance Criteria:**

**Given** a `sync_status` table (`source, ident, remote_ref, remote_version, local_version, content_hash_remote, content_hash_local, tombstoned_at`)
**When** a sync run classifies each ident against the base snapshot
**Then** the vdirsyncer decision table is implemented completely: one-side change → copy; both changed with equal hashes → no-op; both changed differently → conflict record; present/missing combinations → upload or delete propagation, with modified-beats-stale-delete resurrection (FR-AR19)
**And** "changed" requires version stamp AND normalized-content hash to differ (cosmetic provider rewrites cause no writes)
**And** if the old status is non-empty and one side is suddenly empty, the run aborts (StorageEmpty rail; NFR-AR4)
**And** each item commits its status mutation independently with rollback — a failed item retries next run without blocking others
**And** the engine is driven entirely through an in-memory fake connector pair in unit tests; no wall-clock timestamps appear in any decision (NFR-AR3)

### Story 53.2: Conflicts as First-Class Data

As a user whose address book and CRM both changed the same contact,
I want the disagreement kept and shown to me,
So that nothing is silently overwritten at sync time.

**Acceptance Criteria:**

**Given** a both-sides-changed ident with differing content
**When** the engine processes it
**Then** a conflict record is stored with both versions + base (FR-AR20), and resolution follows policy: `prefer_local`, `prefer_remote`, or `review`
**And** `review` conflicts appear in the unified Review Inbox (UX-DR3/UX-DR7) with per-field accept/reject
**And** resolving a conflict writes through the raw source-record layer (52.1) and records provenance
**And** unresolved conflicts never block subsequent sync runs

### Story 53.3: Provider Contract Fixtures — Engine Proven Against Both Shapes

As a maintainer about to build two connectors on this engine,
I want the engine exercised against realistic Apple and Graph event streams,
So that Epic 54 never needs to reopen core files.

**Acceptance Criteria:**

**Given** a fake Graph-delta connector fixture (per-folder deltas, replayed/duplicate entities, `@removed` tombstones, `410 Gone` mid-stream) and a fake Apple change-history connector fixture (coalesced add/update/delete events, `DropEverythingEvent`, expired token error)
**When** the engine runs full sync loops against each
**Then** all scenarios converge to correct state: idempotent replays, tombstone propagation, resync-from-empty-token producing zero duplicates and zero data loss (FR-AR23; ADR-E2)
**And** initial sync and post-410/post-drop resync execute the same code path (resync-first design)
**And** these contract tests run in the blocking CI suite

### Story 53.4: CNChangeHistory Native Addon

As a macOS user,
I want the app to read Contacts change history natively,
So that syncs are instant instead of full-store scans.

**Acceptance Criteria:**

**Given** an Objective-C(++) N-API addon extending the existing native-module pipeline (`NATIVE_MODULES_QUICK_START.md`, `rebuild-native.cjs`)
**When** `getChanges(sinceToken)` is called
**Then** it wraps `enumeratorForChangeHistoryFetchRequest` (ObjC-only API) returning `{events[], newToken}` with typed events (addContact/updateContact/deleteContact tombstone/group events/dropEverything), fetching per-container records (`shouldUnifyResults=false`) (FR-AR21, native half — connector half in 53.5)
**And** an empty/nil token yields dropEverything + full enumeration (initial sync == resync)
**And** `excludedTransactionAuthors: ["PersonalFLOW"]` is applied on fetch; a `CNContactStoreDidChange` listener surfaces as an EventEmitter (node-mac-contacts pattern)
**And** `changeHistoryExpired`/`invalidAnchor` errors surface as typed results; the addon builds on a macOS CI runner (or ships as a prebuilt artifact), while non-mac CI runs unit tests against a mock bridge only (native-module-free per MEMORY.md)

### Story 53.5: Apple Connector on the Engine — O(changes) Sync

As a macOS user with a large address book,
I want Apple sync to process only what changed,
So that background syncs are fast and battery-friendly.

**Acceptance Criteria:**

**Given** the addon (53.4) and the engine (53.1)
**When** an Apple sync runs
**Then** change-history events are translated into the engine's `(created|updated|deleted, ident, payload)` stream, with the history token persisted in sync state (FR-AR21)
**And** writes to Apple set `transactionAuthor: "PersonalFLOW"`, and PersonalFLOW's own write-backs never re-import as remote changes (echo-suppression round-trip test)
**And** Apple contact data lands in per-container source records via the raw layer (FR-AR24), with container id + per-container identifier stored
**And** `DropEverythingEvent` / expired token triggers the 53.3-proven resync path with no duplicates and no data loss (FR-AR23)
**And** a sync after N changed contacts performs O(N) work, not O(store) (NFR-AR5; asserted via fake-bridge call counts)

### Story 53.6: Retire the AppleScript Scan — Cutover and State Migration

As a macOS user on the existing Apple integration,
I want the old scan replaced without losing my sync state,
So that the upgrade is invisible except for the speedup.

**Acceptance Criteria:**

**Given** the legacy AppleScript full-scan path and hash-based `change_token`
**When** cutover ships
**Then** `apple_sync_state` rows migrate into engine `sync_status` rows (hash tokens discarded; first run is a clean resync via 53.3's path), and the AppleScript scan + `MacContactsChangeDetector` hash fallback are removed
**And** the existing `WriteBackQueue` routes through the engine's upload path
**And** a minimal per-connector sync-health readout exists (last sync, token state, pending conflicts — the seed of UX-DR5)
**And** existing users' contacts survive cutover with zero duplicates (integration test on a seeded legacy-state fixture)

### Story 53.7: Full Apple Sync — Production Write-Back, Live Change Notifications, Policy-Driven Conflicts

_Added 2026-07-19 from the sync-stack audit (docs/05-implementation/2026-07-18-sync-connector-framework-verification.md §4): three Epic 53 promises shipped wired-dead — write-back has no production enqueue path, the conflict-policy sink is unwired, and the change-history watch never starts. Completes them plus the source-agnostic poison-item quarantine (the one sanctioned core change) so Epic 54 inherits a finished engine without reopening core files (ADR-E2). Depends on PR #669._

As a macOS user who edits contacts in both PersonalFLOW and Apple Contacts,
I want my PersonalFLOW edits to reach Apple, Apple changes to appear promptly, and two-sided edits resolved by my chosen policy,
So that bidirectional sync is real before the Outlook connector builds on the same paths.

**Acceptance Criteria:**

**Given** a KG contact linked to an `'apple'` source record
**When** the user edits a mapped field (or deletes the contact) in PersonalFLOW
**Then** the edit lands on the engine's LOCAL side (source-record write) so the decision table computes copy/delete/conflict — no engine bypass — and drains through the queue/upload path with `transactionAuthor`; emails/phones/addresses round-trip (widened field map, never whole-card overwrites)
**And** a genuine two-sided divergence reaches CONFLICT and routes through a WIRED `PolicyDrivenConflictSink` honoring the live `macContacts.conflictResolutionPolicy` (composition-root wiring test required)
**And** the change-history watch is enabled at plugin load (debounced trigger, poll fallback, single-flight; graceful degrade off-darwin/no-permission)
**And** an ident failing N consecutive runs is quarantined in `sync_status` (retryable, surfaced in health readout) and no longer pins the connector token — proven in the engine suite AND both provider contract fixtures
**And** the full loop is echo-free (KG edit → Apple → history echo → no-op) and the settings panel reads engine state, not legacy `apple_sync_state`, with one conflict id-space (FR-AR19–21, 24; NFR-AR3–5)
