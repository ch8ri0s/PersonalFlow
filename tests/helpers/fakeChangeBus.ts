// SPDX-License-Identifier: EUPL-1.2
/**
 * A fake of `dataService.subscribe` (Story 86.5) — the renderer's `kg:change`
 * path the graph seed hooks subscribe through.
 *
 * Mock `services/UnifiedDataService` with `changeBusModule` and drive changes
 * with `changeBus.deliver`, which hands one `Change[]` batch to every
 * subscriber of that type, the way `UnifiedDataSubscriptionManager` flushes
 * after its own 150 ms debounce:
 *
 *   vi.mock('…/services/UnifiedDataService', async () =>
 *     (await import('…/helpers/fakeChangeBus')).changeBusModule
 *   );
 */
import { vi } from 'vitest';

type ChangeBatch = Array<{
  entityType: string;
  operation: 'created' | 'updated' | 'deleted';
  entityId: string;
}>;
type ChangeCallback = (changes: ChangeBatch) => void;

const subscribers = new Map<string, Set<ChangeCallback>>();

const subscribe = vi.fn((entityType: string, callback: ChangeCallback) => {
  const callbacks = subscribers.get(entityType) ?? new Set<ChangeCallback>();
  callbacks.add(callback);
  subscribers.set(entityType, callbacks);
  return () => {
    callbacks.delete(callback);
  };
});

export const changeBus = {
  subscribe,
  /** Deliver one batch of `count` changes of `entityType` to its subscribers. */
  deliver(entityType: string, count = 1): void {
    const batch: ChangeBatch = Array.from({ length: count }, (_, i) => ({
      entityType,
      operation: 'updated',
      entityId: `${entityType}-${i}`,
    }));
    subscribers.get(entityType)?.forEach((callback) => callback(batch));
  },
  /** Entity types with at least one live subscription, sorted. */
  activeTypes(): string[] {
    return [...subscribers]
      .filter(([, callbacks]) => callbacks.size > 0)
      .map(([entityType]) => entityType)
      .sort((a, b) => a.localeCompare(b));
  },
  reset(): void {
    subscribers.clear();
    subscribe.mockClear();
  },
};

/** Module shape for `vi.mock('…/services/UnifiedDataService', …)`. */
export const changeBusModule = {
  dataService: { subscribe },
  default: { subscribe },
};
