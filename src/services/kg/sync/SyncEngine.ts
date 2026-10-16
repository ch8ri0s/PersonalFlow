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
import { contentHash } from './contentHash';
import { isRemoteWriteRefusedError } from './remoteWriteRefused';
import {
  decide,
  isOverwriteDecision,
  type Decision,
} from './syncDecisionTable';
import {
  buildIdentState,
  byCodeUnit,
  countBasePresent,
  countStatesPresent,
  drainRemote,
  listLocal,
  rowsEqual,
  type IdentState,
} from './syncEngineState';
import type {
  ConflictOutcome,
  ConflictSink,
  LocalStore,
  StorageEmptyAbort,
  SyncConnector,
  SyncItemFailure,
  SyncRunSummary,
  SyncStatusRow,
  SyncStatusStore,
  TransactionRunner,
} from './SyncConnector.types';

// Re-exported so `syncDecisionTable` (and any 53.x consumer) keeps importing
// the engine's per-ident state shape from './SyncEngine' after the extraction.
export type { IdentState } from './syncEngineState';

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
  /**
   * Consecutive failed runs before a per-item is quarantined (Story 53.7 AC5).
   * Default 5. Quarantine is ON by default and needs NO composition-root
   * change — the defaults activate it wherever a SyncEngine is constructed.
   */
  quarantineCap?: number;
  /**
   * Escape hatch to opt a construction site out of quarantine (default on).
   * When false the engine reverts to pure 53.1 semantics: a failing item holds
   * the cursor and retries indefinitely.
   */
  quarantineEnabled?: boolean;
}

/** Run-scoped state bundled so per-item helpers stay within the param budget. */
interface RunContext {
  connector: SyncConnector;
  source: string;
  states: Map<string, IdentState>;
  summary: SyncRunSummary;
  openConflicts: Set<string>;
  quarantined: Set<string>;
}

export class SyncEngine {
  private readonly statusRepo: SyncStatusStore;
  private readonly localStore: LocalStore;
  private readonly withTransaction: TransactionRunner;
  private readonly sink: ConflictSink | undefined;
  private readonly quarantineCap: number;
  private readonly quarantineEnabled: boolean;

  constructor(deps: SyncEngineDeps) {
    this.statusRepo = deps.statusRepo;
    this.localStore = deps.localStore;
    this.withTransaction = deps.withTransaction ?? ((fn) => fn());
    this.sink = deps.sink;
    this.quarantineCap = deps.quarantineCap ?? 5;
    this.quarantineEnabled = deps.quarantineEnabled ?? true;
  }

  /** Run one full two-way reconciliation for a connector's source. */
  async run(connector: SyncConnector): Promise<SyncRunSummary> {
    const source = connector.source;

    // Story 54.0 AC6: a LocalStore is scoped to exactly one source. A
    // mismatch is a composition bug — fail loudly on the first run rather
    // than reconciling one source's remote against another's local set,
    // which would present every local record as remote-deleted.
    if (this.localStore.source !== source) {
      throw new Error(
        `Sync source mismatch: localStore is scoped to "${this.localStore.source}" but connector reports "${source}"`
      );
    }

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
      quarantinedNew: 0,
      quarantinedSkipped: 0,
      deferred: 0,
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

    // Poison-item quarantine (AC5): idents parked after too many consecutive
    // failed runs are EXCLUDED before per-item work — their remote events are
    // skipped (not acked, no state advance) so the cursor is free to advance
    // for the healthy remainder instead of being pinned forever.
    const quarantined = this.quarantineEnabled
      ? this.statusRepo.getQuarantined(source)
      : new Set<string>();

    // Phase 3/4 — decision table + per-item commit with rollback (AC4/AC8).
    const ctx: RunContext = {
      connector,
      source,
      states,
      summary,
      openConflicts,
      quarantined,
    };
    for (const ident of idents) {
      await this.reconcileOne(ctx, ident);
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
        await this.copyLocalToRemote(connector, source, state, summary);
        return;
      }
      case 'DELETE_LOCAL': {
        await this.localStore.tombstone(state.ident);
        this.commit(() => this.statusRepo.tombstone(source, state.ident));
        summary.applied += 1;
        return;
      }
      case 'DELETE_REMOTE': {
        await this.deleteFromRemote(connector, source, state, summary);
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

  /**
   * COPY_LOCAL_TO_REMOTE: push the local record to the remote and record the
   * new base row -- unless the connector defers the write (DW-160). Extracted
   * out of `applyItem` to keep its cyclomatic complexity in budget.
   */
  private async copyLocalToRemote(
    connector: SyncConnector,
    source: string,
    state: IdentState,
    summary: SyncRunSummary
  ): Promise<void> {
    if (await this.deferRemoteWrite(connector, state.ident, summary)) return;
    const { local } = state;
    let res: Awaited<ReturnType<SyncConnector['upload']>>;
    try {
      res = await connector.upload(state.ident, local.payload!);
    } catch (error) {
      if (this.refusalIsDeferral(error, state.ident, summary)) return;
      throw error;
    }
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
  }

  /**
   * DELETE_REMOTE: propagate a local deletion and tombstone the base row --
   * unless the connector defers the write (DW-160), which leaves the base
   * untouched so the next run re-decides the delete. Extracted out of
   * `applyItem` to keep its cyclomatic complexity in budget.
   */
  private async deleteFromRemote(
    connector: SyncConnector,
    source: string,
    state: IdentState,
    summary: SyncRunSummary
  ): Promise<void> {
    if (await this.deferRemoteWrite(connector, state.ident, summary)) return;
    try {
      await connector.deleteRemote(state.ident);
    } catch (error) {
      if (this.refusalIsDeferral(error, state.ident, summary)) return;
      throw error;
    }
    this.commit(() => this.statusRepo.tombstone(source, state.ident));
    summary.applied += 1;
  }

  /**
   * DW-160 per-write capability check, consulted immediately before every
   * `upload()`/`deleteRemote()`. Returns `true` (and counts the deferral) when
   * the connector declines the write: the caller then returns WITHOUT calling
   * the connector or writing/tombstoning a base row, so the ident stays
   * un-synced and is re-decided next run. Not a failure -- `reconcileOne` sees
   * a normal return, so nothing is counted failed, the failure counter never
   * grows (repeated deferral can never quarantine), and the cursor still
   * advances. Like any non-throwing outcome, `onItemSuccess` then runs and
   * breaks (resets) any existing consecutive-failure streak.
   * A rejecting check propagates to `reconcileOne` as a per-item failure.
   * Connectors without the check (every pre-DW-160 connector) never defer.
   */
  private async deferRemoteWrite(
    connector: SyncConnector,
    ident: string,
    summary: SyncRunSummary
  ): Promise<boolean> {
    if (!connector.canWriteRemote) return false;
    if (await connector.canWriteRemote()) return false;
    summary.deferred += 1;
    logger.debug('Sync remote write deferred: connector declined the write', {
      source: summary.source,
      ident,
    });
    return true;
  }

  /**
   * The write gate can flip between `canWriteRemote()` and the write itself
   * (a toggle or consent revocation landing mid-run); the gated port then
   * throws a remote-write refusal. That is the same "not allowed right now"
   * as an up-front deferral, so it is counted as one — the base row is left
   * untouched for the next run and nothing grows a failure streak or
   * quarantines the item. Returns false for any other error.
   */
  private refusalIsDeferral(
    error: unknown,
    ident: string,
    summary: SyncRunSummary
  ): boolean {
    if (!isRemoteWriteRefusedError(error)) return false;
    summary.deferred += 1;
    logger.debug('Sync remote write deferred: the write port refused it', {
      source: summary.source,
      ident,
    });
    return true;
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

  /**
   * Reconcile one ident: skip it when quarantined (excluded before per-item
   * work, AC5), otherwise apply its decision and update the failure streak.
   * A thrown per-item failure is isolated (logged, counted, rolled back) so the
   * run continues and the item retries next run (AC8).
   */
  private async reconcileOne(ctx: RunContext, ident: string): Promise<void> {
    const { source, summary } = ctx;
    if (ctx.quarantined.has(ident)) {
      summary.quarantinedSkipped += 1;
      return;
    }
    const state = ctx.states.get(ident)!;
    try {
      await this.applyItem(
        ctx.connector,
        source,
        state,
        summary,
        ctx.openConflicts
      );
      this.onItemSuccess(source, ident);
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
      this.onItemFailure(source, ident, summary);
    }
  }

  /**
   * An item processed without throwing breaks its failure streak (AC5). The
   * reset is a single guarded atomic statement, deliberately NOT routed through
   * `commit()`/the per-item TransactionRunner: that boundary isolates the
   * base-snapshot DATA mutation, and a poison item's DATA commit must stay
   * un-fired on a failed run (the per-item-commit invariant, AC8).
   */
  private onItemSuccess(source: string, ident: string): void {
    if (!this.quarantineEnabled) return;
    this.statusRepo.resetFailure(source, ident);
  }

  /**
   * A per-item failure bumps the consecutive-failure counter; on reaching the
   * cap the item is quarantined (AC5). A failing item's runs BEFORE quarantine
   * still hold the cursor (existing 53.1 behaviour — `summary.failed` is
   * non-zero); once quarantined it is excluded next run and no longer holds
   * anything, so the cursor can finally advance.
   */
  private onItemFailure(
    source: string,
    ident: string,
    summary: SyncRunSummary
  ): void {
    if (!this.quarantineEnabled) return;
    const count = this.statusRepo.incrementFailure(source, ident);
    if (count >= this.quarantineCap) {
      this.statusRepo.markQuarantined(source, ident);
      summary.quarantinedNew += 1;
    }
  }
}
