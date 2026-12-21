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
 * shared timer (classic trailing debounce), so a burst flushes once,
 * shortly after it ends. A burst that never goes quiet (a long sync that
 * commits more often than the window) still flushes at the latest
 * `NOTIFY_MAX_WAIT_MS` after its first buffered change, so live views such
 * as the onboarding graph pane (Story 93.2) fill during the sync instead of
 * jumping once it ends.
 *
 * Phase 2.3a split — extracted from UnifiedDataService.ts.
 */
import { logger } from '../../utils/logger';
import { kgChangeClient } from '../../ipc/clients';
import type {
  Change,
  EntityType,
  SubscribableEntityType,
} from './UnifiedDataFacade.types';

type ChangeCallback = (changes: Change[]) => void;

export class UnifiedDataSubscriptionManager {
  /** Trailing debounce window for coalescing `notify()` calls, in ms. */
  private static readonly NOTIFY_DEBOUNCE_MS = 150;
  /** Longest a buffered change waits during a burst that never goes quiet. */
  private static readonly NOTIFY_MAX_WAIT_MS = 1000;

  private readonly subscribers = new Map<string, ChangeCallback[]>();
  private readonly backendSubscriptions = new Set<string>();
  private readonly subscriberId: string;
  private initialized = false;
  private onBackendChange: (change: Change) => void = () => {};

  /** Changes buffered since the last flush, grouped by entity type. */
  private pendingChangesByType = new Map<EntityType, Change[]>();
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  /** When the first change of the current buffer arrived. */
  private firstPendingAt = 0;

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
  subscribe(
    entityType: SubscribableEntityType,
    callback: ChangeCallback
  ): () => void {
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

    const now = Date.now();
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    } else {
      this.firstPendingAt = now;
    }
    const deadline =
      this.firstPendingAt + UnifiedDataSubscriptionManager.NOTIFY_MAX_WAIT_MS;
    const delay = Math.max(
      0,
      Math.min(
        UnifiedDataSubscriptionManager.NOTIFY_DEBOUNCE_MS,
        deadline - now
      )
    );
    this.debounceTimer = setTimeout(() => {
      this.flushPendingChanges();
    }, delay);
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

  private async subscribeToBackend(
    entityType: SubscribableEntityType
  ): Promise<void> {
    if (!this.initialized || this.backendSubscriptions.has(entityType)) {
      return;
    }

    try {
      await kgChangeClient.subscribe({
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

  private async unsubscribeFromBackend(
    entityType: SubscribableEntityType
  ): Promise<void> {
    if (!this.initialized || !this.backendSubscriptions.has(entityType)) {
      return;
    }

    try {
      await kgChangeClient.unsubscribe({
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
