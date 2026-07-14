// SPDX-License-Identifier: EUPL-1.2
/**
 * SyncEngine — the shared, provider-agnostic two-way sync core (Story 53.1).
 *
 * One vdirsyncer-style engine that both the Apple (Epic 53) and Outlook
 * (Epic 54) connectors run on. It decides everything from opaque version
 * stamps + normalized-content hashes + a `sync_status` base snapshot — NEVER
 * wall-clock timestamps (NFR-AR3). Connectors only translate provider events
 * into a `ConnectorEvent` stream and apply engine-decided uploads/deletes.
 *
 * Reference algorithm: docs/05-implementation/
 * 2026-07-02-reference-implementations-contact-sync.md §2. FR-AR19 renames the
 * per-side status columns (remote_ref / content_hash_* / remote|local_version).
 *
 * Provider contract (ADR-E2, Story 53.3): `tests/unit/services/kg/sync/contract/`
 * proves this engine against fake Graph-delta and Apple-change-history
 * connector fixtures (`tests/unit/services/kg/sync/fixtures/`). Real
 * connectors (Apple 53.5, Outlook Epic 54) MUST pass that scenario matrix
 * without modifying this file.
 *
 * @module sync/SyncEngine
 */

import { logger } from '../../../utils/logger';
import { contentHash, isChanged } from './contentHash';
import type { SideStamp } from './contentHash';
import {
  decide,
  isOverwriteDecision,
  type Decision,
} from './syncDecisionTable';
import type {
  ConflictOutcome,
  ConflictSink,
  ConnectorEvent,
  LocalRecord,
  LocalStore,
  RawRecord,
  StorageEmptyAbort,
  SyncConnector,
  SyncItemFailure,
  SyncRunSummary,
  SyncStatusRow,
  SyncStatusStore,
  TransactionRunner,
} from './SyncConnector.types';

/** Current state of one side (remote or local) for a single ident. */
interface SideState {
  present: boolean;
  changed: boolean;
  contentHash: string | null;
  version: string | null;
  payload: RawRecord | null;
}

/** Remote adds a locator ref on top of the common side state. */
interface RemoteState extends SideState {
  ref: string | null;
  /**
   * A created/updated event arrived without a payload (connector-contract
   * violation). Set so `applyItem` fails the item loudly instead of
   * synthesizing a stub that would overwrite a full local record.
   */
  invalid?: boolean;
}

/** Everything the decision table needs for one ident. */
export interface IdentState {
  ident: string;
  base: SyncStatusRow | null;
  basePresentRemote: boolean;
  basePresentLocal: boolean;
  remote: RemoteState;
  local: SideState;
}

/** Constructor dependencies (options object — never positional). */
export interface SyncEngineDeps {
  statusRepo: SyncStatusStore;
  localStore: LocalStore;
  /**
   * Runs a synchronous status mutation inside a per-item transaction (AC8).
   * Production wires `(fn) => db.withTransaction(fn)`; the default pass-through
   * keeps unit tests native-module-free.
   */
  withTransaction?: TransactionRunner;
  /**
   * Where both-changed-different outcomes are persisted (Story 53.2, AC2).
   * Optional so 53.1-era construction sites and tests that don't care about
   * conflict persistence keep working unchanged; production always wires
   * `RepositoryConflictSink`.
   */
  sink?: ConflictSink;
}

/** Byte-stable ident ordering for deterministic runs. */
function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function rowsEqual(a: SyncStatusRow, b: SyncStatusRow): boolean {
  return (
    a.source === b.source &&
    a.ident === b.ident &&
    a.remote_ref === b.remote_ref &&
    a.remote_version === b.remote_version &&
    a.local_version === b.local_version &&
    a.content_hash_remote === b.content_hash_remote &&
    a.content_hash_local === b.content_hash_local &&
    a.tombstoned_at === b.tombstoned_at
  );
}

export class SyncEngine {
  private readonly statusRepo: SyncStatusStore;
  private readonly localStore: LocalStore;
  private readonly withTransaction: TransactionRunner;
  private readonly sink: ConflictSink | undefined;

  constructor(deps: SyncEngineDeps) {
    this.statusRepo = deps.statusRepo;
    this.localStore = deps.localStore;
    this.withTransaction = deps.withTransaction ?? ((fn) => fn());
    this.sink = deps.sink;
  }

  /** Run one full two-way reconciliation for a connector's source. */
  async run(connector: SyncConnector): Promise<SyncRunSummary> {
    const source = connector.source;

    // Phase 1 — build both current views (read-only; no writes before rail).
    const baseRows = this.statusRepo.getBySource(source);
    const baseByIdent = new Map<string, SyncStatusRow>();
    for (const row of baseRows) baseByIdent.set(row.ident, row);

    const remoteEvents = await drainRemote(connector);
    const localByIdent = await listLocal(this.localStore);
    // Provider-neutral resync seam (AC4/AC5): read AFTER draining, mirroring
    // getNewToken(). True for a Graph 410-then-empty-token or Apple
    // DropEverything/expired-token run -- an authoritative full enumeration,
    // not an incremental delta.
    const isFullResync = connector.isFullResync?.() ?? false;

    const idents = Array.from(
      new Set<string>([
        ...baseByIdent.keys(),
        ...remoteEvents.keys(),
        ...localByIdent.keys(),
      ])
    ).sort(byCodeUnit);

    const states = new Map<string, IdentState>();
    for (const ident of idents) {
      states.set(
        ident,
        buildIdentState({
          ident,
          base: baseByIdent.get(ident) ?? null,
          event: remoteEvents.get(ident),
          local: localByIdent.get(ident),
          isFullResync,
        })
      );
    }

    const summary: SyncRunSummary = {
      source,
      applied: 0,
      conflicts: 0,
      skipped: 0,
      failed: 0,
      aborted: null,
      conflictOutcomes: [],
      failures: [],
      newToken: undefined,
    };

    // Phase 2 — StorageEmpty rail (AC7). Abort writing nothing when a side
    // that was non-empty in the base snapshot suddenly lists zero items.
    const abort = this.checkStorageEmpty(
      source,
      baseRows,
      states,
      isFullResync
    );
    if (abort) {
      summary.aborted = abort;
      return summary;
    }

    // Idents with an unresolved open conflict are HELD from any silent
    // one-sided overwrite/delete (see applyItem). Read once per run from the
    // durable conflict store so a conflict recorded on an earlier run survives
    // the connector cursor advancing past its remote event.
    const openConflicts =
      (await this.sink?.openIdents?.(source)) ?? new Set<string>();

    // Phase 3/4 — decision table + per-item commit with rollback (AC4/AC8).
    for (const ident of idents) {
      const state = states.get(ident)!;
      try {
        await this.applyItem(connector, source, state, summary, openConflicts);
      } catch (error) {
        summary.failed += 1;
        const failure: SyncItemFailure = {
          ident,
          error: error instanceof Error ? error.message : String(error),
        };
        summary.failures.push(failure);
        logger.error('Sync item failed; will retry next run:', {
          source,
          ident,
          error: failure.error,
        });
      }
    }

    // Advance the connector cursor only after a fully successful, non-aborted
    // run (Open Q1). Any per-item failure HOLDS the cursor so the delta
    // re-delivers (idempotently) and the failed items retry next run (AC8);
    // undefined signals the connector to keep its currently persisted token.
    summary.newToken =
      summary.failed === 0 ? connector.getNewToken() : undefined;
    return summary;
  }

  /** StorageEmpty rail (NFR-AR4). Returns an abort or null. */
  private checkStorageEmpty(
    source: string,
    baseRows: SyncStatusRow[],
    states: Map<string, IdentState>,
    isFullResync: boolean
  ): StorageEmptyAbort | null {
    if (this.statusRepo.countBySource(source) === 0) return null; // first-ever run
    const base = countBasePresent(baseRows);
    const now = countStatesPresent(states);
    // A legitimate resync-from-empty-token authoritatively re-enumerates the
    // remote side; a remote count dropping to zero there is the connector's
    // own guarded mark-and-sweep, not the StorageEmpty glitch (AC5). The
    // local side is never resync-authoritative here, so its check is
    // unaffected.
    if (!isFullResync && base.remote > 0 && now.remote === 0) {
      return { reason: 'storage-empty', source, side: 'remote' };
    }
    if (base.local > 0 && now.local === 0) {
      return { reason: 'storage-empty', source, side: 'local' };
    }
    return null;
  }

  /** Apply the decision for one ident; caller isolates failures. */
  private async applyItem(
    connector: SyncConnector,
    source: string,
    state: IdentState,
    summary: SyncRunSummary,
    openConflicts: Set<string>
  ): Promise<void> {
    const decision = this.guardedDecision(state, source, openConflicts);
    const { remote, local, base } = state;

    switch (decision) {
      case 'COPY_REMOTE_TO_LOCAL': {
        const written = await this.localStore.write({
          ident: state.ident,
          payload: remote.payload!,
        });
        const hashLocal = contentHash(written.payload);
        this.commit(() =>
          this.statusRepo.upsert({
            source,
            ident: state.ident,
            remote_ref: remote.ref,
            remote_version: remote.version,
            local_version: written.version,
            content_hash_remote: remote.contentHash,
            content_hash_local: hashLocal,
            tombstoned_at: null,
          })
        );
        summary.applied += 1;
        return;
      }
      case 'COPY_LOCAL_TO_REMOTE': {
        const res = await connector.upload(state.ident, local.payload!);
        this.commit(() =>
          this.statusRepo.upsert({
            source,
            ident: state.ident,
            remote_ref: res.remoteRef,
            remote_version: res.remoteVersion,
            local_version: local.version,
            content_hash_remote: local.contentHash,
            content_hash_local: local.contentHash,
            tombstoned_at: null,
          })
        );
        summary.applied += 1;
        return;
      }
      case 'DELETE_LOCAL': {
        await this.localStore.tombstone(state.ident);
        this.commit(() => this.statusRepo.tombstone(source, state.ident));
        summary.applied += 1;
        return;
      }
      case 'DELETE_REMOTE': {
        await connector.deleteRemote(state.ident);
        this.commit(() => this.statusRepo.tombstone(source, state.ident));
        summary.applied += 1;
        return;
      }
      case 'REFRESH': {
        const target: SyncStatusRow = {
          source,
          ident: state.ident,
          remote_ref: remote.ref ?? base?.remote_ref ?? null,
          remote_version: remote.version,
          local_version: local.version,
          content_hash_remote: remote.contentHash,
          content_hash_local: local.contentHash,
          tombstoned_at: null,
        };
        if (!base || !rowsEqual(base, target)) {
          this.commit(() => this.statusRepo.upsert(target));
        }
        await this.supersedeIfConverged(source, state);
        summary.skipped += 1;
        return;
      }
      case 'CONFLICT': {
        const outcome: ConflictOutcome = {
          source,
          ident: state.ident,
          base: base ?? null,
          local: local.payload,
          remote: remote.payload,
          localVersion: local.version,
          remoteVersion: remote.version,
        };
        await this.recordConflict(outcome);
        summary.conflictOutcomes.push(outcome);
        summary.conflicts += 1;
        return;
      }
      case 'GC': {
        this.commit(() => this.statusRepo.deleteRow(source, state.ident));
        summary.skipped += 1;
        return;
      }
      case 'NONE':
      default: {
        summary.skipped += 1;
        return;
      }
    }
  }

  /**
   * Pre-switch guards, kept out of `applyItem` for the cyclomatic budget:
   *  - a payload-less created/updated event is a connector-contract violation;
   *    throw so run()'s per-item handler counts it failed, holds the cursor,
   *    and retries -- rather than overwriting a full local record with a stub.
   *  - an ident with an UNRESOLVED open conflict is downgraded to NONE (held):
   *    once the cursor advanced past its remote event the base is stale and
   *    `decide` would pick a silent one-sided COPY, destroying the
   *    un-redelivered side. Holding preserves both sides + the stored conflict
   *    until it is resolved by policy/user; a fresh CONFLICT/REFRESH/GC/NONE
   *    falls through.
   */
  private guardedDecision(
    state: IdentState,
    source: string,
    openConflicts: Set<string>
  ): Decision {
    if (state.remote.invalid) {
      throw new Error(
        `Connector emitted a created/updated event with no payload for ` +
          `ident "${state.ident}" (SyncConnector contract violation).`
      );
    }
    const decision = decide(state);
    if (openConflicts.has(state.ident) && isOverwriteDecision(decision)) {
      logger.debug('Sync item held: unresolved conflict pending resolution', {
        source,
        ident: state.ident,
        decision,
      });
      return 'NONE';
    }
    return decision;
  }

  /**
   * Both sides changed AND converged to identical content (AC6): if this
   * ident had an open conflict, the disagreement resolved itself externally
   * -- supersede it (a no-op via the sink when none was open). Extracted out
   * of `applyItem`'s REFRESH branch to keep its cyclomatic complexity in
   * budget.
   */
  private async supersedeIfConverged(
    source: string,
    state: IdentState
  ): Promise<void> {
    if (!this.sink || !state.remote.changed || !state.local.changed) return;
    await this.sink.supersede(source, state.ident);
  }

  /** Persist a both-changed-different outcome via the sink (AC2). Extracted
   * out of `applyItem`'s CONFLICT branch to keep its complexity in budget. */
  private async recordConflict(outcome: ConflictOutcome): Promise<void> {
    if (!this.sink) return;
    await this.sink.record(outcome);
  }

  /** Run a synchronous status mutation inside its own transaction (AC8). */
  private commit(fn: () => void): void {
    this.withTransaction(fn);
  }
}

/** Coalesce a connector's delta feed into a per-ident map (last event wins). */
async function drainRemote(
  connector: SyncConnector
): Promise<Map<string, ConnectorEvent>> {
  const events = new Map<string, ConnectorEvent>();
  for await (const event of connector.listChanges()) {
    events.set(event.ident, event);
  }
  return events;
}

/** Materialize the full local listing into a per-ident map. */
async function listLocal(
  localStore: LocalStore
): Promise<Map<string, LocalRecord>> {
  const records = await localStore.list();
  const map = new Map<string, LocalRecord>();
  for (const record of records) map.set(record.ident, record);
  return map;
}

interface BuildArgs {
  ident: string;
  base: SyncStatusRow | null;
  event: ConnectorEvent | undefined;
  local: LocalRecord | undefined;
  isFullResync: boolean;
}

/** Compute the remote + local side states for one ident against the base. */
function buildIdentState(args: BuildArgs): IdentState {
  const { ident, base, event, local, isFullResync } = args;

  const basePresentRemote =
    base !== null &&
    base.tombstoned_at === null &&
    base.remote_version !== null;
  const basePresentLocal =
    base !== null && base.tombstoned_at === null && base.local_version !== null;

  const remote = buildRemoteState({
    base,
    event,
    basePresentRemote,
    isFullResync,
  });
  const localState = buildLocalState({ base, local, basePresentLocal });

  return {
    ident,
    base,
    basePresentRemote,
    basePresentLocal,
    remote,
    local: localState,
  };
}

/** Base remote stamp, or null when the base is absent/tombstoned (new item). */
function baseRemoteStamp(base: SyncStatusRow | null): SideStamp | null {
  if (base?.tombstoned_at !== null) return null;
  return {
    version: base.remote_version,
    contentHash: base.content_hash_remote,
  };
}

/** Base local stamp, or null when the base is absent/tombstoned (new item). */
function baseLocalStamp(base: SyncStatusRow | null): SideStamp | null {
  if (base?.tombstoned_at !== null) return null;
  return { version: base.local_version, contentHash: base.content_hash_local };
}

/** Remote side state for a created/updated event carrying a payload. */
function remoteFromEvent(
  event: ConnectorEvent,
  base: SyncStatusRow | null
): RemoteState {
  // A created/updated event MUST carry a payload (SyncConnector contract). A
  // missing one is a connector bug: synthesizing `{ ident }` would hash as
  // real content and, once treated as "changed", COPY_REMOTE_TO_LOCAL would
  // overwrite a full local record with a near-empty stub. Flag it invalid and
  // mirror base (no phantom change); `applyItem` fails the item loudly so the
  // cursor holds and it retries, rather than losing local data.
  if (event.payload == null) {
    return {
      present: true,
      changed: false,
      contentHash: base?.content_hash_remote ?? null,
      version: event.remoteVersion ?? base?.remote_version ?? null,
      ref: event.remoteRef ?? base?.remote_ref ?? null,
      payload: null,
      invalid: true,
    };
  }
  const payload = event.payload;
  const hash = contentHash(payload);
  const version = event.remoteVersion ?? null;
  return {
    present: true,
    changed: isChanged(baseRemoteStamp(base), { version, contentHash: hash }),
    contentHash: hash,
    version,
    ref: event.remoteRef ?? base?.remote_ref ?? null,
    payload,
  };
}

function buildRemoteState(args: {
  base: SyncStatusRow | null;
  event: ConnectorEvent | undefined;
  basePresentRemote: boolean;
  isFullResync: boolean;
}): RemoteState {
  const { base, event, basePresentRemote, isFullResync } = args;

  if (event?.kind === 'deleted') {
    return {
      present: false,
      changed: basePresentRemote, // a delete is a change iff it was present
      contentHash: null,
      version: null,
      ref: null,
      payload: null,
    };
  }

  if (event) return remoteFromEvent(event, base);

  // No event this run. During a resync-from-empty-token/DropEverything run
  // (AC4/AC5), the connector's stream is an AUTHORITATIVE full listing: a
  // previously-synced ident the fresh enumeration does not reassert is
  // GONE, not merely unreported -- guarded mark-and-sweep (only idents this
  // source's base snapshot claims to own are ever swept). Outside a resync,
  // absence of an event means "no change" and the remote side mirrors base.
  if (isFullResync && basePresentRemote) {
    return {
      present: false,
      changed: true,
      contentHash: null,
      version: null,
      ref: null,
      payload: null,
    };
  }

  // No event: the remote side equals the base snapshot (unchanged).
  return {
    present: basePresentRemote,
    changed: false,
    contentHash: base?.content_hash_remote ?? null,
    version: base?.remote_version ?? null,
    ref: base?.remote_ref ?? null,
    payload: null,
  };
}

function buildLocalState(args: {
  base: SyncStatusRow | null;
  local: LocalRecord | undefined;
  basePresentLocal: boolean;
}): SideState {
  const { base, local, basePresentLocal } = args;

  if (local) {
    const hash = contentHash(local.payload);
    const version = local.version ?? null;
    return {
      present: true,
      changed: isChanged(baseLocalStamp(base), { version, contentHash: hash }),
      contentHash: hash,
      version,
      payload: local.payload,
    };
  }

  // Absent now: a change iff it was present in the base snapshot (deletion).
  return {
    present: false,
    changed: basePresentLocal,
    contentHash: null,
    version: null,
    payload: null,
  };
}

/** Count base rows present per side (tombstoned rows count as absent). */
function countBasePresent(rows: SyncStatusRow[]): {
  remote: number;
  local: number;
} {
  let remote = 0;
  let local = 0;
  for (const row of rows) {
    if (row.tombstoned_at !== null) continue;
    if (row.remote_version !== null) remote += 1;
    if (row.local_version !== null) local += 1;
  }
  return { remote, local };
}

/** Count currently-present items per side across all ident states. */
function countStatesPresent(states: Map<string, IdentState>): {
  remote: number;
  local: number;
} {
  let remote = 0;
  let local = 0;
  for (const state of states.values()) {
    if (state.remote.present) remote += 1;
    if (state.local.present) local += 1;
  }
  return { remote, local };
}
