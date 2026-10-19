// SPDX-License-Identifier: EUPL-1.2
/**
 * Provider-agnostic sync contract (Story 53.1).
 *
 * This is the ONLY surface a connector (Apple — Epic 53; Outlook — Epic 54)
 * implements. It has ZERO implementation imports so the shared engine can
 * never be dragged behind a plugin/commercial-license boundary (ADR-E2).
 *
 * This module is the single public leaf for the sync-core types — consumers
 * import the specific symbols they need from here (no barrel/index re-export,
 * per the project's leaf-import rule).
 *
 * @module sync/SyncConnector.types
 */

/**
 * Opaque provider payload. The engine ONLY hashes it and passes it through —
 * it never interprets individual fields. Keep it a bag plus a required stable
 * `ident` (the cross-side identity key both sides agree on).
 */
export type RawRecord = {
  /** Stable per-source identity, shared by both sides for the same item. */
  ident: string;
  [key: string]: unknown;
};

/** The three change kinds a connector delta feed emits. */
export type ConnectorEventKind = 'created' | 'updated' | 'deleted';

/**
 * One entry in a connector's change feed. Deletes carry only `ident`
 * (identifier-only tombstone); creates/updates carry the full `payload`.
 */
export interface ConnectorEvent {
  kind: ConnectorEventKind;
  ident: string;
  remoteRef?: string;
  remoteVersion?: string;
  /** Present for created/updated, absent for deleted. */
  payload?: RawRecord;
}

/**
 * Optional connector capability flags. Per-folder delta, `@removed`,
 * `410 Gone`, coalesced add/update/delete, DropEverything, and
 * expired-token surfaces are modeled by the provider contract fixtures
 * (Story 53.3, `tests/unit/services/kg/sync/fixtures/`) and the
 * `SyncConnector.isFullResync()` seam -- no capability flag needed for them.
 */
export interface ConnectorCapabilities {
  /** True when an empty/expired token triggers a full resync feed. */
  resyncFromEmptyToken?: boolean;
}

/**
 * The remote side of a two-way sync. A connector translates provider events
 * into a `ConnectorEvent` stream and applies engine-decided uploads/deletes.
 * The engine never imports a concrete connector — only this interface.
 */
export interface SyncConnector {
  /** Stable source id (e.g. `apple:<container>`, `outlook:<folder>`). */
  readonly source: string;

  /**
   * Drain the changes since the connector's own persisted cursor. The token
   * is connector-owned state (Open Question 1); in 53.1 the engine passes no
   * token and the connector resumes from its internal cursor.
   */
  listChanges(sinceToken?: string): AsyncIterable<ConnectorEvent>;

  /** Push a local record to the remote; returns the new remote stamps. */
  upload(
    ident: string,
    payload: RawRecord
  ): Promise<{ remoteRef: string; remoteVersion: string }>;

  /** Propagate a deletion to the remote. */
  deleteRemote(ident: string): Promise<void>;

  /** The cursor to persist after a successful, non-aborted run. */
  getNewToken(): string | undefined;

  /**
   * Provider-neutral resync seam (Story 53.3 AC4/AC5, ADR-E2). Read AFTER
   * draining `listChanges()`, mirroring `getNewToken()`. Return `true` when
   * the just-drained stream is an authoritative FULL enumeration -- Graph
   * `410 Gone`/`syncStateNotFound` mid-stream resuming from an empty token,
   * Apple `DropEverythingEvent` / `changeHistoryExpired` /
   * `changeHistoryInvalidAnchor` -- rather than an incremental delta.
   *
   * When `true`, the engine treats the absence of an event for a
   * previously-synced (`remote` side present in the base snapshot) ident as
   * an authoritative "gone" signal (guarded mark-and-sweep) instead of
   * "unchanged since last run", and the StorageEmpty rail (NFR-AR4) does not
   * treat a PARTIAL sweep as the storage-empty glitch it otherwise guards
   * against. A full resync that enumerates ZERO remote items while the base
   * snapshot still holds remote rows is NOT trusted on this signal alone:
   * the engine aborts with `full-resync-empty` unless
   * {@link SyncConnector.confirmsGenuineEmpty} vouches for the emptiness.
   * Optional; connectors that don't implement it (53.1/53.2 fakes) are
   * treated as always-incremental -- existing behavior is unchanged. Never
   * provider-specific: both Graph and Apple connectors report through this
   * single boolean.
   */
  isFullResync?(): boolean;

  /**
   * Opt-in proof that an EMPTY full resync is real (DW-46). Consulted only
   * when `isFullResync()` is `true`, the base snapshot holds remote-present
   * rows, and the just-drained enumeration listed zero remote items -- the
   * shape a transient provider glitch (an empty page, a throttled or
   * half-provisioned mailbox) shares with a genuinely emptied account. Return
   * `true` ONLY when the connector has independently verified the remote is
   * empty; the engine then sweeps every previously-synced ident.
   *
   * Absent, `false`, or a rejected promise all leave the run unconfirmed: the
   * engine aborts with `full-resync-empty`, writing nothing and withholding
   * the cursor (a rejection rejects the run before any write). That
   * fail-safe abort is the intended default -- do not implement this unless
   * emptiness can be proven, not merely observed again.
   */
  confirmsGenuineEmpty?(): boolean | Promise<boolean>;

  /**
   * Optional per-write capability check (DW-160). The engine awaits it
   * immediately before EVERY `upload()`/`deleteRemote()` it decides on, so an
   * implementation must re-read its inputs on each call -- never cache. A
   * `false` DEFERS that one write: the connector is not called, no base row
   * is written or tombstoned, the item is not counted as failed, and the
   * cursor still advances. Like any non-throwing outcome it breaks the item's
   * consecutive-failure streak. The ident stays un-synced and is re-decided
   * on the next run (`SyncRunSummary.deferred`). A rejection is a
   * per-item failure like any other throw. Connectors that don't implement it
   * write unconditionally -- existing behavior is unchanged.
   */
  canWriteRemote?(): Promise<boolean>;

  readonly capabilities?: ConnectorCapabilities;
}

/** A single local-side record: opaque payload plus an opaque version stamp. */
export interface LocalRecord {
  ident: string;
  /** Opaque local version stamp; MUST change when content changes. */
  version: string;
  payload: RawRecord;
}

/**
 * The local side of a two-way sync, symmetric to `SyncConnector`. In 53.1
 * this is an in-memory fake; the real KG-backed implementation lands with the
 * Apple connector (Story 53.5, Open Question 3).
 */
export interface LocalStore {
  /**
   * The sync source this store is scoped to — exactly one delta stream's
   * scope of authority (Story 54.0 AC6). `SyncEngine.run()` asserts this
   * matches the connector's source, so a mis-scoped composition fails loudly
   * on the first run rather than corrupting data quietly.
   */
  readonly source: string;
  /** Full current local listing (used for presence + StorageEmpty rail). */
  list(): Promise<LocalRecord[]> | LocalRecord[];
  /** Read a single local record by ident. */
  read(
    ident: string
  ): Promise<LocalRecord | undefined> | LocalRecord | undefined;
  /** Create/replace a local record; returns the stored record + new version. */
  write(input: {
    ident: string;
    payload: RawRecord;
  }): Promise<LocalRecord> | LocalRecord;
  /** Tombstone (soft-delete) a local record by ident. */
  tombstone(ident: string): Promise<void> | void;
}

/**
 * One row of the `sync_status` base snapshot (FR-AR19 column names, exact).
 * snake_case: this is the DB-bound shape.
 */
export interface SyncStatusRow {
  source: string;
  ident: string;
  remote_ref: string | null;
  remote_version: string | null;
  local_version: string | null;
  content_hash_remote: string | null;
  content_hash_local: string | null;
  tombstoned_at: string | null;
}

/**
 * Minimal status-persistence surface the engine depends on. The concrete
 * `SyncStatusRepository` (over IDatabaseAccess) implements it; unit tests
 * inject an in-memory fake so the engine stays native-module-free (AC11).
 */
export interface SyncStatusStore {
  getBySource(source: string): SyncStatusRow[];
  getOne(source: string, ident: string): SyncStatusRow | undefined;
  countBySource(source: string): number;
  upsert(row: SyncStatusRow): void;
  tombstone(source: string, ident: string): void;
  deleteRow(source: string, ident: string): void;

  // --- Poison-item quarantine (Story 53.7 AC5) ------------------------------
  /**
   * Idents currently quarantined for `source` — poison items excluded from
   * runs. The DECISION is `quarantined_at IS NOT NULL`, NEVER a wall-clock
   * comparison (NFR-AR3). The engine consults this at run start and skips any
   * such ident BEFORE per-item work (no ack, no state advance).
   */
  getQuarantined(source: string): Set<string>;
  /**
   * Increment the consecutive-failure counter for `(source, ident)` and return
   * the new count. Creates an inert row (all sync columns null, just the
   * counter) when none exists, so a poison item that never wrote a base row is
   * still counted toward the cap. Returns 0 when quarantine persistence is
   * unavailable (columns not yet migrated) — the engine then never quarantines
   * and falls back to the pre-53.7 "hold the cursor and retry" behaviour.
   */
  incrementFailure(source: string, ident: string): number;
  /**
   * Stamp `quarantined_at` (a display-only marker — the decision is IS NOT
   * NULL). Called once, when the failure counter reaches the engine's cap.
   */
  markQuarantined(source: string, ident: string): void;
  /**
   * Reset `failure_count` to 0 and clear `quarantined_at` — the success reset
   * (a run processed the ident without throwing). No-op when already clean.
   */
  resetFailure(source: string, ident: string): void;
}

/**
 * A both-changed-with-divergent-content outcome. Story 53.1 SURFACES this;
 * Story 53.2 persists it as a conflict row + Review Inbox entry. The shape is
 * frozen here (Open Question 2) so 53.2 needs no engine change.
 */
export interface ConflictOutcome {
  source: string;
  ident: string;
  /** The base snapshot at conflict time (null when the row was brand new). */
  base: SyncStatusRow | null;
  local: RawRecord | null;
  remote: RawRecord | null;
  localVersion: string | null;
  remoteVersion: string | null;
}

/**
 * Where the engine persists conflict outcomes (Story 53.2, AC2/AC6). The
 * engine imports only this interface -- never a concrete repository -- so
 * unit tests inject a `FakeConflictSink` and the shared core stays
 * database-free (Previous Story Intelligence: "Engine imports interfaces
 * only"). Production wires `RepositoryConflictSink` over
 * `SyncConflictRepository`.
 */
export interface ConflictSink {
  /**
   * Persist a both-changed-different outcome. Idempotent on `(source,
   * ident)`: while an open conflict exists for that pair, this refreshes it
   * (new payloads/versions) rather than inserting a duplicate (AC2).
   */
  record(outcome: ConflictOutcome): Promise<void>;
  /**
   * Mark a previously-open conflict `superseded` -- the sides converged
   * externally without user action (AC6). A no-op when no open conflict
   * exists for `(source, ident)`.
   */
  supersede(source: string, ident: string): Promise<void>;
  /**
   * Idents that currently have an OPEN conflict for `source`. The engine
   * consults this at run start and HOLDS any such ident from a one-sided
   * overwrite/delete on a later run (Story 53.2 data-loss guard): once a
   * conflict is recorded, the connector's cursor may advance past the remote
   * event, leaving the base snapshot stale -- a later run would otherwise
   * recompute a silent COPY and destroy the un-redelivered side. An open
   * conflict is resolved only by policy/user, never by a silent overwrite.
   * Optional so minimal sinks without conflict querying still conform.
   */
  openIdents?(source: string): Promise<Set<string>>;
}

/**
 * Why the engine refused to write anything this run.
 *  - `storage-empty` (NFR-AR4): a side that was non-empty in the base
 *    snapshot suddenly lists zero items on an ordinary run.
 *  - `full-resync-empty` (DW-46): the connector reported an authoritative
 *    full resync that enumerated zero remote items while the base snapshot
 *    still holds remote rows, and did not confirm the emptiness via
 *    `SyncConnector.confirmsGenuineEmpty()`. Always `side: 'remote'`.
 */
export type SyncAbortReason = 'storage-empty' | 'full-resync-empty';

/**
 * Typed empty-side abort. When a side that was non-empty in the base
 * snapshot suddenly lists zero items, the run aborts writing nothing and
 * withholds the cursor -- see {@link SyncAbortReason} for the two rails.
 */
export interface StorageEmptyAbort {
  reason: SyncAbortReason;
  source: string;
  /** The side that went unexpectedly empty. */
  side: 'remote' | 'local';
}

/** A per-item failure captured during a run (item retries next run). */
export interface SyncItemFailure {
  ident: string;
  error: string;
}

/** The summary a completed (or aborted) run returns. */
export interface SyncRunSummary {
  source: string;
  applied: number;
  conflicts: number;
  skipped: number;
  failed: number;
  /**
   * Non-null only when an empty-side rail tripped -- `storage-empty` or
   * `full-resync-empty` (nothing was written, `newToken` is undefined).
   */
  aborted: StorageEmptyAbort | null;
  /** Divergent-content conflicts surfaced for Story 53.2. */
  conflictOutcomes: ConflictOutcome[];
  /** Per-item failures (isolated; each retries on the next run). */
  failures: SyncItemFailure[];
  /**
   * Items newly quarantined this run — their failure counter reached the cap
   * (Story 53.7 AC5). Additive: existing fields keep their meaning.
   */
  quarantinedNew: number;
  /**
   * Already-quarantined items skipped BEFORE per-item work this run (their
   * remote events were not acked and no state advanced). Distinct from
   * `skipped`, which counts NONE/REFRESH/GC outcomes of processed items.
   */
  quarantinedSkipped: number;
  /**
   * Remote writes (`upload`/`deleteRemote`) the connector declined this run
   * via `canWriteRemote()` (DW-160). Not failures: they write or tombstone no
   * base row, never hold the cursor, and are re-decided next run -- but, like
   * any non-throwing outcome, each one breaks its item's consecutive-failure
   * streak. Additive: always 0 for connectors without the check.
   */
  deferred: number;
  /**
   * Connector cursor to persist after a fully successful, non-aborted run
   * (Open Question 1). `undefined` means the run aborted or had per-item
   * failures — the connector MUST keep its currently persisted token so the
   * delta re-delivers and failed items retry.
   */
  newToken: string | undefined;
}

/** Runs a synchronous unit of work inside a transaction boundary (AC8). */
export type TransactionRunner = <T>(fn: () => T) => T;
