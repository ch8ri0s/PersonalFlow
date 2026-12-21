# ADR-0039: Scope the sync engine by source, not by connector

**Status:** Accepted
**Date:** 2026-10-03
**PR:** #904

## Context

The shared `SyncEngine` keyed sync identity and cursor state by **connector**. `contact_source_records` was unique on `(connector, remote_id)`, and the only cursor store was a pair of Apple-specific Setting entities (`appleSync.engine.historyToken`, `appleSync.engine.lastSyncCompletedAt`) behind `AppleSyncTokenStore`. That works for Apple Contacts, which has a single address book. It breaks for a multi-account provider such as Outlook (Epic 54). Two accounts under one connector would share a remote-id namespace and a cursor, so one account could list, overwrite or upload another account's contacts. Reconciling one account's remote view against another's local set would make every local record look remote-deleted.

Several Epic 54 acceptance criteria already assumed per-stream cursor persistence and a `(source, ident)` upsert, neither of which existed. Story 54.0 was raised as an ADR-E2 escalation so the gap would be closed before Story 54.2 started, not found partway through it.

## Decision

Introduce **source**, meaning one delta stream's scope of authority, as the sync identity, separate from **connector**:

- `contact_source_records` gains a `source` column, and uniqueness moves from `(connector, remote_id)` to `(source, remote_id)` through a table rebuild. The backfill sets `source = connector`, which is byte-identical to the old key, so the new constraint cannot fail on a live database.
- `connector` is **kept unchanged** as the provenance key. It feeds `connectorToSource` → `MergeSource` → survivorship priority and `FellegiSunterMatcher.sameSource`. Widening it to an account-qualified value would silently demote candidates instead of raising an error.
- A new core table `sync_cursors (source PK, token, last_completed_at, …)` and a core repository `SyncCursorStore` replace the per-plugin Settings cursor. The migration carries the live Apple cursor over instead of dropping it, and `down()` writes it back. `clear()` nulls only the token and keeps `last_completed_at`, so the health readout stays accurate across forced resyncs.
- `LocalStore` gains `readonly source`. `SyncEngine.run()` throws if `localStore.source !== connector.source`, so a mis-scoped composition fails on its first run rather than corrupting data.
- `ContactSourceRecordRepository` gains `getBySource` / `getBySourceRemoteId` for the sync view. `getBySourceConnector` keeps answering by provenance across sources.
- Vocabulary: the core says *cursor*, not *token*, because *token* already means OAuth (`oauth_tokens` / `OAuthTokenStore`). The column keeps the name `token`.

The schema and the Apple composition rewire shipped in **one PR**, overriding the spec's two-PR plan. The `sync_cursors` migration deletes the Settings that `AppleSyncTokenStore.load()` read until the rewire, so merging the schema alone would have sent the live connector into an unguarded full resync.

## Consequences

- A multi-account connector can plug into the frozen `SyncEngine` without forking it. Each account is its own source with its own cursor and remote-id namespace.
- Every `LocalStore` implementation and test fake must declare its `source`.
- `getByConnectorRemoteId` is no longer a unique lookup. Four sync-path callers, including the `LinkedInDmaSnapshotIngest` existing-record probe, must move to source-keyed lookups before multi-account lands (PersonalFlow-b1f, PersonalFlow-567).
- `ON CONFLICT(source, remote_id)` sets `connector = excluded.connector`, so a re-capture could rewrite a row's provenance. This can't happen while source is derived from connector. It becomes possible under multi-account and must be audited with the caller migration above.
- Reverting the rebuild through `down()` can collide once sources diverge from connectors. It is a development affordance, not a production rollback path.
- Out of scope, left for follow-ups: `remote_ref` on upload, cursor-invalidation errors and the full token→cursor rename on the `SyncConnector` surface (PersonalFlow-4i6), throttling and paging, `remoteVersion`, and Graph delta semantics.

## Alternatives considered

- **Account-qualify `connector`** (for example `outlook:<account>`): rejected. `connector` is the survivorship priority key, and an unrecognised value silently demotes candidates.
- **Keep cursors in plugin-owned Settings keys**: rejected. Every multi-account connector would need its own key scheme, and cursor ownership belongs in the core next to the engine that consumes it.
- **Drop the Apple cursor and let the next run resync**: rejected. Full resync goes through `isFullResync()`, the mass-tombstone path, and its secondary guard (PersonalFlow-icx) does not exist yet.
- **Two PRs (schema, then wiring)**: rejected during execution, for the data-loss window described above.
