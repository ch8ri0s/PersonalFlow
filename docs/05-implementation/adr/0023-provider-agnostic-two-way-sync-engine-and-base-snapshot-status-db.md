# ADR-0023: Provider-agnostic two-way sync engine + base-snapshot status DB

**Status:** Accepted
**Date:** 2026-07-12
**PR:** #626

## Context

Two upcoming epics need bidirectional contact sync against remote address books: Apple (Epic 53) and Outlook/MS Graph (Epic 54). A naive path would build one sync loop per provider, each reimplementing conflict resolution, deletion propagation, and change detection — three chances to get the hard parts subtly different, and no shared guarantee that either loop converges.

The hard parts are provider-independent: deciding, for each identifier, whether to copy, conflict, resurrect, propagate a deletion, or garbage-collect a tombstone. This is the vdirsyncer problem, and it is solved by keeping a **base snapshot** — the state captured after the last successful sync — and classifying every ident against it, rather than trusting wall-clock timestamps (clocks skew across a laptop and a cloud mailbox; NFR-AR3). The engine must also survive a remote that transiently reports an empty storage without mass-deleting the local graph (NFR-AR4), and must retry individual items that fail to commit without re-processing the whole batch (AC8).

## Decision

Build **one** provider-agnostic two-way sync core under `src/services/kg/sync/` (licensed EUPL-1.2 as shared, not commercial), and have both connectors run on it without reopening the engine (ADR-E2).

- **`sync_status` base-snapshot table** (migration `20260712000000-sync-status.ts`): FR-AR19 columns exactly, PK `(source, ident)`, GC index on `(source, tombstoned_at)`. It is the vdirsyncer status DB — the snapshot the engine classifies against. It does **not** hold the per-source delta cursor; that is connector state (the cursor is returned in the run summary and persisted by the connector's own story, 53.5).
- **Pure contract** (`SyncConnector.types.ts`, zero implementation imports, re-exported from a leaf module not a barrel): `SyncConnector`, `LocalStore`, `SyncStatusStore`, `RawRecord`, `ConnectorEvent`, `ConflictOutcome`, `StorageEmptyAbort`, `SyncRunSummary`. `RawRecord` is an opaque bag the engine only hashes and passes through — the engine never interprets provider fields.
- **Deterministic content hash** (`contentHash.ts`): SHA-256 over normalized, key-sorted content, with a volatile-key denylist stripping timestamps/version/etag/token keys and normalizing emails (lowercase/trim) and phones (digits only). `isChanged` = version **AND** content differ, so a cosmetic provider rewrite hashes identically and cannot start a ping-pong (AC5).
- **`SyncEngine`** decides from version stamps + content hashes + presence only — never a wall clock. It applies the full vdirsyncer decision table, the StorageEmpty abort rail, and per-item transactional commit with failure isolation. The connector cursor advances **only when `failed === 0`**; any per-item failure holds the cursor so the failed item's delta is re-delivered next run.
- The engine depends on the minimal `SyncStatusStore` interface (not the concrete repo) and takes an injected `withTransaction` runner (default pass-through), so the decision table, rail, and commit logic are driven entirely by in-memory fakes with no native SQLite (AC11).

## Consequences

- The Apple and Outlook connectors implement only `SyncConnector`/`LocalStore` — provider vocabulary (Graph delta, Apple change-history, DropEverything/expired-token resync) — and inherit convergence, deletion propagation, and conflict surfacing for free.
- Conflicts are **surfaced** as `ConflictOutcome` in the run summary, not persisted, and the base snapshot does not advance on a divergent conflict — persistence is Story 53.2. This leaves a by-design window where a re-run before 53.2 could lose the remote side of a conflict if its delta has aged out; the frozen `ConflictOutcome` shape plus 53.2's conflict table close it.
- Cursor-hold-on-failure means correctness depends on the connector's delta feed re-delivering held items; an in-memory fake that replays regardless of cursor can mask a cursor-advance bug, so the hold is tested directly rather than via replay.
- No token column is added to `sync_status`, keeping the table to the FR-AR19 contract; cursor persistence stays connector-local.
- `apple_sync_state` is **not** retrofitted onto `sync_status` here — that table migrates into `sync_status` later, in Story 53.6.

## Alternatives considered

- **Per-provider sync loops** — rejected: triplicates the hard convergence/conflict/deletion logic and offers no shared guarantee that any loop converges.
- **Timestamp-based change detection** — rejected: laptop and cloud-mailbox clocks skew; decisions must rest on version stamps + content hashes + presence (NFR-AR3).
- **Hashing the whole record including timestamps/version/etag** — rejected: a cosmetic provider rewrite would then change the hash and trigger an infinite write ping-pong (AC5).
- **Storing the delta cursor in `sync_status`** — rejected: the cursor is connector state, not snapshot state; keeping it out of the shared table avoids a column beyond the FR-AR19 contract and keeps cursor advance/hold under connector control.
