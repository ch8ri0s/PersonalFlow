// SPDX-License-Identifier: EUPL-1.2
/**
 * Transaction-scoped buffer for after-commit work (AD-28 "After commit").
 *
 * `TransactionManager` opens a scope around each transaction attempt. While
 * code runs inside it — across `await`s, through `AsyncLocalStorage` — two
 * kinds of work wait here instead of running:
 * - graph changes, from a port wrapped by `withAfterCommitDelivery`;
 * - after-commit callbacks registered with {@link deferToCommit} (DW-365: the
 *   entity facade's in-process `created` / `updated` / `deleted` events).
 *
 * Both share one queue, so they keep their emission order. On COMMIT a nested
 * scope hands its queue to its parent (a SAVEPOINT release is not durable
 * yet); the outermost scope runs it. On ROLLBACK the scope's queue is
 * dropped, parents keep theirs. Outside any scope the work runs at once.
 *
 * A failing listener or callback is logged and never fails the committed
 * write: the scope commits inside the transaction runner's `try`, and a throw
 * there would roll back a transaction that already committed.
 *
 * Known limit, inherited from the shared connection (see MEMORY
 * "async-tx-shared-depth-counter"): two async transactions started from
 * unrelated async chains are separate scopes here even when SQLite nests the
 * second as a SAVEPOINT of the first. Each delivers on its own COMMIT.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { logger } from '../../../utils/logger';
import type { GraphChange, GraphChangePort } from './GraphChangePort';

/** One piece of buffered work; never throws (see `deliverSafely`, `runSafely`). */
type PendingWork = () => void;

export interface GraphChangeScope {
  /** Run `fn` with this scope as the current one (sync or async). */
  run<T>(fn: () => T): T;
  /** The transaction committed: hand the queue to the parent or run it. */
  commit(): void;
  /** The transaction rolled back: drop this scope's queue. */
  discard(): void;
}

interface ScopeState {
  readonly parent: ScopeState | undefined;
  pending: PendingWork[];
}

const storage = new AsyncLocalStorage<ScopeState>();

/** Buffer a delivery in the current scope; returns false when there is none. */
export function bufferInCurrentScope(
  target: GraphChangePort,
  change: GraphChange
): boolean {
  const state = storage.getStore();
  if (!state) return false;
  state.pending.push(() => deliverSafely(target, change));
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

function logCallbackFailure(label: string, error: unknown): void {
  logger.warn('After-commit callback failed', {
    callback: label,
    error: error instanceof Error ? error.message : String(error),
  });
}

/**
 * Run a callback; a synchronous throw or a rejected promise is logged, never
 * propagated.
 */
function runSafely(fn: () => unknown, label: string): void {
  try {
    const result = fn();
    if (result instanceof Promise) {
      result.catch((error: unknown) => logCallbackFailure(label, error));
    }
  } catch (error) {
    logCallbackFailure(label, error);
  }
}

/**
 * DW-365 — run `fn` once the surrounding transaction commits: buffered in the
 * current scope (handed up on a nested commit, dropped on discard), or run at
 * once when no scope is open. `label` names the callback in the failure log.
 */
export function deferToCommit(fn: () => unknown, label: string): void {
  const state = storage.getStore();
  if (!state) {
    runSafely(fn, label);
    return;
  }
  state.pending.push(() => runSafely(fn, label));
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
      for (const work of pending) work();
    },
    discard() {
      state.pending = [];
    },
  };
}
