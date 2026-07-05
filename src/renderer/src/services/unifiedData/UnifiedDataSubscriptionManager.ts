// SPDX-License-Identifier: EUPL-1.2
/**
 * Subscription bookkeeping for UnifiedDataService.
 *
 * Two layers of subscription:
 *   1. **Local subscribers** — React hooks call `subscribe(entityType, cb)`
 *      to receive `Change[]` notifications when an entity of that type
 *      mutates anywhere in the app. The first local subscriber for a type
 *      triggers a backend subscription; the last unsubscribe tears it down.
 *   2. **Backend subscriptions** — invoked via `kg:subscribe` /
 *      `kg:unsubscribe` so the main process knows which entity types this
 *      renderer cares about. Notifications come back over `kg:change` and
 *      are fanned out to local subscribers (after invalidating the cache).
 *
 * Initialization is `window.kg`-aware so test environments without a
 * preload bridge silently skip the listener install.
 *
 * Notification coalescing: `notify()` doesn't fan a change out immediately.
 * Changes are buffered per entity type and flushed together after a
 * trailing debounce window (`NOTIFY_DEBOUNCE_MS`) — a bulk import/merge
 * that emits N backend change notifications for the same entity type
 * collapses into ONE `Change[]` delivery per subscriber instead of N
 * separate refetch-triggering calls. Each `notify()` call resets the
 * shared timer (classic trailing debounce), so a continuous burst flushes
 * once, shortly after the burst ends.
 *
 * Phase 2.3a split — extracted from UnifiedDataService.ts.
 */
import { logger } from '../../utils/logger';
import type { Change, EntityType } from './UnifiedDataFacade.types';

type ChangeCallback = (changes: Change[]) => void;

export class UnifiedDataSubscriptionManager {
  /** Trailing debounce window for coalescing `notify()` calls, in ms. */
  private static readonly NOTIFY_DEBOUNCE_MS = 150;

  private readonly subscribers = new Map<string, ChangeCallback[]>();
  private readonly backendSubscriptions = new Set<string>();
  private readonly subscriberId: string;
  private initialized = false;
  private onBackendChange: (change: Change) => void = () => {};

  /** Changes buffered since the last flush, grouped by entity type. */
  private pendingChangesByType = new Map<EntityType, Change[]>();
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    // globalThis.crypto.randomUUID() matches the convention in
    // useStreamlinedContactForm and avoids Sonar S2245 (Math.random is
    // security-sensitive) — even though this ID is just pub/sub
    // bookkeeping, not a security token.
    this.subscriberId = `frontend-${globalThis.crypto.randomUUID()}`;
  }

  /**
   * Wire up the renderer-side `kg:change` listener. The supplied handler
   * is invoked for every backend-originated change so the facade can
   * invalidate the cache before fan-out.
   */
  initializeRealTimeListener(onBackendChange: (change: Change) => void): void {
    this.onBackendChange = onBackendChange;
    if (typeof window !== 'undefined' && window.kg && 'on' in window.kg) {
      (window.kg as any).on('kg:change', (change: Change) => {
        this.onBackendChange(change);
      });
      this.initialized = true;
    }
  }

  /**
   * Add a local subscriber. Returns the unsubscribe function. Idempotent:
   * the same callback can be subscribed multiple times and each call
   * returns its own teardown handle.
   */
  subscribe(entityType: EntityType, callback: ChangeCallback): () => void {
    const key = `${entityType}:*`;

    if (!this.subscribers.has(key)) {
      this.subscribers.set(key, []);
      this.subscribeToBackend(entityType);
    }

    this.subscribers.get(key)!.push(callback);

    return () => {
      const callbacks = this.subscribers.get(key);
      if (!callbacks) return;
      const index = callbacks.indexOf(callback);
      if (index > -1) {
        callbacks.splice(index, 1);
      }
      if (callbacks.length === 0) {
        this.unsubscribeFromBackend(entityType);
      }
    };
  }

  /**
   * Buffer a change and (re)start the trailing debounce timer. Callbacks
   * are not invoked synchronously — see `flushPendingChanges`.
   */
  notify(change: Change): void {
    const existing = this.pendingChangesByType.get(change.entityType);
    if (existing) {
      existing.push(change);
    } else {
      this.pendingChangesByType.set(change.entityType, [change]);
    }

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.flushPendingChanges();
    }, UnifiedDataSubscriptionManager.NOTIFY_DEBOUNCE_MS);
  }

  /** Deliver every buffered change batch, one call per entity type. */
  private flushPendingChanges(): void {
    this.debounceTimer = null;
    const batches = this.pendingChangesByType;
    this.pendingChangesByType = new Map();

    for (const [entityType, changes] of batches) {
      this.deliver(entityType, changes);
    }
  }

  /** Fan a batch of changes out to every local subscriber for that type. */
  private deliver(entityType: EntityType, changes: Change[]): void {
    const key = `${entityType}:*`;
    const callbacks = this.subscribers.get(key);
    if (!callbacks) return;

    callbacks.forEach((callback) => {
      try {
        callback(changes);
      } catch (error) {
        logger.error('Error in subscriber callback:', {
          error: error instanceof Error ? error.message : String(error),
          entityType,
          changeCount: changes.length,
        });
      }
    });
  }

  private async subscribeToBackend(entityType: EntityType): Promise<void> {
    if (!this.initialized || this.backendSubscriptions.has(entityType)) {
      return;
    }

    try {
      // Subscription channels — kept as raw invoke (no IPC client for subscriptions)
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      await window.kg.invoke('kg:subscribe', {
        entityType,
        subscriberId: this.subscriberId,
      });
      this.backendSubscriptions.add(entityType);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // "No handler registered" is expected during startup — don't alarm
      if (message.includes('No handler registered')) {
        logger.debug('Backend subscription deferred (handler not ready):', {
          entityType,
        });
      } else {
        logger.error('Failed to subscribe to backend notifications:', {
          error: message,
          entityType,
          subscriberId: this.subscriberId,
        });
      }
    }
  }

  private async unsubscribeFromBackend(entityType: EntityType): Promise<void> {
    if (!this.initialized || !this.backendSubscriptions.has(entityType)) {
      return;
    }

    try {
      // Subscription channels — kept as raw invoke (no IPC client for subscriptions)
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      await window.kg.invoke('kg:unsubscribe', {
        entityType,
        subscriberId: this.subscriberId,
      });
      this.backendSubscriptions.delete(entityType);
    } catch (error) {
      logger.error('Failed to unsubscribe from backend notifications:', {
        error: error instanceof Error ? error.message : String(error),
        entityType,
      });
    }
  }
}
