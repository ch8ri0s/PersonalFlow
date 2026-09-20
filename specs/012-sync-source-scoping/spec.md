# Spec 012 — Scope the sync engine by source, not by connector

- **Status**: implemented 2026-09-20 on `feature/sync-source-scoping` — not merged
- **Date**: 2026-09-19 (design) · 2026-09-20 (implementation)
- **Plan**: [`plan.md`](./plan.md)
- **Issue**: `PersonalFlow-bv4` (epic `PersonalFlow-9ik`, "Sync core: Outlook-ready contract")
- **BMAD**: Story 54.0 — `_bmad-output/implementation-artifacts/54-0-shared-sync-core-source-scoping.md`, foundation story of Epic 54 (Outlook Contacts Sync)
- **Origin**: BMad Review of the Apple Contacts sync stack, 2026-09-18 — `.scratch/bmad-review-apple-sync-outlook-foundation.md`

This work is the **ADR-E2 escalation** Story 54.2 prescribes: the shared `SyncEngine` is frozen, and anything a real connector needs that the engine cannot provide must be escalated rather than forked. Raised before 54.2 begins rather than discovered inside it.

## Problem

`src/services/kg/sync` is close to provider-neutral, but the local side of the engine is scoped by **connector**, not by sync stream. `AppleLocalStore.list()` calls `getBySourceConnector(APPLE_SOURCE_CONNECTOR)`, `contact_source_records` is `UNIQUE(connector, remote_id)` with no account dimension, and the Apple cursor lives under fixed settings keys (`appleSync.engine.historyToken`, `appleSync.engine.lastSyncCompletedAt`).

Apple has one address book, so connector and sync stream coincide and nothing breaks today. Outlook does not: a user has several mailboxes. Two Outlook accounts sharing `connector='outlook'` would see each other's records in `list()`, and `syncDecisionTable.ts:51-55` turns every base-less local record into `COPY_LOCAL_TO_REMOTE` — the first sync of account B uploads account A's contacts into mailbox B, then records them as synced. The StorageEmpty rail does not catch this.

This spec makes the scoping real before a second connector exists, while there is exactly one implementation to migrate.

## Model: two concepts, one column

`connector` and `source` have been riding the same column. They are orthogonal.

|              | `connector`                                                                                    | `source`                                      |
| ------------ | ---------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Answers      | who vouches for this data                                                                      | which delta stream owns this ident            |
| Values       | closed union: `apple`, `linkedin`, `gmail`, `manual`, `linkedin_api`, `unknown`                | opaque connector-chosen string                |
| Consumed by  | `connectorToSource` → `MergeSource` → survivorship priority; `FellegiSunterMatcher.sameSource` | `SyncEngine`, `sync_status`, `sync_conflicts` |
| Today        | `'apple'`                                                                                      | `'apple'`                                     |
| With Outlook | `'outlook'`                                                                                    | `'outlook:<accountId>'`                       |

**`source` is a new column alongside `connector`, never a rename.** Widening `connector` to `outlook:acct-a` would break the survivorship priority table in `candidateOrdering.ts`, which is keyed by connector-shaped `MergeSource` names — a failed match there silently demotes the candidate rather than erroring.

Single-account providers use a bare name, so `source.split(':')[0]` yields the connector for both shapes. That is the form the conflict-policy prefix fallback needs in seam G (`PersonalFlow-567`).

A `source` must correspond to exactly one delta stream's scope of authority. For Microsoft Graph, `/me/contacts/delta` covers the default folder only, so a multi-folder mailbox may need `outlook:<accountId>:<folderId>`. The schema is indifferent — `source` is opaque TEXT — but connectors must honour the rule or `isFullResync()` will sweep idents the stream never had authority over.

## Decisions

| #   | Decision                                                                                | Rationale                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `UNIQUE(source, remote_id)` replaces `UNIQUE(connector, remote_id)`                     | Makes scoping structural rather than advisory, and mirrors `sync_status`'s proven `PRIMARY KEY (source, ident)`. A writer that forgets a source becomes a compile error, not a silent cross-account collision.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2   | The migration carries the live Apple cursor over                                        | The alternative — letting it drop — deliberately exercises `isFullResync()`, the engine's most dangerous path, on real address-book data. The partial-resync ratio rail that would guard it is seam D (`PersonalFlow-icx`) and does not exist yet.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 3   | `LocalStore` is constructor-bound to one source, exposing `readonly source`             | Makes "a store is scoped to exactly one source" a construction-time invariant instead of a per-call discipline. The engine's one-line assertion at run start catches the composition mistake a per-call parameter cannot prevent anyway. Smaller diff, which matters because seams B–G land on top of this.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 4   | ~~Two PRs: schema, then contract~~ **OVERRIDDEN during execution — shipped as one PR.** | Original rationale: the schema half is independently verifiable and stays landed if the contract half needs rework. **This did not survive contact with the ordering.** The `sync_cursors` migration deletes the Setting entities that `AppleSyncTokenStore.load()` read until the composition was rewired in the final task. Merging the schema half alone would therefore leave the live Apple connector tokenless on its next run, sending it through `isFullResync()` — the unguarded mass-tombstone path whose ratio rail (`PersonalFlow-icx`) does not exist yet. That is a data-loss window, not a rework risk. Rejected alternative: deferring the Setting deletion to the contract half leaves the cursor in two places meanwhile, so a sync running in the window writes a fresh token to settings while `sync_cursors` goes stale — the contract half then adopts a stale cursor and silently misses deltas. Shipped as one PR with two reviewable commit groups (Tasks 1-2 schema, Tasks 3-7 contract). |
| 5   | The core's vocabulary is **cursor**, not token                                          | `token` is overloaded against `oauth_tokens` and `OAuthTokenStore`, and the Outlook connector will hold both an OAuth token and a delta cursor in one class. Connectors keep provider terms internally (Apple history token, Graph deltaLink); the core exposes one neutral word.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

Decision 5 is only worth making if it completes. `PersonalFlow-4i6` (seam C) owns renaming `getNewToken`→`getNewCursor`, `advanceToken`→`advanceCursor`, `currentToken`→`currentCursor`, `resyncFromEmptyToken`→`resyncFromEmptyCursor`. A half-migrated vocabulary is worse than either end state.

## PR1 — Schema, no behaviour change

### `contact_source_records` rebuild

SQLite cannot drop a `UNIQUE` constraint, so the constraint swap requires a table rebuild:

1. `PRAGMA foreign_keys=OFF` — **outside** the transaction; the pragma is a no-op inside one
2. `BEGIN`
3. `CREATE TABLE contact_source_records_new (…)` with `source TEXT NOT NULL` and `UNIQUE (source, remote_id)`
4. `INSERT INTO contact_source_records_new SELECT …, connector AS source, … FROM contact_source_records` — the backfill, idempotent by construction
5. `DROP TABLE contact_source_records`; `ALTER TABLE contact_source_records_new RENAME TO contact_source_records`
6. Recreate `idx_contact_source_records_entity` and `idx_contact_source_records_conn_remote` (the latter still serves the provenance readers, which query by `connector` and use it as a prefix). **No explicit index on `(source, remote_id)`** — SQLite materialises one automatically for the UNIQUE constraint, and `getBySource(source)` uses it as a prefix. Adding one would duplicate it and cost write amplification on every upsert.
7. `COMMIT`
8. `PRAGMA foreign_keys=ON`

Nothing foreign-keys into `contact_source_records`, so the rebuild has no inbound references to repair. The outbound FK on `entity_id → entities(id) ON DELETE CASCADE` is recreated on the new table.

**Safety property**: after `source = connector`, the tuple `(source, remote_id)` is byte-identical to the old `(connector, remote_id)`. The new UNIQUE therefore admits exactly the rows the old one did, and the rebuild cannot fail on a constraint violation against any live database. This is asserted by test, not left as reasoning.

`remote_id` stays nullable, and SQLite treats NULLs as distinct in a UNIQUE, so multiple NULL-`remote_id` rows per source remain legal — unchanged from today.

### `sync_cursors`

```sql
CREATE TABLE sync_cursors (
  source            TEXT PRIMARY KEY,
  token             TEXT,
  last_completed_at TEXT,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL
)
```

The column stays `token` because that is what the value _is_ — a provider-issued opaque string. The surrounding vocabulary (table, store, methods) is cursor.

### Cursor carry-over

Settings are KG entities, not a table. Read inline, per the self-contained-migration rule:

```sql
SELECT json_extract(properties,'$.value') FROM entities
WHERE type='Setting' AND is_current=1
  AND json_extract(properties,'$.key') = ?
```

When a non-null `appleSync.engine.historyToken` exists, seed `sync_cursors('apple', token, lastCompletedAt)` and delete both Setting entities. When it does not, seed nothing — that lands on today's no-token behaviour, a resync, which is correct and not an error.

`appleSync.engine.cutoverResyncDone` and `appleSync.engine.identMap` are **left alone**. The first is a one-time Apple migration flag, not per-source cursor state. The second dies outright in seam B (`PersonalFlow-tc4`) once `upload` receives the base `remote_ref`.

### `down()`

Rebuilds back to `UNIQUE(connector, remote_id)` and writes the token back into a Setting entity before dropping `sync_cursors`, so a rollback does not silently force a resync.

## PR2 — Contract

### `LocalStore`

```typescript
export interface LocalStore {
  readonly source: string;
  list(): Promise<LocalRecord[]> | LocalRecord[];
  // read / write / tombstone signatures unchanged
}
```

`AppleLocalStore` takes the source in its constructor and uses it for every query. `SyncEngine.run()` asserts `localStore.source === connector.source` once at start and throws on mismatch — a composition bug should fail loudly on the first run rather than corrupt data quietly.

> The engine has no `this.source`: it derives the source per run from `connector.source` (`SyncEngine.ts:118`). Corrected 2026-09-20 during plan authoring.

### `ContactSourceRecordRepository`

Grows a second access path rather than changing the first:

| Method                                          | Purpose    | Callers                                 |
| ----------------------------------------------- | ---------- | --------------------------------------- |
| `getBySource(source)` _(new)_                   | sync scope | `AppleLocalStore.list`                  |
| `getBySourceRemoteId(source, remoteId)` _(new)_ | sync scope | `AppleLocalStore.read`                  |
| `getBySourceConnector(connector)` _(kept)_      | provenance | `HistoricalDedupSweep`, entity resolver |

The upsert takes a `source` and its `ON CONFLICT` targets `(source, remote_id)` — which is why PR1 must land first: `ON CONFLICT` requires a UNIQUE on precisely that column set.

### `SyncCursorStore`

New, in `src/services/kg/sync/`, over `sync_cursors`: `load(source)`, `save(source, token)`, `clear(source)`, `loadLastCompletedAt(source)`. `composeAppleSyncEngine` constructs it with `'apple'`.

`AppleSyncTokenStore` shrinks to `APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY` and its accessor only — the cutover migration's `down()` and its test suite deliberately import that constant from a lightweight dependency-free module. Its token and last-completed methods are deleted and their callers move to `SyncCursorStore`.

## Testing

**PR1** — real SQLite, following `tests/unit/database/migrations/20260713000000-sync-conflicts.test.ts`:

- row count preserved and `source === connector` for every row, across a fixture spanning several connectors
- the identical-uniqueness safety property: a pre-migration database sitting at the old constraint's limit migrates without violation
- constraint behaviour: the same `remote_id` under two sources is accepted; a duplicate within one source is rejected
- cursor carry-over both ways — token present seeds the row and deletes the Setting entities; no token seeds nothing and does not throw
- `down()` restores the old constraint and writes the token back

**PR2**:

- a record under a different source is invisible to `list` and `read`
- the engine throws on source mismatch
- `SyncCursorStore` round-trips per source with no cross-talk between two sources
- `getBySource` and `getBySourceConnector` return different sets once they diverge

## Scope

**In**: the `source` column and constraint swap, the backfill, `sync_cursors`, the cursor carry-over, `LocalStore` source binding, the two repository methods, `SyncCursorStore`, and the `composeAppleSyncEngine` wiring.

**Out**: everything seams B–G own. Specifically — passing `base.remote_ref` to `upload` and deleting the ident map (`tc4`), the cursor-invalidation error and the method renames (`4i6`), throttling and paging (`icx`), `remoteVersion` (`d67`), conflict-resolution propagation (`b1f`), the `outlook` union member (`567`), and Graph delta semantics (`4rq`). This spec does not add multi-account support — it removes the structural obstacle to it.

`PersonalFlow-u7a` (multi-source coverage for `SyncStatusRepository` and `SyncConflictRepository`) is not subsumed here; those are different classes.

## CI gates that apply

Verified 2026-09-19: the Stryker `mutate` allowlist in `stryker.config.json` is seven files — the dedup key/clustering/comparison/matching services, `GoldenRecordBuilder`, `src/renderer/src/ipc/transforms.ts`, and `src/utils/normalizationUtils.ts`. Nothing under `src/services/kg/sync/**` or `src/database/migrations/**`, so `mutation:diff` does not gate either PR.

The gates that do apply: typecheck, lint, ≥80% diff coverage on changed lines (`scripts/diff-coverage.cjs`), `check:repo-coverage` — which matters for PR2, since `ContactSourceRecordRepository` gains methods and every repository class needs a test — `check:circular`, and the blocking `Integration (related)` subset.
