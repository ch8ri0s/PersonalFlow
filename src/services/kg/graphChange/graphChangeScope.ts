// SPDX-License-Identifier: EUPL-1.2
/**
 * Transaction-scoped buffer for graph changes (AD-28 "After commit").
 *
 * `TransactionManager` opens a scope around each transaction attempt. While
 * code runs inside it — across `await`s, through `AsyncLocalStorage` — a port
 * wrapped by `withAfterCommitDelivery` buffers its emissions here instead of
 * delivering them. On COMMIT a nested scope hands its buffer to its parent
 * (a SAVEPOINT release is not durable yet); the outermost scope delivers.
 * On ROLLBACK the scope's buffer is dropped, parents keep theirs.
 *
 * Known limit, inherited from the shared connection (see MEMORY
 * "async-tx-shared-depth-counter"): two async transactions started from
 * unrelated async chains are separate scopes here even when SQLite nests the
 * second as a SAVEPOINT of the first. Each delivers on its own COMMIT.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { logger } from '../../../utils/logger';
import type { GraphChange, GraphChangePort } from './GraphChangePort';

interface PendingDelivery {
  target: GraphChangePort;
  change: GraphChange;
}

export interface GraphChangeScope {
  /** Run `fn` with this scope as the current one (sync or async). */
  run<T>(fn: () => T): T;
  /** The transaction committed: hand the buffer to the parent or deliver it. */
  commit(): void;
  /** The transaction rolled back: drop this scope's buffer. */
  discard(): void;
}

interface ScopeState {
  readonly parent: ScopeState | undefined;
  pending: PendingDelivery[];
}

const storage = new AsyncLocalStorage<ScopeState>();

/** Buffer a delivery in the current scope; returns false when there is none. */
export function bufferInCurrentScope(
  target: GraphChangePort,
  change: GraphChange
): boolean {
  const state = storage.getStore();
  if (!state) return false;
  state.pending.push({ target, change });
  return true;
}

/** Deliver to a port; a failing listener never fails the committed write. */
export function deliverSafely(
  target: GraphChangePort,
  change: GraphChange
): void {
  try {
    target.emit(change);
  } catch (error) {
    logger.warn('Graph change delivery failed', {
      entity_type: change.entity_type,
      operation: change.operation,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** Open a scope nested in the current one (if any). */
export function openGraphChangeScope(): GraphChangeScope {
  const state: ScopeState = { parent: storage.getStore(), pending: [] };
  return {
    run: (fn) => storage.run(state, fn),
    commit() {
      const pending = state.pending;
      state.pending = [];
      if (state.parent) {
        state.parent.pending.push(...pending);
        return;
      }
      for (const { target, change } of pending) {
        deliverSafely(target, change);
      }
    },
    discard() {
      state.pending = [];
    },
  };
}
