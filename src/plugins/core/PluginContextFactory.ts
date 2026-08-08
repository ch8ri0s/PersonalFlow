// SPDX-License-Identifier: EUPL-1.2
import type {
  EntityService,
  EntityEventPayload,
  EntityEventType,
} from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import type { SettingsService } from '../../services/kg/SettingsService';
import type { TransactionManager } from '../../services/kg/TransactionManager';
import type {
  PluginContext,
  PluginEntityChange,
  PluginSettingsAccessor,
} from './types';

export interface PluginContextDependencies {
  entityService: EntityService;
  relationshipService: RelationshipService;
  searchService: SearchService;
  settingsService: SettingsService;
  transactionManager: TransactionManager;
}

/**
 * The Knowledge-Graph slice of PluginContext that this factory produces.
 * Host wiring (integration-services.ts) adds the remaining Electron-bound
 * fields to compose the full PluginContext that plugins actually receive.
 */
export type CorePluginContext = Pick<
  PluginContext,
  | 'entityService'
  | 'relationshipService'
  | 'searchService'
  | 'transactionManager'
  | 'settings'
  | 'onEntityChange'
>;

/**
 * Build the `onEntityChange` fan-out (Story 53.7 AC1).
 *
 * `createPluginContext()` runs ONCE per plugin at host wiring time, so a
 * naive "subscribe to the 3 event kinds up front" registers 3 permanent
 * `entityService.onEntityEvent` subscriptions per plugin on the shared
 * `EntityService` singleton — never removed, even once every plugin listener
 * added through the returned `onEntityChange` hook has unsubscribed. That is
 * a real (if latent — today's host never reloads a plugin) leak at the
 * emitter level (P10, Story 53.7 review).
 *
 * Fix: register lazily. The 3 `onEntityEvent` subscriptions are created only
 * when the first plugin listener is added, and torn down via
 * `EntityService.offEntityEvent` (P10 — a minimal addition to the contract;
 * optional so pre-existing narrow mocks keep compiling) once the last plugin
 * listener unsubscribes. Each plugin still gets its own local `Set` of
 * listeners and its own closure-scoped emitter subscription, so one plugin's
 * unsubscribe never affects another plugin's fan-out.
 */
function createEntityChangeFanout(
  deps: PluginContextDependencies
): CorePluginContext['onEntityChange'] {
  const listeners = new Set<(change: PluginEntityChange) => void>();
  const kinds: EntityEventType[] = ['created', 'updated', 'deleted'];
  let emitterHandlers: Map<
    EntityEventType,
    (payload: EntityEventPayload) => void
  > | null = null;

  const dispatch = (
    operation: PluginEntityChange['operation'],
    payload: EntityEventPayload
  ): void => {
    const entity = payload.entity;
    if (!entity?.id) return; // defensive — a mutation event with no entity is unusable
    const change: PluginEntityChange = {
      operation,
      entityId: entity.id,
      entityType: entity.type,
      entity,
      oldEntity: payload.oldEntity,
    };
    for (const listener of listeners) {
      try {
        listener(change);
      } catch {
        // Listener isolation: one plugin's tap error must not stall the fan-out
        // (the EntityEventEmitter already isolates its own handlers; this guards
        // the synchronous dispatch across multiple plugin subscribers).
      }
    }
  };

  // `onEntityEvent` is required on the EntityService contract, but plugin/unit
  // test doubles frequently stub a narrow surface — guard so a partial mock
  // (no emitter) yields a no-op subscription rather than throwing at wiring.
  const emitterCapable = typeof deps.entityService.onEntityEvent === 'function';
  const offCapable = typeof deps.entityService.offEntityEvent === 'function';

  const subscribeToEmitter = (): void => {
    if (emitterHandlers) return;
    emitterHandlers = new Map();
    for (const kind of kinds) {
      const handler = (payload: EntityEventPayload) => dispatch(kind, payload);
      emitterHandlers.set(kind, handler);
      deps.entityService.onEntityEvent(kind, handler);
    }
  };

  const unsubscribeFromEmitter = (): void => {
    if (!emitterHandlers || !offCapable) return;
    for (const [kind, handler] of emitterHandlers) {
      deps.entityService.offEntityEvent?.(kind, handler);
    }
    emitterHandlers = null;
  };

  return (listener) => {
    if (!emitterCapable) return () => {};
    if (listeners.size === 0) subscribeToEmitter();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) unsubscribeFromEmitter();
    };
  };
}

/**
 * Build the Knowledge-Graph + scoped-settings slice of PluginContext for one Plugin.
 *
 * The settings accessor auto-prefixes all keys with `plugin.{pluginName}.`
 * so plugins use simple keys like `enabled`, `lastSyncDate`.
 */
export function createPluginContext(
  pluginName: string,
  deps: PluginContextDependencies
): CorePluginContext {
  const prefix = `plugin.${pluginName}.`;

  const settings: PluginSettingsAccessor = {
    async get(key: string): Promise<unknown> {
      const prefixedKey = `${prefix}${key}`;
      const result = await deps.settingsService.getSetting(prefixedKey);
      if (result.success) return result.data ?? null;
      // getSetting returns { success: true, data: null } for missing keys,
      // so a failure here means an actual backend error — propagate it so
      // the registry marks the plugin as 'error' instead of silently disabling.
      throw new Error(
        `Failed to read plugin setting "${prefixedKey}": ${result.error}`
      );
    },
    async set(key: string, value: string): Promise<void> {
      const prefixedKey = `${prefix}${key}`;
      const result = await deps.settingsService.setSetting({
        key: prefixedKey,
        value,
      });
      if (!result.success) {
        throw new Error(
          `Failed to write plugin setting "${prefixedKey}": ${result.error}`
        );
      }
    },
  };

  return {
    entityService: deps.entityService,
    relationshipService: deps.relationshipService,
    searchService: deps.searchService,
    transactionManager: deps.transactionManager,
    settings,
    onEntityChange: createEntityChangeFanout(deps),
  };
}
