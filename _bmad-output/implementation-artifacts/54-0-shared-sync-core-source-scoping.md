# Story 54.0: Shared Sync Core — Source Scoping (foundation)

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As the engineer about to build the Outlook connector,
I want the shared sync core scoped by **sync source** rather than by **connector**,
so that a provider with several accounts and several delta streams can plug into the frozen engine without forking it.

**Epic context:** This is an **ADR-E2 escalation, raised before 54.2 starts rather than discovered inside it.** Story 54.2 states the rule plainly — the shared `SyncEngine` is frozen, `OutlookSyncConnector` plugs in "without editing any file under `src/services/kg/sync/`", and anything the engine cannot provide is an escalation rather than a fork. A structured review of the Apple sync stack (Adversarial / Edge-Case / Verification-Gap lenses, 76 findings, 2026-09-18) found that several of Epic 54's own acceptance criteria assume core capabilities that **do not exist yet**:

| Epic 54 AC                                            | Assumes                             | Actual state                                                                               |
| ----------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------ |
| 54.2 AC2 — "one `deltaLink` persisted **per folder**" | per-source cursor storage           | one fixed settings key, `appleSync.engine.historyToken`                                    |
| 54.2 AC4 — "the engine's `(source, ident)` upsert"    | source-scoped raw records           | `contact_source_records` is `UNIQUE(connector, remote_id)`; no account or folder dimension |
| 54.2 AC3 — `remoteVersion` = Graph `changeKey`        | a version stamp the engine requires | `remoteVersion` is optional; omitting it silently disables remote-change detection         |

Story 54.0 closes the first of these — the scoping obstacle — and is the prerequisite for the rest. Without it, 54.2 AC2 has nowhere to persist a per-folder cursor, and 54.2 AC4's `(source, ident)` upsert has no `source` column to key on. The remaining core gaps are tracked as siblings (see Follow-on work).

**Audience:** Backend (Electron main). One migration with a table rebuild, one new table, one new core store, two repository methods, and the Apple composition wiring. No renderer work. No Outlook code.

**Design spec:** [`specs/012-sync-source-scoping/spec.md`](../../specs/012-sync-source-scoping/spec.md) — approved 2026-09-19, carries the full rationale for each decision and the alternatives rejected. Read it before starting; this story states _what_, the spec states _why_.

**Issue tracking:** `PersonalFlow-bv4`, under epic `PersonalFlow-9ik` ("Sync core: Outlook-ready contract").

**Hard dependencies:** Epic 53 (shipped) — `SyncEngine`, `SyncConnector`/`LocalStore` types, `SyncStatusRepository`, `sync_status`. Epic 52.1 (shipped) — the raw source-record layer this story reshapes.

**Scope boundary:** this story does **not** add multi-account support. It removes the structural obstacle to it. No Outlook plugin, no OAuth, no Graph client, no connector.

## Acceptance Criteria

**Delivered as two PRs.** PR1 is schema-only with no behaviour change; PR2 is the contract. The split keeps each inside the ≥80% diff-coverage gate and leaves the migration landed if the contract half needs rework.

### PR1 — Schema

1. **AC1 — `contact_source_records` carries a `source`, and identity keys on it.** `source TEXT NOT NULL` is added and the uniqueness constraint becomes `UNIQUE (source, remote_id)`, replacing `UNIQUE (connector, remote_id)`. SQLite cannot drop a UNIQUE, so this is a table rebuild: `PRAGMA foreign_keys=OFF` **outside** the transaction (it is a no-op inside one), `BEGIN`, create the new table, `INSERT … SELECT …, connector AS source, …`, drop, rename, recreate `idx_contact_source_records_entity` and `idx_contact_source_records_conn_remote`, `COMMIT`, `PRAGMA foreign_keys=ON`. No explicit index on `(source, remote_id)` — the UNIQUE materialises one and a second would only cost write amplification.

2. **AC2 — The backfill is `source = connector`, and cannot fail.** Every pre-existing row takes its connector as its source, landing Apple on `'apple'` and matching the `sync_status.source = 'apple'` rows already in place. Because `(source, remote_id)` is then byte-identical to the old `(connector, remote_id)`, the new constraint admits exactly the rows the old one did. **This is asserted by a test against a fixture sitting at the old constraint's limit**, not left as reasoning. `remote_id` stays nullable and NULLs stay distinct under the UNIQUE, so multiple NULL-`remote_id` rows per source remain legal — unchanged.

3. **AC3 — `sync_cursors` exists, keyed by source.** `CREATE TABLE sync_cursors (source TEXT PRIMARY KEY, token TEXT, last_completed_at TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`. The column is `token` because that is what the value is — a provider-issued opaque string; the surrounding vocabulary is _cursor_ (see the vocabulary note below).

4. **AC4 — The live Apple cursor is carried over, not dropped.** The migration reads the Setting entities for `appleSync.engine.historyToken` and `appleSync.engine.lastSyncCompletedAt` (`SELECT json_extract(properties,'$.value') FROM entities WHERE type='Setting' AND is_current=1 AND json_extract(properties,'$.key') = ?`, inlined per the self-contained-migration rule), seeds `sync_cursors('apple', …)`, then deletes those two Setting entities. A missing or null token seeds nothing and does not throw — that lands on today's no-token behaviour, a resync. **`appleSync.engine.cutoverResyncDone` and `appleSync.engine.identMap` are left untouched**: the first is a one-time Apple flag, the second is deleted outright by the sibling `remote_ref` story.

   _Why carry over rather than drop:_ dropping it forces a full resync, which runs `isFullResync()` — the path `deferred-work.md` already flags as a mass-tombstone data-loss vector with no secondary guard. That guard is a sibling story and does not exist yet. Do not exercise the unguarded path on live address-book data for convenience.

5. **AC5 — `down()` is honest.** It rebuilds back to `UNIQUE (connector, remote_id)` and writes the token back into a Setting entity before dropping `sync_cursors`, so a rollback does not silently force a resync on the next run.

### PR2 — Contract

6. **AC6 — `LocalStore` is bound to exactly one source.** The interface gains `readonly source: string`; `read`/`write`/`tombstone` signatures are unchanged. `AppleLocalStore` takes the source in its constructor and uses it for every query. `SyncEngine.run()` asserts `localStore.source === connector.source` once at run start (the engine has no `this.source` — it derives the source per run from the connector at `SyncEngine.ts:118`) and throws on mismatch — a composition bug must fail loudly on the first run, not corrupt data quietly. Binding at construction makes the scoping a construction-time invariant rather than a per-call discipline.

7. **AC7 — The repository grows a second access path; it does not change the first.** `getBySource(source)` and `getBySourceRemoteId(source, remoteId)` are added for the sync path. **`getBySourceConnector(connector)` stays** for the provenance readers (`HistoricalDedupSweep`, the entity resolver). The upsert takes a `source` and its `ON CONFLICT` targets `(source, remote_id)` — which is why AC1 must land first, since `ON CONFLICT` requires a UNIQUE on precisely that column set.

   _Why both:_ `connector` is provenance and feeds `connectorToSource` → `MergeSource` → survivorship priority in `candidateOrdering.ts`, plus `FellegiSunterMatcher.sameSource`. `source` is sync scope. Widening `connector` to `outlook:<accountId>` would fail the connector-shaped lookup in the priority table and **silently demote** the candidate rather than erroring. The two concepts must not share a column.

8. **AC8 — Cursor ownership moves into the core.** A new `SyncCursorStore` in `src/services/kg/sync/` over `sync_cursors`: `load(source)`, `save(source, token)`, `clear(source)`, `loadLastCompletedAt(source)`. `composeAppleSyncEngine` constructs it with `'apple'`. `AppleSyncTokenStore` shrinks to `APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY` and its accessor only — the cutover migration's `down()` and its test suite import that constant from a deliberately dependency-free module, so the file stays.

9. **AC9 — Tests prove scoping, not just execution.** A record under a different source is invisible to `list` and `read`. The engine throws on source mismatch. `SyncCursorStore` round-trips two sources with no cross-talk. `getBySource` and `getBySourceConnector` return different sets once they diverge. Migration tests follow `tests/unit/database/migrations/20260713000000-sync-conflicts.test.ts` and cover both `up` and `down`, the carry-over with and without a token, and the AC2 no-violation property.

## Vocabulary note

The core speaks **cursor**, not token. `token` is overloaded against `oauth_tokens` and `OAuthTokenStore`, and the Outlook connector will hold both an OAuth token and a delta cursor in one class — they must not share a noun there. Connectors keep provider terms internally (Apple history token, Graph `deltaLink`). This story lands `sync_cursors` and `SyncCursorStore`; the sibling cursor-invalidation story owns completing the rename (`getNewToken`→`getNewCursor`, `advanceToken`→`advanceCursor`, `currentToken`→`currentCursor`, `resyncFromEmptyToken`→`resyncFromEmptyCursor`). A half-migrated vocabulary is worse than either end state, so the two must not be separated by long.

## Follow-on work (siblings, not this story)

Tracked in beads under epic `PersonalFlow-9ik`. Each is a core capability an Epic 54 acceptance criterion already assumes:

| Beads              | Capability                                                                        | Epic 54 AC that needs it                       |
| ------------------ | --------------------------------------------------------------------------------- | ---------------------------------------------- |
| `PersonalFlow-tc4` | pass base `remote_ref` to `upload`/`deleteRemote`; delete the ident map           | 54.4 write-back addressing                     |
| `PersonalFlow-4i6` | `SyncCursorInvalidError` + generic `runSyncOnce`; completes the cursor rename     | 54.3 "410 Gone → full-resync path"             |
| `PersonalFlow-icx` | throttling, paging, backoff, batching; partial-resync ratio rail                  | 54.2 "≤4 concurrent, `Retry-After` on 429/503" |
| `PersonalFlow-d67` | `remoteVersion` non-optional                                                      | 54.2 AC3 `changeKey` as `remoteVersion`        |
| `PersonalFlow-b1f` | conflict resolution reaches the provider                                          | 54.x conflict handling                         |
| `PersonalFlow-567` | `outlook` in the `SourceConnector` union                                          | 54.2 "land as Outlook source records"          |
| `PersonalFlow-4rq` | Graph delta semantics — `@removed` reason, volatile keys, per-folder resync scope | 54.2 AC1/AC4, 54.3                             |
| `PersonalFlow-ni6` | `PluginContext.sync` capability                                                   | 54.1 "core services only via `PluginContext`"  |

`PersonalFlow-icx` subsumes the `isFullResync` hardening already recorded in `deferred-work.md` ("worth a small provider-neutral hardening story before Epic 54 ships a real connector").

**Terminology correction:** Story 54.1's text says `IPluginContext`. ADR-011 removed that name — the interface is `PluginContext` (`src/plugins/core/types.ts`). Worth fixing in 54.1 when it is next touched.
